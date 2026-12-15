'use client';
import { useState } from 'react';
import { cached, loadDaily, loadRows } from '@/lib/data';
import { useAsync } from '@/lib/hooks';
import * as M from '@/lib/math';
import { isPesos, kindOf, shortUnit } from '@/lib/variables';
import type { Bar } from '@/lib/draw-bars';
import type { Variable } from '@/lib/types';
import BarChart from './BarChart';
import { fmt, signed, VariablePicker } from './common';

export type BarView = 'factores-base' | 'factores-reservas' | 'grupos' | 'monedas';
export const BAR_VIEWS: { id: BarView; title: string; description: string }[] = [
  { id: 'factores-base', title: 'Factores de la base monetaria', description: 'Qué explicó la expansión o contracción de la base en el período (suma de flujos diarios).' },
  { id: 'factores-reservas', title: 'Factores de variación de las reservas', description: 'Qué explicó el cambio de las reservas internacionales en el período (suma de flujos diarios).' },
  { id: 'grupos', title: 'Préstamos, depósitos y otros en barras', description: 'Comparación de saldos o de sus variaciones entre líneas, tipos de depósito o titulares.' },
  { id: 'monedas', title: 'Cotizaciones: variación por moneda', description: 'Cuánto subió o bajó el peso frente a cada moneda entre dos fechas.' }
];

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const FACTORS = { 'factores-base': { ids: range(47, 59), total: '46' }, 'factores-reservas': { ids: range(78, 82), total: '77' } };
const GROUPS: Record<string, { text: string; ids: string[] }> = {
  prestamos: { text: 'Préstamos al sector privado en pesos, por línea', ids: range(110, 116) },
  prestamosUsd: { text: 'Préstamos al sector privado en dólares, por línea', ids: range(118, 124) },
  depositos: { text: 'Depósitos del sector privado en pesos, por tipo', ids: range(94, 98) },
  agregados: { text: 'Agregados y principales saldos', ids: ['1', '15', '17', '21', '26', '109', '197'] },
  propia: { text: 'Selección propia (cualquier variable)', ids: [] }
};

