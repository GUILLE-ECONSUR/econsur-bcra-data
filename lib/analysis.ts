// Cadena de transformaciones de una serie:
// ajuste (IPC, CER o dólares) → frecuencia → X-13 → promedio móvil → cálculo.
import * as M from './math';
import { cached, loadCpi, loadDaily, loadVariable } from './data';
import { canDeflate, defaultMethod, isPesos, kindOf, shortUnit } from './variables';
import { X13_DEFAULTS, type X13Config, type X13Response } from './x13-config';
import type { Variable } from './types';

export type Adjust = 'none' | 'ipc' | 'cer' | 'usd';
export type Calc = 'level' | 'mom' | 'yoy' | 'ytd' | 'cumulative' | 'index';
export type Spec = {
  id: string;
  adjust: Adjust;
  x13?: 'sa' | 'tc';
  average: number; // 0 = sin promedio móvil
  calc: Calc;
  axis: 'left' | 'right';
};
export type Settings = {
  frequency: '' | 'M' | 'Q' | 'A';
  method: '' | M.Method;
  /** Mes base (AAAA-MM) para precios constantes y base 100. */
  base: string;
  rebase?: boolean;
  x13?: ClientX13;
};
/** `auto`: días hábiles solo para flujos. */
export type ClientX13 = Omit<X13Config, 'days'> & { days: X13Config['days'] | 'auto' };
export const CLIENT_X13: ClientX13 = { ...X13_DEFAULTS, days: 'auto' };

export const DEFAULT_SETTINGS: Settings = { frequency: '', method: '', base: '' };
export const newSpec = (id: string, extra: Partial<Spec> = {}): Spec => ({ id, adjust: 'none', average: 0, calc: 'level', axis: 'left', ...extra });

export const ADJUSTMENTS: Record<Adjust, string> = { none: 'Sin ajuste', ipc: 'Real (IPC)', cer: 'Real (CER)', usd: 'En dólares (TC mayorista)' };
export const adjustmentsFor = (v: Variable): Adjust[] => ['none', ...(canDeflate(v) ? ['ipc', 'cer'] as const : []), ...(isPesos(v) ? ['usd'] as const : [])];

export function calcsFor(v: Variable): Calc[] {
  const kind = kindOf(v);
  if (kind === 'rate') return ['level', 'mom', 'yoy', 'ytd'];
  if (kind === 'flow') return ['level', 'mom', 'yoy', 'cumulative'];
  return ['level', 'mom', 'yoy', 'ytd', 'index'];
}

const PREVIOUS: Record<M.Freq, string> = { D: 'mensual (contra un mes antes)', M: 'intermensual', Q: 'intertrimestral', A: 'anual' };
export function calcLabel(calc: Calc, freq: M.Freq, rate: boolean) {
  return {
    level: 'Nivel',
    mom: rate ? `Cambio ${PREVIOUS[freq]} (p.p.)` : `Variación ${PREVIOUS[freq]} (%)`,
    yoy: rate ? 'Cambio interanual (p.p.)' : 'Variación interanual (%)',
    ytd: rate ? 'Cambio contra diciembre (p.p.)' : 'Acumulada contra diciembre (%)',
    cumulative: 'Acumulado del año vs. año anterior (%)',
    index: 'Índice base = 100'
  }[calc];
}

export type Result = {
  spec: Spec;
  variable: Variable;
  series: M.Series;
  label: string;
  unit: string;
  warnings: string[];
};

async function runX13(series: M.Series, v: Variable, config: ClientX13) {
  const tail = M.contiguousTail(series);
  const points = tail.points.slice(-780);
  if (!points.length) return { error: 'La serie no tiene datos.' };
  const freq = tail.freq === 'Q' ? 4 : 12;
  const { y, m } = M.parts(points[0].d);
  const days = config.days === 'auto' ? (kindOf(v) === 'flow' ? 'ar' : 'none') : config.days;
  try {
    const result = await cached<X13Response>('/api/x13', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ freq, start: y * freq + (freq === 12 ? m : Math.floor(m / 3)), values: points.map(p => p.v), config: { ...config, days } })
    });
    const as = (values: number[]): M.Series => ({ freq: tail.freq, points: points.map((p, i) => ({ d: p.d, v: values[i] })) });
    return { sa: as(result.sa), tc: as(result.tc), model: result.model, transform: result.transform, cut: points.length < series.points.length };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo desestacionalizar.' };
  }
}

