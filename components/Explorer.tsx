'use client';
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Table2 } from 'lucide-react';
import { ADJUSTMENTS, adjustmentsFor, align, buildSeries, reindex, calcLabel, calcsFor, CLIENT_X13, newSpec, type Adjust, type Calc, type ClientX13, type Settings } from '@/lib/analysis';
import { cached, isCurrency, loadVariable } from '@/lib/data';
import { downloadCsv, downloadExcel } from '@/lib/export';
import { useAsync } from '@/lib/hooks';
import * as M from '@/lib/math';
import { currencyLabel, defaultMethod, KIND_TEXT, kindOf, shortUnit } from '@/lib/variables';
import type { Variable } from '@/lib/types';
import Chart from './Chart';
import X13Settings from './X13Settings';
import { COLORS, DEFAULT_RANGE, fmt, RangeFilter, rangeDates, signed } from './common';

const PERIODICITY: Record<string, string> = { D: 'Diaria', M: 'Mensual', T: 'Trimestral', Q: 'Trimestral' };
const METHODS = { mean: 'Promedio', last: 'Fin de período', sum: 'Suma' };

export default function Explorer({ variable, version }: { variable: Variable; version: number }) {
  const [adjust, setAdjust] = useState<Adjust>('none');
  const [frequency, setFrequency] = useState<Settings['frequency']>('');
  const [method, setMethod] = useState<Settings['method']>('');
  const [x13, setX13] = useState<'' | 'sa' | 'tc'>('');
  const [x13Config, setX13Config] = useState<ClientX13>(CLIENT_X13);
  const [average, setAverage] = useState(0);
  const [calc, setCalc] = useState<Calc>('level');
  const [base, setBase] = useState('');
  const [range, setRange] = useState(DEFAULT_RANGE);
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(50);
  const [ascending, setAscending] = useState(false);

  const kind = kindOf(variable);
  const rate = kind === 'rate';
  const settings: Settings = { frequency, method, base, x13: x13Config };
  const spec = newSpec(variable.id, { adjust, calc, average, x13: x13 || undefined });

  const raw = useAsync(`raw:${variable.id}`, () => loadVariable(variable), version);
  const result = useAsync(`explorer:${JSON.stringify([spec, settings])}`, () => buildSeries(variable, spec, settings), version);
  const methodology = useAsync(isCurrency(variable.id) ? '' : `method:${variable.id}`, () => cached<{ text: string }>(`/api/metodologia/${variable.id}`));

  const series = result.data?.series;
  const source = raw.data;
  const [from, to] = rangeDates(range, series?.points.at(-1)?.d);
  const shownResult = result.data ? reindex([result.data], from, base)[0] : undefined;
  const view = shownResult ? align([shownResult], from, to) : undefined;
  const points = view ? view.dates.map((d, i) => ({ d, v: view.columns[0][i]! })) : [];
  const freq: M.Freq = series?.freq ?? source?.freq ?? 'D';

  // Resumen calculado sobre la serie original.
  const last = source?.points.at(-1);
  const at = (s: M.Series | undefined) => s?.points.find(p => p.d === last?.d)?.v;
  const unit = shortUnit(variable.unidad);
  const values = points.map(p => p.v);

  const rows = ascending ? points : [...points].reverse();
  const original = new Map(source && series && source.freq === series.freq ? source.points.map(p => [p.d, p.v]) : []);
  const transformed = !!result.data && (result.data.label !== 'Nivel');
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / limit) - 1));
  const pageRows = rows.slice(current * limit, (current + 1) * limit);

  const fields = ['fecha', `valor (${result.data?.unit ?? unit})`, ...(transformed && original.size ? [`original (${unit})`] : [])];
  const exportRows = points.map(p => ({ [fields[0]]: p.d, [fields[1]]: p.v, ...(fields[2] ? { [fields[2]]: original.get(p.d) ?? null } : {}) }));
  const fileName = `econsur-bcra-${variable.id}`;

  return (
    <div className="data-panel">
      <div className="data-title">
        <div>
          <div className="eyebrow">{variable.categoria.toUpperCase()}</div>
          <h3>{variable.descripcion}</h3>
          <p>{isCurrency(variable.id) ? 'API de Estadísticas Cambiarias del BCRA' : `Variable ${variable.id}`} · {PERIODICITY[variable.periodicidad] ?? variable.periodicidad} · {variable.tipoSerie} · {variable.unidad}{variable.moneda ? ` · ${currencyLabel(variable.moneda)}` : ''} · {KIND_TEXT[kind]}</p>
          {methodology.data?.text && <details className="x13-settings"><summary>Metodología publicada por el BCRA</summary><p className="method-text">{methodology.data.text}</p></details>}
        </div>
        <div className="export-actions">
          <button className="download" disabled={!points.length} onClick={() => downloadCsv(fileName, fields, exportRows)}><Download size={14} /> CSV</button>
          <button className="download" disabled={!points.length} onClick={() => downloadExcel(fileName, fields, exportRows)}><FileSpreadsheet size={14} /> Excel</button>
        </div>
      </div>
      {(result.error || raw.error) && <div className="notice error"><strong>No se pudo consultar.</strong><span>{result.error || raw.error}</span></div>}

      <div className="chart-card">
        <div className="chart-head">
          <div><strong>Evolución temporal</strong><small>{result.loading ? (x13 ? 'Calculando…' : 'Consultando histórico…') : `${fmt(points.length)} observaciones${result.data && transformed ? ` · ${shownResult!.label}` : ''}`}</small></div>
          <span className="chart-unit">{result.data?.unit ?? unit}</span>
        </div>
        <div className="filters">
          {adjustmentsFor(variable).length > 1 && (
            <label className="dim">Ajuste<select value={adjust} onChange={e => setAdjust(e.target.value as Adjust)}>{adjustmentsFor(variable).map(a => <option key={a} value={a}>{ADJUSTMENTS[a]}</option>)}</select></label>
          )}
          <label className="dim">Frecuencia
            <select value={frequency} onChange={e => { setFrequency(e.target.value as Settings['frequency']); setPage(0); }}>
              <option value="">Original</option>{source?.freq === 'D' && <option value="M">Mensual</option>}{source?.freq !== 'Q' && <option value="Q">Trimestral</option>}<option value="A">Anual</option>
            </select>
          </label>
          {(frequency || x13) && (
            <label className="dim">Criterio
              <select value={method} onChange={e => setMethod(e.target.value as Settings['method'])}>
                <option value="">Automático ({METHODS[defaultMethod(variable)].toLowerCase()})</option>{Object.entries(METHODS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </label>
          )}
          <label className="dim">Desestacionalizar (X-13)
            <select value={x13} onChange={e => setX13(e.target.value as typeof x13)}><option value="">No</option><option value="sa">Serie desestacionalizada</option><option value="tc">Tendencia-ciclo</option></select>
          </label>
          <label className="dim">Promedio móvil
            <select value={average} onChange={e => setAverage(Number(e.target.value))}>
              {(freq === 'D' ? [0, 5, 20, 30, 60] : [0, 3, 4, 6, 12]).map(n => <option key={n} value={n}>{n ? `${n} ${freq === 'D' ? 'datos' : 'períodos'}` : 'No'}</option>)}
            </select>
          </label>
          <label className="dim">Cálculo
            <select value={calcsFor(variable).includes(calc) ? calc : 'level'} onChange={e => setCalc(e.target.value as Calc)}>{calcsFor(variable).map(c => <option key={c} value={c}>{calcLabel(c, freq, rate)}</option>)}</select>
          </label>
          {(calc === 'index' || adjust === 'ipc' || adjust === 'cer') && (
            <label className="dim">{calc === 'index' ? 'Base 100 en' : 'A precios de'}<input type="month" className="date-input" value={base} onChange={e => setBase(e.target.value)} /></label>
          )}
        </div>
        <div className="filters"><RangeFilter range={range} onChange={r => { setRange(r); setPage(0); }} /></div>
        {x13 && <X13Settings config={x13Config} onChange={setX13Config} />}
        {result.data?.warnings.map(w => <div className="notice" key={w}>{w}</div>)}
        {points.length ? (
          <Chart name={fileName} labels={view!.labels} height={360}
            series={[{ key: 'serie', name: variable.descripcion, color: COLORS[0], axis: 'left', unit: result.data!.unit, values }]} />
        ) : <div className="chart-empty">{result.loading ? 'Cargando serie histórica…' : 'No hay observaciones para esta selección.'}</div>}
        {last && (
          <div className="analysis-strip">
            <div><small>Último dato ({M.formatDate(last.d, source!.freq)})</small><strong>{fmt(last.v)} {unit}</strong></div>
            <div><small>{rate ? 'Cambio vs. un mes antes' : source!.freq === 'Q' ? 'Variación trimestral' : 'Variación mensual'}</small><strong>{signed(at(M.change(source!, 'mom', rate)), rate ? ' p.p.' : '%')}</strong></div>
            <div><small>{rate ? 'Cambio interanual' : 'Variación interanual'}</small><strong>{signed(at(M.change(source!, 'yoy', rate)), rate ? ' p.p.' : '%')}</strong></div>
          </div>
        )}
      </div>

      <div className="table-head">
        <strong><Table2 size={14} /> Observaciones</strong>
        <span>{fmt(points.length)} en el período elegido</span>
        <label>Orden<select value={ascending ? 'asc' : 'desc'} onChange={e => { setAscending(e.target.value === 'asc'); setPage(0); }}><option value="desc">Más recientes</option><option value="asc">Más antiguas</option></select></label>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>{fields.map(f => <th key={f}>{f}</th>)}</tr></thead>
          <tbody>{pageRows.map(p => (
            <tr key={p.d}><td>{M.formatDate(p.d, freq)}</td><td>{fmt(p.v)}</td>{fields[2] && <td>{fmt(original.get(p.d))}</td>}</tr>
          ))}</tbody>
        </table>
      </div>
      <div className="pagination">
        <span>Mostrando {pageRows.length ? fmt(current * limit + 1) : 0}–{fmt(current * limit + pageRows.length)} de {fmt(points.length)}</span>
        <div>
          <select aria-label="Filas por página" value={limit} onChange={e => { setLimit(Number(e.target.value)); setPage(0); }}>{[50, 100, 250].map(n => <option key={n} value={n}>{n} por página</option>)}</select>
          <button disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft size={14} /> Anterior</button>
          <button disabled={(current + 1) * limit >= points.length} onClick={() => setPage(current + 1)}>Siguiente <ChevronRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}
