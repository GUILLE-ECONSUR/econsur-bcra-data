'use client';
import { useEffect, useState } from 'react';
import { Database, Download, FileSpreadsheet, Trash2 } from 'lucide-react';
import { ADJUSTMENTS, adjustmentsFor, align, buildSeries, reindex, calcLabel, calcsFor, newSpec, DEFAULT_SETTINGS, type Adjust, type Calc, type Settings, type Spec } from '@/lib/analysis';
import { loadVariable } from '@/lib/data';
import { downloadCsv, downloadExcel, type Row } from '@/lib/export';
import { useAsync } from '@/lib/hooks';
import type { ChartStyle } from '@/lib/chart';
import { kindOf, shortUnit } from '@/lib/variables';
import type { Variable } from '@/lib/types';
import Chart from './Chart';
import X13Settings from './X13Settings';
import { COLORS, DEFAULT_RANGE, fmt, RangeFilter, rangeDates, VariablePicker, type Range } from './common';

const MAX = COLORS.length;
const STORAGE = 'series-bcra:laboratorio:v1';

type LabSpec = Spec & { key: string; color: number; style?: ChartStyle };
type Saved = { specs: LabSpec[]; settings: Settings; range: Range };
const EMPTY: Saved = { specs: [], settings: DEFAULT_SETTINGS, range: DEFAULT_RANGE };

const make = (color: number, id: string, extra: Partial<Spec> = {}): LabSpec => ({ ...newSpec(id, extra), key: `${id}-${color}-${Date.now()}`, color });

const PRESETS: { name: string; build: () => Saved }[] = [
  { name: 'Reservas y dólar mayorista (doble eje)', build: () => ({ ...EMPTY, specs: [make(0, '1'), make(1, '5', { axis: 'right' })] }) },
  {
    name: 'Base monetaria, M2 y préstamos en términos reales',
    build: () => ({ specs: [make(0, '15', { adjust: 'cer', calc: 'index' }), make(1, '109', { adjust: 'cer', calc: 'index' }), make(2, '26', { adjust: 'cer', calc: 'index' })], settings: { ...DEFAULT_SETTINGS, frequency: 'M', method: 'mean' }, range: { months: '36', from: '', to: '' } })
  },
  { name: 'Tasas BADLAR y TAMAR contra inflación', build: () => ({ specs: [make(0, '7'), make(1, '44'), make(2, '28')], settings: { ...DEFAULT_SETTINGS, frequency: 'M' }, range: DEFAULT_RANGE }) },
  { name: 'Dólar mayorista nominal y a precios constantes', build: () => ({ specs: [make(0, '5'), make(1, '5', { adjust: 'ipc' })], settings: DEFAULT_SETTINGS, range: { months: '120', from: '', to: '' } }) },
  { name: 'Préstamos y depósitos privados, variación interanual real', build: () => ({ specs: [make(0, '117', { adjust: 'cer', calc: 'yoy' }), make(1, '102', { adjust: 'cer', calc: 'yoy' })], settings: { ...DEFAULT_SETTINGS, frequency: 'M' }, range: DEFAULT_RANGE }) }
];

function restore(variables: Variable[]): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE) ?? 'null');
    if (!saved?.specs) return EMPTY;
    return { ...EMPTY, ...saved, specs: saved.specs.filter((s: Spec) => typeof s?.id === 'string') };
  } catch {
    return EMPTY;
  }
}

export default function Lab({ variables, version }: { variables: Variable[]; version: number }) {
  const [state, setState] = useState<Saved | null>(null);
  useEffect(() => setState(restore(variables)), [variables]);
  useEffect(() => {
    if (state) try { localStorage.setItem(STORAGE, JSON.stringify(state)); } catch {}
  }, [state]);
  return state ? <Workbench variables={variables} state={state} setState={setState} version={version} /> : null;
}