export async function buildSeries(variable: Variable, spec: Spec, settings: Settings): Promise<Result> {
  const warnings: string[] = [];
  const notes: string[] = [];
  const kind = kindOf(variable);
  const rate = kind === 'rate';
  let s = await loadVariable(variable);
  if (!s.points.length) throw new Error(`${variable.descripcion}: el BCRA no devolvió observaciones.`);
  let unit = shortUnit(variable.unidad);

  const adjust = adjustmentsFor(variable).includes(spec.adjust) ? spec.adjust : 'none';
  if (adjust === 'ipc') {
    const cpi = await loadCpi();
    const base = settings.base && cpi.index.has(settings.base) ? settings.base : cpi.last;
    if (settings.base && base !== settings.base) warnings.push('No hay IPC en la fecha base elegida: se usan los precios del último mes publicado.');
    s = M.deflateMonthly(s, cpi.index, base);
    notes.push(`real, a precios de ${base.slice(5)}/${base.slice(0, 4)} (IPC)`);
  } else if (adjust === 'cer') {
    const cer = await loadDaily('30');
    const today = new Date().toISOString().slice(0, 10);
    // El CER se publica con fechas futuras: la base automática es el último dato de la serie.
    const base = settings.base ? M.monthEnd(+settings.base.slice(0, 4), +settings.base.slice(5) - 1) : s.points[s.points.length - 1].d;
    const usable = base > today ? today : base;
    s = M.deflateDaily(s, cer, usable);
    notes.push(`real, a CER del ${M.formatDate(usable, 'D')}`);
  } else if (adjust === 'usd') {
    s = M.toDollars(s, await loadDaily('5'));
    unit = unit.replace(/ARS|\$/, 'US$');
    notes.push('en dólares al TC mayorista');
  }

  // X-13 no admite datos diarios: se pasa antes a frecuencia mensual.
  let target = settings.frequency;
  if (spec.x13 && s.freq === 'D' && !target) target = 'M';
  if (target && target !== s.freq) {
    const method = settings.method || defaultMethod(variable);
    const before = s.freq;
    s = M.toFrequency(s, target, method);
    if (s.freq !== before) {
      notes.push({ mean: 'promedio del período', last: 'fin de período', sum: 'suma del período' }[method]);
      if (kind === 'flow' && method !== 'sum') warnings.push('Es un flujo: lo habitual es sumarlo en el período.');
      if (kind === 'stock' && method === 'sum') warnings.push('Sumar saldos no tiene significado económico.');
    }
  }

  if (spec.x13) {
    const result = await runX13(s, variable, settings.x13 ?? CLIENT_X13);
    if ('error' in result) warnings.push(`${result.error} Se muestra sin desestacionalizar.`);
    else {
      s = result[spec.x13]!;
      notes.push(`${spec.x13 === 'sa' ? 'desestacionalizada' : 'tendencia-ciclo'} con X-13 (cálculo propio; ${result.transform}, modelo ${result.model})`);
      if (result.cut) warnings.push('X-13 usa el tramo final sin huecos de la serie.');
    }
  }
  if (spec.average > 1) {
    s = M.movingAverage(s, spec.average);
    notes.push(`promedio móvil de ${spec.average} ${s.freq === 'D' ? 'observaciones' : 'períodos'}`);
  }

  const calc: Calc = settings.rebase && !rate && kind !== 'flow' ? 'index' : calcsFor(variable).includes(spec.calc) ? spec.calc : 'level';
  if (settings.rebase && (rate || kind === 'flow')) warnings.push('Las tasas y los flujos no se llevan a base 100.');
  const freq = s.freq;
  if (calc === 'mom' || calc === 'yoy' || calc === 'ytd') s = M.change(s, calc, rate);
  if (calc === 'cumulative') s = M.cumulativeChange(s);
  let baseText = '';
  if (calc === 'index') {
    const wanted = settings.base ? `${settings.base}-01` : s.points[0]?.d ?? '';
    const { base, series } = M.rebase(s, wanted);
    if (base) baseText = indexText(base.d, freq);
    else warnings.push('La serie no tiene datos desde la fecha base.');
    s = series;
    unit = 'base 100';
  } else if (calc !== 'level') unit = rate ? 'p.p.' : '%';
  if (kind === 'flow' && (calc === 'mom' || calc === 'yoy')) warnings.push('La variación porcentual de un flujo puede ser muy volátil; se omite cuando la base es cero o negativa.');
  const label = [calc === 'level' ? '' : calc === 'index' ? baseText : calcLabel(calc, freq, rate), ...notes].filter(Boolean).join(' · ') || 'Nivel';
  return { spec, variable, series: s, label, unit, warnings };
}

const indexText = (date: string, freq: M.Freq) => `Índice (${M.formatDate(date, freq)} = 100)`;

/** Sin fecha base elegida, los índices arrancan en 100 al comienzo del período mostrado. */
export function reindex(results: Result[], from: string, base: string): Result[] {
  if (base) return results;
  const indexed = results.filter(r => r.unit === 'base 100' && r.series.points.length);
  if (!indexed.length) return results;
  // Fecha común: desde el inicio del rango y cuando todos los índices ya tienen dato.
  const start = [from, ...indexed.map(r => r.series.points[0].d)].sort().at(-1)!;
  return results.map(r => {
    if (!indexed.includes(r)) return r;
    const { base: point, series } = M.rebase(r.series, start);
    return point ? { ...r, series, label: r.label.replace(/Índice \([^)]*= 100\)/, indexText(point.d, series.freq)) } : r;
  });
}

/** Eje temporal común para varias series. Si conviven frecuencias, cada dato se ubica en su fecha. */
export function align(results: Result[], from = '', to = '') {
  const freqs = results.map(r => r.series.freq);
  const same = new Set(freqs).size <= 1;
  const dates = Array.from(new Set(results.flatMap(r => r.series.points.map(p => p.d))))
    .filter(d => (!from || d >= from) && (!to || d <= to)).sort();
  const columns = results.map(r => {
    const values = new Map(r.series.points.map(p => [p.d, p.v]));
    return dates.map(d => values.get(d) ?? null);
  });
  const freq: M.Freq = same ? freqs[0] ?? 'D' : 'D';
  return { dates, labels: dates.map(d => M.formatDate(d, freq)), columns, connect: results.length > 1, freq };
}
