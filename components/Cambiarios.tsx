'use client';
import { SECTORES } from '@/lib/sectores';
import { useState } from 'react';
import { Download, FileSpreadsheet, Info, Search } from 'lucide-react';
import { align } from '@/lib/analysis';
import { loadHistory, loadMaestros, nodes, seriesOf, UNIT, valueOf, VIEWS, type Data, type View } from '@/lib/cambiarios';
import { downloadCsv, downloadExcel, type Row } from '@/lib/export';
import { useAsync } from '@/lib/hooks';
import type { Bar } from '@/lib/draw-bars';
import * as M from '@/lib/math';
import { normalize } from '@/lib/variables';
import BarChart from './BarChart';
import Chart from './Chart';
import { COLORS, fmt, RangeFilter, rangeDates, signed } from './common';

type Calc = 'level' | 'r12' | 'ytd' | 'yoy' | 'mom';
const CALCS: Record<Calc, string> = { level: 'Monto del período', r12: 'Acumulado de 12 meses', ytd: 'Acumulado del año', yoy: 'Variación interanual (%)', mom: 'Variación contra el período anterior (%)' };
const PERIODS = { month: 'Último mes', ytd: 'Año en curso', year: 'Últimos 12 meses' };
const MAX = COLORS.length;

function transform(s: M.Series, calc: Calc, average: number): M.Series {
  const sum = (points: M.Series['points']): M.Series => ({ freq: s.freq, points });
  let out = s;
  if (calc === 'r12') {
    const window = s.freq === 'M' ? 12 : s.freq === 'Q' ? 4 : 1;
    out = sum(M.movingAverage(s, window).points.map(p => ({ d: p.d, v: p.v * window })));
  } else if (calc === 'ytd') {
    let year = 0, total = 0, count = 0;
    const step = s.freq === 'Q' ? 3 : s.freq === 'A' ? 12 : 1;
    // Si falta un período del año, el acumulado queda sin dato.
    out = sum(s.points.flatMap(p => { const { y, m } = M.parts(p.d); if (y !== year) { year = y; total = 0; count = 0; } total += p.v; count++; return count === (m + 1) / step ? [{ d: p.d, v: total }] : []; }));
  } else if (calc === 'yoy') out = M.change(s, 'yoy');
  else if (calc === 'mom') out = M.change(s, 'mom');
  return average > 1 ? M.movingAverage(out, average) : out;
}