function Workbench({ variables, state, setState, version }: { variables: Variable[]; state: Saved; setState: (s: Saved) => void; version: number }) {
  const { settings, range } = state;
  const byId = new Map(variables.map(v => [v.id, v]));
  const specs = state.specs.filter(s => byId.has(s.id));
  // Las series que hoy no están en el catálogo se conservan guardadas.
  const unavailable = state.specs.filter(s => !byId.has(s.id));
  const update = (next: Saved) => setState({ ...next, specs: [...next.specs, ...unavailable] });
  const patch = (key: string, change: Partial<LabSpec>) => update({ ...state, specs: specs.map(s => (s.key === key ? { ...s, ...change } : s)) });
  const set = (change: Partial<Settings>) => update({ ...state, settings: { ...settings, ...change } });
  const freeColor = () => COLORS.findIndex((_, i) => !specs.some(s => s.color === i));
  const add = (id: string) => update({ ...state, specs: [...specs, make(freeColor(), id)] });

  // El tipo de gráfico y el color no cambian los cálculos.
  const identity = JSON.stringify([specs.map(({ style, color, ...s }) => s), settings]);
  const built = useAsync(specs.length ? `lab:${identity}` : '', () =>
    Promise.all(specs.map(s => buildSeries(byId.get(s.id)!, s, settings))), version);

  const complete = built.data?.length === specs.length ? built.data : undefined;
  const lastDate = complete?.map(r => r.series.points.at(-1)?.d ?? '').sort().at(-1);
  const [from, to] = rangeDates(range, lastDate);
  const results = complete && reindex(complete, from, settings.base);
  const view = results ? align(results, from, to) : undefined;
  const usesX13 = specs.some(s => s.x13);

  const chartSeries = (results ?? []).map((r, i) => ({
    key: specs[i].key,
    name: `${i + 1}. ${r.variable.descripcion}`,
    color: COLORS[specs[i].color],
    axis: specs[i].axis,
    unit: r.unit,
    values: view!.columns[i]
  }));
  const styles = Object.fromEntries(specs.map(s => [s.key, s.style ?? { type: 'line' as const, label: false }]));
  const mixed = (['left', 'right'] as const).filter(a => new Set((results ?? []).filter((_, i) => specs[i].axis === a).map(r => (r.unit.startsWith('%') ? '%' : r.unit))).size > 1);

  const columns = (results ?? []).map((r, i) => `${i + 1}. ${r.variable.descripcion} (${r.label})`);
  const exportRows: Row[] = (view?.dates ?? []).map((d, row) => Object.fromEntries([['fecha', d], ...columns.map((c, i) => [c, view!.columns[i][row]])]));
  const metadata: Row[] = (results ?? []).map((r, i) => ({ serie: columns[i], variable: r.variable.id, unidad: r.unit, fuente: 'BCRA, API de estadísticas' }));

  return (
    <div className="lab">
      <div className="presets">
        <span>Análisis armados:</span>
        {PRESETS.map(p => <button key={p.name} className="tab active" onClick={() => setState(p.build())}>{p.name}</button>)}
        {!!specs.length && <button className="clear-filters" onClick={() => setState(EMPTY)}>Vaciar</button>}
      </div>

      {!!unavailable.length && <div className="notice">{unavailable.length} serie(s) guardada(s) no están disponibles en este momento. Se conservan y volverán a aparecer.</div>}

      <div className="lab-block">
        <h3>1. Elegí las series (hasta {MAX})</h3>
        <VariablePicker variables={variables} selected={specs.map(s => s.id)} max={MAX}
          onPick={id => (specs.some(s => s.id === id) ? update({ ...state, specs: specs.filter(s => s.id !== id) }) : add(id))} />
      </div>

      {!specs.length ? <div className="chart-empty">Agregá una serie o usá uno de los análisis armados.</div> : (
        <>
          <div className="lab-block">
            <h3>2. Transformaciones</h3>
            <div className="table-wrap">
              <table className="lab-table">
                <thead><tr><th>Serie</th><th>Ajuste</th><th>Desestacionalizar (X-13)</th><th>Promedio móvil</th><th>Cálculo</th><th>Eje</th><th /></tr></thead>
                <tbody>
                  {specs.map((spec, i) => {
                    const v = byId.get(spec.id)!;
                    const rate = kindOf(v) === 'rate';
                    const freq = results?.[i]?.series.freq ?? 'M';
                    const calcs = calcsFor(v);
                    return (
                      <tr key={spec.key}>
                        <td><i className="swatch" style={{ background: COLORS[spec.color] }} /><b>{v.descripcion}</b><small>{shortUnit(v.unidad)} · {v.periodicidad === 'D' ? 'diaria' : 'mensual o trimestral'}</small></td>
                        <td><select aria-label="Ajuste" value={spec.adjust} disabled={adjustmentsFor(v).length < 2} onChange={e => patch(spec.key, { adjust: e.target.value as Adjust })}>
                          {adjustmentsFor(v).map(a => <option key={a} value={a}>{ADJUSTMENTS[a]}</option>)}
                        </select></td>
                        <td><select aria-label="Desestacionalizar" value={spec.x13 ?? ''} onChange={e => patch(spec.key, { x13: (e.target.value || undefined) as Spec['x13'] })}>
                          <option value="">No</option><option value="sa">Serie desestacionalizada</option><option value="tc">Tendencia-ciclo</option>
                        </select></td>
                        <td><select aria-label="Promedio móvil" value={spec.average} onChange={e => patch(spec.key, { average: Number(e.target.value) })}>
                          {[0, 3, 5, 6, 12, 20, 30, 60].map(n => <option key={n} value={n}>{n ? `${n} datos` : 'No'}</option>)}
                        </select></td>
                        <td><select aria-label="Cálculo" value={calcs.includes(spec.calc) ? spec.calc : 'level'} onChange={e => patch(spec.key, { calc: e.target.value as Calc })}>
                          {calcs.map(c => <option key={c} value={c}>{calcLabel(c, freq, rate)}</option>)}
                        </select></td>
                        <td><select aria-label="Eje" value={spec.axis} onChange={e => patch(spec.key, { axis: e.target.value as Spec['axis'] })}>
                          <option value="left">Izquierdo</option><option value="right">Derecho</option>
                        </select></td>
                        <td><button className="icon-button" aria-label={`Quitar ${v.descripcion}`} onClick={() => update({ ...state, specs: specs.filter(s => s.key !== spec.key) })}><Trash2 size={13} /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="filters">
              <label className="dim">Mes base (base 100 y precios constantes)
                <input type="month" className="date-input" value={settings.base} onChange={e => set({ base: e.target.value })} />
              </label>
              <label className="check"><input type="checkbox" checked={!!settings.rebase} onChange={e => set({ rebase: e.target.checked })} /> Saldos y precios en base 100</label>
              <label className="dim">Frecuencia
                <select value={settings.frequency} onChange={e => set({ frequency: e.target.value as Settings['frequency'] })}>
                  <option value="">Original</option><option value="M">Mensual</option><option value="Q">Trimestral</option><option value="A">Anual</option>
                </select>
              </label>
              <label className="dim">Criterio al cambiar de frecuencia
                <select value={settings.method} onChange={e => set({ method: e.target.value as Settings['method'] })}>
                  <option value="">Automático según la serie</option><option value="mean">Promedio</option><option value="last">Fin de período</option><option value="sum">Suma</option>
                </select>
              </label>
            </div>
            <div className="filters"><RangeFilter range={range} onChange={r => update({ ...state, range: r })} /></div>
            {usesX13 && <X13Settings config={settings.x13} onChange={x13 => set({ x13 })} />}
          </div>

          <div className="lab-block">
            <h3>3. Gráfico</h3>
            {built.error && <div className="notice error">{built.error}</div>}
            {mixed.map(a => <div className="notice" key={a}>El eje {a === 'left' ? 'izquierdo' : 'derecho'} mezcla unidades. Pasá una serie al otro eje o usá “base 100”.</div>)}
            {results?.flatMap((r, i) => r.warnings.map(w => <div className="notice" key={specs[i].key + w}>{r.variable.descripcion}: {w}</div>))}
            {!view?.dates.length ? <div className="chart-empty">{built.loading ? (usesX13 ? 'Calculando con X-13…' : 'Consultando series…') : built.error ? '' : 'No hay datos para esta combinación.'}</div> : (
              <Chart name="econsur-bcra-laboratorio" height={440} series={chartSeries} labels={view.labels} connect={view.connect}
                styles={styles} onStyle={(key, style) => patch(key, { style })} />
            )}
            <ul className="series-notes">{results?.map((r, i) => <li key={specs[i].key}><b>{i + 1}.</b> {r.variable.descripcion} — {r.label}</li>)}</ul>
          </div>

          <div className="lab-block">
            <div className="table-head">
              <strong>4. Resultados procesados</strong>
              <span>{fmt(exportRows.length)} fechas</span>
              <div className="export-actions">
                <button className="download" disabled={!exportRows.length} onClick={() => downloadCsv('econsur-bcra-laboratorio', ['fecha', ...columns], exportRows)}><Download size={14} /> CSV</button>
                <button className="download" disabled={!exportRows.length} onClick={() => downloadExcel('econsur-bcra-laboratorio', ['fecha', ...columns], exportRows)}><FileSpreadsheet size={14} /> Excel</button>
                <button className="download" disabled={!results} onClick={() => downloadCsv('econsur-bcra-laboratorio-fuentes', ['serie', 'variable', 'unidad', 'fuente'], metadata)}><Download size={14} /> Fuentes</button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Fecha</th>{columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>{(view?.dates ?? []).map((_, i) => i).reverse().slice(0, 120).map(row => (
                  <tr key={view!.dates[row]}><td>{view!.labels[row]}</td>{view!.columns.map((c, i) => <td key={i}>{fmt(c[row])}</td>)}</tr>
                ))}</tbody>
              </table>
            </div>
            {exportRows.length > 120 && <p className="updated">Se muestran las últimas 120 fechas; las descargas incluyen todo el período elegido.</p>}
          </div>
        </>
      )}
      <FullDownload variables={variables} selected={specs.map(s => byId.get(s.id)!)} />
    </div>
  );
}

function FullDownload({ variables, selected }: { variables: Variable[]; selected: Variable[] }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const unique = Array.from(new Map(selected.map(v => [v.id, v])).values());

  // Historia completa de las series elegidas, sin transformaciones ni recortes.
  const history = async () => {
    setBusy(true);
    setStatus('Consultando…');
    try {
      const rows: Row[] = [];
      for (const v of unique) {
        const s = await loadVariable(v);
        for (const p of s.points) rows.push({ variable: v.id, descripcion: v.descripcion, unidad: v.unidad, fecha: p.d, valor: p.v });
      }
      downloadCsv('econsur-bcra-historia-completa', ['variable', 'descripcion', 'unidad', 'fecha', 'valor'], rows);
      setStatus(`Listo: ${fmt(rows.length)} filas.`);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'No se pudo descargar.');
    } finally {
      setBusy(false);
    }
  };
  const catalog = () => downloadCsv('econsur-bcra-catalogo', ['id', 'descripcion', 'categoria', 'tipoSerie', 'periodicidad', 'unidad', 'moneda', 'desde', 'hasta', 'ultimo'], variables as unknown as Row[]);

  return (
    <div className="lab-block">
      <h3><Database size={14} /> Datos originales</h3>
      <div className="filters">
        <button className="primary" disabled={busy || !unique.length} onClick={history}><Download size={14} /> Historia completa de las series elegidas</button>
        <button className="download" onClick={catalog}><Download size={14} /> Catálogo de variables</button>
        <span className="updated" role="status">{status}</span>
      </div>
    </div>
  );
}