const clean = (text: string) => {
  const t = text.replace(/^(Efecto monetario|Variación de reservas internacionales)( de las| de los| de la| del| de| por)? /i, '')
    .replace(/ otorgad[oa]s?( mediante)?( al sector privado( no financiero)?)?| del sector privado no financiero/gi, '').replace(/\s+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

type Props = { view: BarView; variables: Variable[]; version: number };

export default function Breakdown({ view, variables, version }: Props) {
  const meta = BAR_VIEWS.find(v => v.id === view)!;
  return (
    <div className="data-panel">
      <div className="data-title"><div><div className="eyebrow">COMPARACIONES EN BARRAS</div><h3>{meta.title}</h3><p>{meta.description}</p></div></div>
      {view === 'monedas' ? <Currencies version={version} />
        : view === 'grupos' ? <Groups variables={variables} version={version} />
        : <Factors key={view} view={view} variables={variables} version={version} />}
    </div>
  );
}

const PERIODS = { month: 'Último mes completo', mtd: 'Mes en curso', ytd: 'Año en curso', year: 'Últimos 12 meses', custom: 'Entre dos fechas' };

function Factors({ view, variables, version }: Props & { view: keyof typeof FACTORS }) {
  const [period, setPeriod] = useState<keyof typeof PERIODS>('ytd');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState(true);
  const { ids, total } = FACTORS[view];
  const names = new Map(variables.map(v => [v.id, v]));
  const since = [from, M.addMonths(new Date().toISOString().slice(0, 10), -15)].filter(Boolean).sort()[0];
  const { data, error, loading } = useAsync(`factors:${view}:${version}:${since}`, () => Promise.all([total, ...ids].map(id => loadDaily(id, since))));

  const last = data?.[0].at(-1)?.d;
  let start = '';
  let end = '';
  if (last) {
    const { y, m } = M.parts(last);
    const complete = last >= M.addDays(M.monthEnd(y, m), -2);
    if (period === 'month') { end = complete ? M.monthEnd(y, m) : M.monthEnd(y, m - 1); start = M.addDays(M.monthEnd(M.parts(end).y, M.parts(end).m - 1), 1); }
    if (period === 'mtd') { start = M.addDays(M.monthEnd(y, m - 1), 1); end = last; }
    if (period === 'ytd') { start = `${y}-01-01`; end = last; }
    if (period === 'year') { start = M.addDays(M.addMonths(last, -12), 1); end = last; }
    if (period === 'custom') { start = from || `${y}-01-01`; end = to || last; }
  }
  const sum = (points: { d: string; v: number }[]) => points.filter(p => p.d >= start && p.d <= end).reduce((a, p) => a + p.v, 0);
  const unit = shortUnit(names.get(total)?.unidad ?? '');
  const factors: Bar[] = data ? ids.map((id, i) => ({ label: clean(names.get(id)?.descripcion ?? `Variable ${id}`), value: sum(data[i + 1]) })).filter(b => b.value !== 0) : [];
  if (sort) factors.sort((a, b) => b.value - a.value);
  const bars: Bar[] = data ? [{ label: 'Variación total', value: sum(data[0]), kind: 'total' as const }, ...factors] : [];
  const caption = start ? `${unit}, del ${M.formatDate(start, 'D')} al ${M.formatDate(end, 'D')}` : '';

  return (
    <div className="chart-card">
      <div className="filters">
        <label className="dim">Período<select value={period} onChange={e => setPeriod(e.target.value as keyof typeof PERIODS)}>{Object.entries(PERIODS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        {period === 'custom' && <>
          <label className="dim">Desde<input type="date" className="date-input" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label className="dim">Hasta<input type="date" className="date-input" value={to} onChange={e => setTo(e.target.value)} /></label>
        </>}
        <label className="check"><input type="checkbox" checked={sort} onChange={e => setSort(e.target.checked)} /> Ordenar de mayor a menor</label>
      </div>
      {error && <div className="notice error">{error}</div>}
      {loading ? <div className="chart-empty">Consultando factores…</div> : bars.length ? (
        <><BarChart name={`econsur-bcra-${view}`} bars={bars} caption={caption} decimals={0} signed />
          <p className="updated">Valores positivos expanden y negativos contraen. Último dato: {last && M.formatDate(last, 'D')}.</p></>
      ) : !error && <div className="chart-empty">No hay datos en el período.</div>}
    </div>
  );
}

const AGAINST = { '1': 'un mes antes', dic: 'fin del año anterior', '12': 'un año antes' };

function Groups({ variables, version }: { variables: Variable[]; version: number }) {
  const [group, setGroup] = useState('prestamos');
  const [own, setOwn] = useState<string[]>(['15', '26']);
  const [metric, setMetric] = useState<'level' | 'change'>('change');
  const [against, setAgainst] = useState<keyof typeof AGAINST>('12');
  const [real, setReal] = useState(true);
  const [sort, setSort] = useState<'value' | 'catalog'>('value');
  const comparable = variables.filter(v => ['stock', 'price'].includes(kindOf(v)) && !/^[A-Z]{3}$/.test(v.id));
  const ids = group === 'propia' ? own : GROUPS[group].ids;
  const chosen = ids.map(id => comparable.find(v => v.id === id)).filter((v): v is Variable => !!v);
  const since = M.addMonths(new Date().toISOString().slice(0, 10), -18);

  const { data, error, loading } = useAsync(chosen.length ? `groups:${version}:${ids.join()}:${real}` : '', async () => {
    const cer = real && chosen.some(isPesos) ? await loadDaily('30', since) : undefined;
    return Promise.all(chosen.map(async v => ({ v, rows: await loadRows(v.id, since), cer: cer && isPesos(v) ? cer : undefined })));
  });

  const series = data?.map(x => ({ ...x, s: M.makeSeries(x.v.periodicidad, x.rows) })).filter(x => x.s.points.length);
  // Fecha común: el último dato que tienen todas.
  const date = series?.map(x => x.s.points.at(-1)!.d).sort()[0];
  const items = (series ?? []).map(({ v, s, cer }) => {
    const tolerance = M.tolerance(s.freq);
    const current = M.atOrBefore(s.points, date!, tolerance);
    const previousDate = against === 'dic' ? `${M.parts(date!).y - 1}-12-31` : M.addMonths(date!, -Number(against));
    const previous = M.atOrBefore(s.points, previousDate, tolerance);
    let change: number | null = null;
    if (current && previous && previous.v > 0) {
      const price = (d: string) => (cer ? M.atOrBefore(cer, d, 12)?.v : 1);
      const a = price(current.d);
      const b = price(previous.d);
      if (a && b) change = ((current.v / a) / (previous.v / b) - 1) * 100;
    }
    return { v, level: current?.v, change };
  });
  const units = Array.from(new Set(chosen.map(v => shortUnit(v.unidad))));
  const byChange = metric === 'change';
  let bars: Bar[] = items.flatMap(i => {
    const value = byChange ? i.change : i.level;
    return value === null || value === undefined ? [] : [{
      label: clean(i.v.descripcion), value, change: i.change,
      note: byChange ? `(${fmt(i.level)})` : i.change === null ? undefined : `(${signed(i.change)})`
    }];
  });
  if (sort === 'value') bars = bars.sort((a, b) => b.value - a.value);
  const realText = real && chosen.some(isPesos) ? ' real (CER)' : ' nominal';
  const caption = !date ? '' : byChange
    ? `Variación %${realText} al ${M.formatDate(date, 'D')} contra ${AGAINST[against]}. Entre paréntesis, saldo en ${units.join(' / ').toLowerCase()}`
    : `Saldo en ${units.join(' / ').toLowerCase()} al ${M.formatDate(date, 'D')}. Entre paréntesis, variación%${realText} contra ${AGAINST[against]}`;

  return (
    <div className="chart-card">
      <div className="filters">
        <label className="dim">Grupo<select value={group} onChange={e => setGroup(e.target.value)}>{Object.entries(GROUPS).map(([v, g]) => <option key={v} value={v}>{g.text}</option>)}</select></label>
        <label className="dim">Mostrar<select value={metric} onChange={e => setMetric(e.target.value as typeof metric)}><option value="change">Variación %</option><option value="level">Saldo</option></select></label>
        <label className="dim">Comparar contra<select value={against} onChange={e => setAgainst(e.target.value as keyof typeof AGAINST)}>{Object.entries(AGAINST).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        <label className="dim">Orden<select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="value">Mayor a menor</option><option value="catalog">Del catálogo</option></select></label>
        <label className="check"><input type="checkbox" checked={real} onChange={e => setReal(e.target.checked)} /> Variación real de montos en pesos (CER)</label>
      </div>
      {group === 'propia' && <VariablePicker variables={comparable} selected={own} max={30} placeholder="Ej.: préstamos provinciales, depósitos Córdoba…"
        onPick={id => setOwn(o => o.includes(id) ? o.filter(x => x !== id) : [...o, id])} />}
      {units.length > 1 && metric === 'level' && <div className="notice">La selección mezcla unidades ({units.join(', ')}): para compararlas usá la variación %.</div>}
      {error && <div className="notice error">{error}</div>}
      {loading ? <div className="chart-empty">Consultando series…</div> : bars.length
        ? <BarChart name="econsur-bcra-comparacion" bars={bars} caption={caption} decimals={byChange ? 1 : 0} signed={byChange} suffix={byChange ? '%' : ''} />
        : !error && <div className="chart-empty">{chosen.length ? 'No hay datos comparables.' : 'Seleccioná al menos una variable.'}</div>}
    </div>
  );
}

type Quotes = { date: string; quotes: { code: string; name: string; value: number }[] };

function Currencies({ version }: { version: number }) {
  const [against, setAgainst] = useState<'1' | 'dic' | '12' | 'custom'>('1');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [top, setTop] = useState(true);
  const { data, error, loading } = useAsync(`fx:${version}:${against}:${start}:${end}`, async () => {
    const current = await cached<Quotes>(end ? `/api/cotizaciones?fecha=${end}` : '/api/cotizaciones');
    const before = against === 'custom' ? start || M.addMonths(current.date, -1)
      : against === 'dic' ? `${M.parts(current.date).y - 1}-12-31` : M.addMonths(current.date, -Number(against));
    return { current, previous: await cached<Quotes>(`/api/cotizaciones?fecha=${before}`) };
  });

  // Se excluyen el peso, el dólar de referencia duplicado y las monedas sin cotización.
  const previous = new Map(data?.previous.quotes.map(q => [q.code, q.value]));
  let bars: Bar[] = (data?.current.quotes ?? []).flatMap(q => {
    const old = previous.get(q.code);
    return q.value > 0 && old && old > 0 && q.code !== 'ARS' ? [{ label: `${q.code} · ${q.name}`, value: (q.value / old - 1) * 100, note: `($ ${fmt(q.value)})` }] : [];
  }).sort((a, b) => b.value - a.value);
  const main = ['USD', 'EUR', 'BRL', 'CNY', 'GBP', 'CHF', 'JPY', 'CLP', 'UYU', 'PYG', 'BOB', 'MXN', 'COP', 'PEN', 'XAU', 'XAG', 'XDR', 'AUD', 'CAD'];
  if (top) bars = bars.filter(b => main.includes(b.label.slice(0, 3)));

  return (
    <div className="chart-card">
      <div className="filters">
        <label className="dim">Comparar contra<select value={against} onChange={e => setAgainst(e.target.value as typeof against)}><option value="1">un mes antes</option><option value="dic">fin del año anterior</option><option value="12">un año antes</option><option value="custom">otra fecha</option></select></label>
        {against === 'custom' && <label className="dim">Fecha inicial<input type="date" className="date-input" value={start} onChange={e => setStart(e.target.value)} /></label>}
        <label className="dim">Fecha final<input type="date" className="date-input" value={end} onChange={e => setEnd(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={top} onChange={e => setTop(e.target.checked)} /> Solo principales monedas y metales</label>
      </div>
      {error && <div className="notice error">{error}</div>}
      {loading ? <div className="chart-empty">Consultando cotizaciones…</div> : bars.length ? (
        <BarChart name="econsur-bcra-monedas" bars={bars} decimals={1} signed suffix="%"
          caption={`Variación % de la cotización en pesos, del ${M.formatDate(data!.previous.date, 'D')} al ${M.formatDate(data!.current.date, 'D')}. Entre paréntesis, pesos por unidad`} />
      ) : !error && <div className="chart-empty">No hay cotizaciones comparables.</div>}
    </div>
  );
}
