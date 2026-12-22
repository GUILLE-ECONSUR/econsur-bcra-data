// Cálculos sobre series con fecha (diarias o mensuales). Funciones puras, sin consultas.
// Cada punto lleva la fecha del dato o el último día del período que resume.
// Los rezagos se miden en el calendario, no en posiciones.
import type { Point } from './types';

export type Freq = 'D' | 'M' | 'Q' | 'A';
export type Series = { freq: Freq; points: Point[] };
export type Method = 'mean' | 'last' | 'sum';

const DAY = 86_400_000;
export const toTime = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (y: number, m: number, day: number) => new Date(Date.UTC(y, m, day)).toISOString().slice(0, 10);
export const parts = (d: string) => ({ y: +d.slice(0, 4), m: +d.slice(5, 7) - 1, day: +d.slice(8, 10) });
export const monthEnd = (y: number, m: number) => iso(y, m + 1, 0);
export const addDays = (d: string, n: number) => new Date(toTime(d) + n * DAY).toISOString().slice(0, 10);

/** Misma fecha `n` meses antes o después; el fin de mes sigue siendo fin de mes. */
export function addMonths(d: string, n: number) {
  const { y, m, day } = parts(d);
  const lastOfTarget = parts(monthEnd(y, m + n)).day;
  return iso(y, m + n, d === monthEnd(y, m) ? lastOfTarget : Math.min(day, lastOfTarget));
}

/** Último punto con fecha menor o igual a `d` (búsqueda binaria), dentro de `tolerance` días. */
export function atOrBefore(points: Point[], d: string, tolerance = Infinity): Point | undefined {
  let lo = 0;
  let hi = points.length - 1;
  let found: Point | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].d <= d) { found = points[mid]; lo = mid + 1; } else hi = mid - 1;
  }
  return found && (tolerance === Infinity || (toTime(d) - toTime(found.d)) / DAY <= tolerance) ? found : undefined;
}

/** Margen para feriados y fines de semana al buscar un dato anterior. */
export const tolerance = (freq: Freq) => (freq === 'D' ? 12 : 0);
const LAG_MONTHS: Record<Freq, number> = { D: 1, M: 1, Q: 3, A: 12 };

export function makeSeries(periodicity: string, rows: [string, number][]): Series {
  // Algunas variables figuran como diarias pero tienen un dato por mes (p. ej. la inflación).
  const tail = rows.slice(-13);
  const monthly = periodicity === 'D' && tail.length > 6 && (toTime(tail[tail.length - 1][0]) - toTime(tail[0][0])) / DAY / (tail.length - 1) > 25;
  if (periodicity === 'D' && !monthly) return { freq: 'D', points: rows.map(([d, v]) => ({ d, v })) };
  const step = periodicity === 'T' || periodicity === 'Q' ? 'Q' : 'M';
  const map = new Map<string, number>();
  for (const [date, v] of rows) { const { y, m } = parts(date); map.set(monthEnd(y, step === 'Q' ? m - (m % 3) + 2 : m), v); }
  return { freq: step, points: [...map].map(([d, v]) => ({ d, v })) };
}

const bucketEnd = (d: string, target: Freq) => {
  const { y, m } = parts(d);
  return target === 'A' ? monthEnd(y, 11) : target === 'Q' ? monthEnd(y, m - (m % 3) + 2) : monthEnd(y, m);
};
const RANK: Record<Freq, number> = { D: 0, M: 1, Q: 2, A: 3 };

/** Baja de frecuencia. Solo conserva períodos completos. */
export function toFrequency(s: Series, target: Freq, method: Method): Series {
  if (RANK[target] <= RANK[s.freq] || !s.points.length) return s;
  const groups = new Map<string, number[]>();
  for (const p of s.points) {
    const key = bucketEnd(p.d, target);
    groups.set(key, [...(groups.get(key) ?? []), p.v]);
  }
  const first = s.points[0].d;
  const last = s.points[s.points.length - 1].d;
  const months = target === 'A' ? 12 : target === 'Q' ? 3 : 1;
  const points: Point[] = [];
  for (const [end, list] of groups) {
    if (s.freq === 'D') {
      // El período en curso y uno iniciado a mitad de camino quedan fuera.
      const start = addDays(addMonths(end, -months), 1);
      if (first > addDays(start, 6) || last < addDays(end, -3)) continue;
    } else if (list.length !== months / (s.freq === 'Q' ? 3 : 1)) continue;
    const sum = list.reduce((a, b) => a + b, 0);
    points.push({ d: end, v: method === 'last' ? list[list.length - 1] : method === 'sum' ? sum : sum / list.length });
  }
  return { freq: target, points };
}