export default function Cambiarios({ version }: { version: number }) {
  const [view, setView] = useState<View>('balance');
  const [sector, setSector] = useState<number | undefined>();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [calc, setCalc] = useState<Calc>('level');
  const [frequency, setFrequency] = useState<'' | 'Q' | 'A'>('');
  const [average, setAverage] = useState(0);
  const [range, setRange] = useState({ months: '120', from: '', to: '' });
  const [period, setPeriod] = useState<keyof typeof PERIODS>('year');
  const [parent, setParent] = useState('');
  const [shown, setShown] = useState(80);

  const maestros = useAsync('cambiarios-maestros', () => loadMaestros(), version);
  const history = useAsync(`cambiarios:${view}`, () => loadHistory(view), version);
  const data: Data = history.data?.data ?? {};
  const failed = history.data?.failed ?? [];
  // Meses posteriores al último con datos que el BCRA no entregó (o entregó en cero): sirve para entender por qué falta el más reciente.
  const latest = Object.keys(data).sort().at(-1) ?? '';
  const pending = (history.data?.omitted ?? []).filter(o => o.p > latest).sort((a, b) => (a.p < b.p ? -1 : 1)).slice(0, 3);
  const sectorNames = new Map([...SECTORES, ...(maestros.data?.sectors ?? []).map(s => [s.codigo, s.descripcion] as [number, string])]);
  const fromData = [...new Set(Object.values(data).flat().map(r => r.s).filter((s): s is number => s !== undefined))].sort((a, b) => a - b).map(c => ({ codigo: c, descripcion: sectorNames.get(c) ?? `Sector ${c}` }));
  const sectorList = view === 'sectores' ? (maestros.data?.sectors?.length ? maestros.data.sectors : fromData) : [];
  const activeSector = view === 'sectores' ? sector ?? sectorList[0]?.codigo : undefined;
  const all = history.data?.data ? nodes(data, sectorNames, activeSector) : [];
  const words = normalize(text).split(/\s+/).filter(Boolean);
  const found = words.length ? all.filter(n => words.every(w => normalize(n.label).includes(w))) : all;
  const chosen = picked.filter(k => all.some(n => n.key === k)).length ? picked.filter(k => all.some(n => n.key === k)) : all[0] ? [all[0].key] : [];
  const label = (key: string) => all.find(n => n.key === key)?.label ?? key;

  const periods = Object.keys(data).sort();
  const lastPeriod = periods.at(-1);
  const lastDate = lastPeriod ? M.monthEnd(+lastPeriod.slice(0, 4), +lastPeriod.slice(4) - 1) : undefined;
  const results = chosen.map(key => {
    let s = seriesOf(data, key);
    if (frequency) s = M.toFrequency(s, frequency, 'sum');
    return { key, series: transform(s, calc, average) };
  });
  const [from, to] = rangeDates(range, lastDate);
  const view2 = results.length && results[0].series.points.length ? align(results.map(r => ({ series: r.series })) as any, from, to) : undefined;
  const unit = calc === 'yoy' || calc === 'mom' ? '%' : UNIT;
  const columns = results.map((r, i) => `${i + 1}. ${label(r.key)}`);
  const exportRows: Row[] = (view2?.dates ?? []).map((d, row) => Object.fromEntries([['fecha', d], ...columns.map((c, i) => [c, view2!.columns[i][row]])]));
  const toggle = (key: string) => setPicked(old => { const base = old.length ? old : chosen; return base.includes(key) ? base.filter(k => k !== key) : base.length >= MAX ? base : [...base, key]; });

  // Apertura en barras: los conceptos hijos de un concepto, sumados en el período.
  const parents = all.filter(n => !n.leaf);
  const parentKey = parents.some(n => n.key === parent) ? parent : parents[0]?.key ?? '';
  let bars: Bar[] = [];
  let caption = '';
  if (lastPeriod && parentKey) {
    const y = +lastPeriod.slice(0, 4), m = +lastPeriod.slice(4);
    // Últimos 12 meses: desde el mes siguiente al mismo mes del año anterior.
    const back = y * 12 + (m - 1) - 11;
    const start = period === 'month' ? lastPeriod : period === 'ytd' ? `${y}01` : `${Math.floor(back / 12)}${String((back % 12) + 1).padStart(2, '0')}`;
    const inside = periods.filter(p => p >= start && p <= lastPeriod);
    const sumOf = (key: string) => inside.reduce((a, p) => a + (valueOf(data, p, key) ?? 0), 0);
    const children = all.filter(n => n.parent === parentKey).map(n => ({ label: n.label, value: sumOf(n.key) })).filter(b => b.value !== 0).sort((a, b) => b.value - a.value);
    bars = [{ label: label(parentKey), value: sumOf(parentKey), kind: 'total' as const }, ...children];
    caption = `${UNIT}, de ${M.formatDate(M.monthEnd(+start.slice(0, 4), +start.slice(4) - 1), 'M')} a ${M.formatDate(lastDate!, 'M')}`;
  }
  const lastValue = (key: string) => (lastPeriod ? valueOf(data, lastPeriod, key) : undefined);

  return (
    <div className="data-panel">
      <div className="data-title">
        <div>
          <div className="eyebrow">SECTOR EXTERNO · EVOLUCIÓN DEL MERCADO DE CAMBIOS</div>
          <h3>{VIEWS[view].title}</h3>
          <p>{VIEWS[view].text} Periodicidad mensual desde 2003{lastPeriod ? `; último mes publicado: ${M.formatDate(lastDate!, 'M')}` : ''}.</p>
        </div>
        <div className="export-actions">
          <button className="download" disabled={!exportRows.length} onClick={() => downloadCsv(`econsur-bcra-cambiarios-${view}`, ['fecha', ...columns], exportRows)}><Download size={14} /> CSV</button>
          <button className="download" disabled={!exportRows.length} onClick={() => downloadExcel(`econsur-bcra-cambiarios-${view}`, ['fecha', ...columns], exportRows)}><FileSpreadsheet size={14} /> Excel</button>
        </div>
      </div>
      {history.error && <div className="notice error"><strong>No se pudo consultar.</strong><span>{history.error}</span></div>}
      {!!failed.length && <div className="notice">El BCRA devolvió error en {failed.length} mes(es): {failed.slice(0, 6).map(p => `${p.slice(4)}/${p.slice(0, 4)}`).join(', ')}{failed.length > 6 ? '…' : ''}. Quedan sin dato en el gráfico; apretá “Actualizar” para reintentar.</div>}
      {!!pending.length && <div className="notice">Meses posteriores sin datos del BCRA: {pending.map(o => `${o.p.slice(4)}/${o.p.slice(0, 4)} (${o.why})`).join('; ')}.</div>}
      <div className="compare-instructions"><Info size={16} /><span>Los montos son flujos mensuales: al pasar a trimestral o anual se suman. Entre los conceptos hay totales y subtotales; no los sumes con sus componentes.</span></div>

      <div className="filters">
        <label className="dim">Estadística<select value={view} onChange={e => { setView(e.target.value as View); setPicked([]); setParent(''); setText(''); setShown(80); }}>{Object.entries(VIEWS).map(([v, x]) => <option key={v} value={v}>{x.title}</option>)}</select></label>
        {view === 'sectores' && <label className="dim">Sector<select value={activeSector ?? ''} onChange={e => { setSector(Number(e.target.value)); setPicked([]); setParent(''); }}>{sectorList.map(s => <option key={s.codigo} value={s.codigo}>{s.descripcion}</option>)}</select></label>}
        <label className="searchbox"><Search size={15} /><input value={text} onChange={e => { setText(e.target.value); setShown(80); }} placeholder="Buscar concepto: bienes, servicios, turismo, deuda…" /></label>
      </div>
      <div className="picker-list">
        {found.slice(0, shown).map(n => (
          <label key={n.key} className="compare-option" style={{ paddingLeft: 8 + n.depth * 14 }}>
            <input type="checkbox" checked={chosen.includes(n.key)} disabled={!chosen.includes(n.key) && chosen.length >= MAX} onChange={() => toggle(n.key)} />
            <span>{n.label}</span><small>{n.leaf ? 'Concepto' : 'Total o subtotal'} · último mes: {fmt(lastValue(n.key))}</small>
          </label>
        ))}
      </div>
      <p className="updated">{history.loading ? 'Consultando el historial completo (puede tardar unos segundos)…' : `${fmt(found.length)} conceptos${found.length > shown ? `, se muestran ${shown}` : ''}. Seleccionados: ${chosen.length} de ${MAX}.`}</p>
      {found.length > shown && <button className="clear-filters" onClick={() => setShown(s => s + 80)}>Ver más</button>}

      <div className="chart-card">
        <div className="chart-head"><div><strong>Evolución</strong><small>{CALCS[calc]}{frequency ? `, ${frequency === 'Q' ? 'trimestral' : 'anual'}` : ', mensual'}</small></div><span className="chart-unit">{unit}</span></div>
        <div className="filters">
          <label className="dim">Cálculo<select value={calc} onChange={e => setCalc(e.target.value as Calc)}>{Object.entries(CALCS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label className="dim">Frecuencia<select value={frequency} onChange={e => setFrequency(e.target.value as typeof frequency)}><option value="">Mensual (original)</option><option value="Q">Trimestral (suma)</option><option value="A">Anual (suma)</option></select></label>
          <label className="dim">Promedio móvil<select value={average} onChange={e => setAverage(Number(e.target.value))}>{[0, 3, 6, 12].map(n => <option key={n} value={n}>{n ? `${n} períodos` : 'No'}</option>)}</select></label>
        </div>
        <div className="filters"><RangeFilter range={range} onChange={setRange} /></div>
        {view2 ? (
          <Chart name={`econsur-bcra-cambiarios-${view}`} height={380} labels={view2.labels} connect
            series={results.map((r, i) => ({ key: r.key, name: label(r.key), color: COLORS[i], axis: 'left' as const, unit, values: view2.columns[i] }))} />
        ) : <div className="chart-empty">{history.loading ? 'Cargando…' : 'No hay datos para esta selección.'}</div>}
        {!!results.length && lastPeriod && (
          <div className="analysis-strip">
            <div><small>Último mes ({M.formatDate(lastDate!, 'M')})</small><strong>{fmt(lastValue(chosen[0]))} {UNIT}</strong></div>
            <div><small>Variación interanual del mes</small><strong>{signed(M.change(seriesOf(data, chosen[0]), 'yoy').points.find(p => p.d === lastDate)?.v)}</strong></div>
            <div><small>Concepto</small><strong>{label(chosen[0])}</strong></div>
          </div>
        )}
      </div>

      {!!parents.length && (
        <div className="chart-card">
          <div className="chart-head"><div><strong>Apertura en barras</strong><small>Qué componentes explican un concepto en el período</small></div></div>
          <div className="filters">
            <label className="dim">Concepto<select value={parentKey} onChange={e => setParent(e.target.value)}>{parents.map(n => <option key={n.key} value={n.key}>{'\u00A0'.repeat(n.depth * 2)}{n.label}</option>)}</select></label>
            <label className="dim">Período<select value={period} onChange={e => setPeriod(e.target.value as keyof typeof PERIODS)}>{Object.entries(PERIODS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          </div>
          {bars.length > 1 ? <BarChart name="econsur-bcra-cambiarios-apertura" bars={bars} caption={caption} decimals={0} signed /> : <div className="chart-empty">{history.loading ? 'Cargando…' : 'Este concepto no tiene componentes con datos.'}</div>}
        </div>
      )}
    </div>
  );
}
