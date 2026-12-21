// Indicadores cambiarios del BCRA: balance cambiario, operaciones del mercado y datos por sector.
// La API entrega un árbol de conceptos por mes; acá se arma una serie mensual por concepto.
import { cached } from './data';
import { makeSeries, monthEnd, type Series } from './math';

export type View = 'balance' | 'mercado' | 'sectores';
export const VIEWS: Record<View, { title: string; text: string }> = {
  balance: { title: 'Balance cambiario', text: 'Cobros y pagos del mercado de cambios por concepto: bienes, servicios, ingresos, cuentas financiera y de capital.' },
  mercado: { title: 'Operaciones del mercado', text: 'Compras y ventas de divisas cursadas por el mercado de cambios, por concepto.' },
  sectores: { title: 'Por sector', text: 'Operaciones del mercado de cambios abiertas por sector de actividad o de la economía.' }
};
/** El BCRA no declara la unidad en el esquema de la API; sus estadísticas cambiarias se publican en millones de US$. */
export const UNIT = 'millones de US$';

export type Row = { c: number; d: string; m: number; p: number | null; s?: number };
export type Data = Record<string, Row[]>;
export type Maestros = { groups: { tipo: string; items: { id: number; descripcion: string }[] }[]; sectors: { codigo: number; descripcion: string }[] };

export const loadMaestros = () => cached<Maestros>('/api/cambiarios/maestros');

const FIRST_YEAR = 2003;

/** Todo el historial, en tramos de un año que se piden en paralelo y se guardan en caché. */
export async function loadHistory(view: View): Promise<{ data: Data; failed: string[]; omitted: { p: string; why: string }[] }> {
  const now = new Date();
  const years = Array.from({ length: now.getFullYear() - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
  const data: Data = {};
  const failed: string[] = [];
  const omitted: { p: string; why: string }[] = [];
  for (let i = 0; i < years.length; i += 3) {
    const chunks = await Promise.all(years.slice(i, i + 3).map(y =>
      cached<{ data: Data; failed?: string[]; omitted?: { p: string; why: string }[] }>(`/api/cambiarios?vista=${view}&desde=${y}01&hasta=${y}12`)));
    for (const chunk of chunks) { Object.assign(data, chunk.data); failed.push(...(chunk.failed ?? [])); omitted.push(...(chunk.omitted ?? [])); }
  }
  return { data, failed, omitted };
}

export type Node = { key: string; c: number; s?: number; label: string; depth: number; parent: string | null; leaf: boolean };
const keyOf = (r: Row) => (r.s === undefined ? String(r.c) : `${r.s}:${r.c}`);

/** Nodos del árbol (con su sangría) según la estructura del último mes publicado. */
export function nodes(data: Data, sectorNames: Map<number, string>, sector?: number): Node[] {
  const periods = Object.keys(data).sort();
  const seen = new Map<string, Row>();
  // La estructura se arma con todos los meses, para no perder conceptos discontinuados.
  for (const p of periods) for (const r of data[p]) if (sector === undefined || r.s === sector) if (!seen.has(keyOf(r))) seen.set(keyOf(r), r);
  const byParent = new Map<string | null, Row[]>();
  for (const r of seen.values()) {
    const parent = r.p === null ? null : r.s === undefined ? String(r.p) : `${r.s}:${r.p}`;
    byParent.set(parent, [...(byParent.get(parent) ?? []), r]);
  }
  const out: Node[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const r of byParent.get(parent) ?? []) {
      const key = keyOf(r);
      const prefix = r.s !== undefined && depth === 0 ? `${sectorNames.get(r.s) ?? `Sector ${r.s}`} · ` : '';
      out.push({ key, c: r.c, s: r.s, label: `${prefix}${r.d}`, depth, parent, leaf: !byParent.has(key) });
      walk(key, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Serie mensual de un nodo (el valor del mes figura al último día del mes). */
export function seriesOf(data: Data, key: string): Series {
  const rows: [string, number][] = [];
  for (const p of Object.keys(data).sort()) {
    const r = data[p].find(x => keyOf(x) === key);
    if (r) rows.push([monthEnd(+p.slice(0, 4), +p.slice(4) - 1), r.m]);
  }
  return makeSeries('M', rows);
}

export const valueOf = (data: Data, period: string, key: string) => data[period]?.find(r => keyOf(r) === key)?.m;