const map = (s: Series, fn: (p: Point, i: number) => number | null): Series => {
  const points: Point[] = [];
  s.points.forEach((p, i) => {
    const v = fn(p, i);
    if (v !== null && Number.isFinite(v)) points.push({ d: p.d, v });
  });
  return { freq: s.freq, points };
};
const ratio = (a: number, b: number | undefined) => (b === undefined || b <= 0 ? null : (a / b - 1) * 100);

/** Valor `months` meses antes (o el anterior disponible, con margen por feriados). */
const lagged = (s: Series, d: string, months: number) => atOrBefore(s.points, addMonths(d, -months), tolerance(s.freq))?.v;
const yearClose = (s: Series, d: string) => atOrBefore(s.points, `${parts(d).y - 1}-12-31`, tolerance(s.freq))?.v;

export type Change = 'mom' | 'yoy' | 'ytd';
/** Variación % (o diferencia en p.p. si la serie ya es una tasa). */
export function change(s: Series, kind: Change, asDifference = false) {
  return map(s, p => {
    const base = kind === 'ytd' ? yearClose(s, p.d) : lagged(s, p.d, kind === 'yoy' ? 12 : LAG_MONTHS[s.freq]);
    if (asDifference) return base === undefined ? null : p.v - base;
    return ratio(p.v, base);
  });
}

/** Flujos: suma del año hasta la fecha contra igual tramo del año anterior. */
export function cumulativeChange(s: Series) {
  const running = new Map<string, number>();
  let year = 0;
  let sum = 0;
  for (const p of s.points) {
    if (parts(p.d).y !== year) { year = parts(p.d).y; sum = 0; }
    sum += p.v;
    running.set(p.d, sum);
  }
  const totals: Series = { freq: s.freq, points: [...running].map(([d, v]) => ({ d, v })) };
  return map(totals, p => {
    const previous = atOrBefore(totals.points, addMonths(p.d, -12), tolerance(s.freq));
    return previous && parts(previous.d).y === parts(p.d).y - 1 && previous.v !== 0 && previous.v > 0 ? (p.v / previous.v - 1) * 100 : null;
  });
}

/** En series mensuales o menos frecuentes la ventana es de calendario: si falta un período, no hay dato. */
export function movingAverage(s: Series, window: number): Series {
  const step = s.freq === 'D' ? 0 : s.freq === 'M' ? 1 : s.freq === 'Q' ? 3 : 12;
  return map(s, (p, i) => {
    if (i < window - 1) return null;
    const { y, m } = parts(p.d);
    if (step && s.points[i - window + 1].d !== monthEnd(y, m - step * (window - 1))) return null;
    let sum = 0;
    for (let k = i - window + 1; k <= i; k++) sum += s.points[k].v;
    return sum / window;
  });
}

export function rebase(s: Series, baseDate: string) {
  const base = s.points.find(p => p.d >= baseDate && p.v !== 0);
  return { base, series: base ? map(s, p => (p.v / base.v) * 100) : { freq: s.freq, points: [] as Point[] } };
}

/** Real a precios del mes base: nominal × IPC(base) / IPC(mes del dato). */
export function deflateMonthly(s: Series, cpi: Map<string, number>, baseMonth: string): Series {
  const reference = cpi.get(baseMonth);
  return map(s, p => {
    const price = cpi.get(p.d.slice(0, 7));
    return reference && price ? (p.v * reference) / price : null;
  });
}

/** Real a CER del día base: nominal × CER(base) / CER(fecha). */
export function deflateDaily(s: Series, cer: Point[], baseDate: string): Series {
  const reference = atOrBefore(cer, baseDate, 12)?.v;
  return map(s, p => {
    const price = atOrBefore(cer, p.d, 12)?.v;
    return reference && price ? (p.v * reference) / price : null;
  });
}

/** Pesos a dólares con el tipo de cambio del día o el hábil anterior (mensual: último del mes). */
export function toDollars(s: Series, fx: Point[]): Series {
  return map(s, p => {
    const rate = atOrBefore(fx, p.d, 12)?.v;
    return rate ? p.v / rate : null;
  });
}

/** Mayor tramo final sin huecos, como exige X-13 (solo mensual o trimestral). */
export function contiguousTail(s: Series): Series {
  const step = s.freq === 'Q' ? 3 : 1;
  let start = s.points.length - 1;
  while (start > 0 && monthEnd(parts(s.points[start].d).y, parts(s.points[start].d).m - step) === s.points[start - 1].d) start--;
  return { freq: s.freq, points: s.points.slice(Math.max(start, 0)) };
}

export function formatDate(d: string, freq: Freq) {
  const { y, m, day } = parts(d);
  const mm = String(m + 1).padStart(2, '0');
  if (freq === 'A') return String(y);
  if (freq === 'Q') return `${Math.floor(m / 3) + 1}º trim. ${y}`;
  if (freq === 'M') return `${mm}/${y}`;
  return `${String(day).padStart(2, '0')}/${mm}/${y}`;
}
