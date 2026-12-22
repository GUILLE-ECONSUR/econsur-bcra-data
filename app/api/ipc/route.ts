import { bcraGet, MONETARIAS } from '@/lib/bcra-server';
import { handle, json, badParams, fail } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

// IPC Nacional, nivel general, base diciembre 2016 = 100 (el mismo id que usa `adjustments.py`).
const SERIES = process.env.IPC_URL || 'https://apis.datos.gob.ar/series/api/series?ids=148.3_INIVELNAL_DICI_M_26&limit=1000&format=json';

/** Índice de precios mensual. Si datos.gob.ar no responde, se encadena la variación mensual del BCRA. */
export async function GET(req: Request) {
  if (badParams(req, [])) return fail(400, 'Parámetros no válidos.');
  const deadline = Date.now() + 35000;
  try {
    const response = await fetch(SERIES, { signal: AbortSignal.timeout(15_000), cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rows = (await response.json()).data as [string, number | null][];
    const points = rows.filter(r => r[1] !== null).map(r => [r[0].slice(0, 7), r[1]]);
    if (!points.length) throw new Error('Sin datos');
    return json({ points, source: 'INDEC, IPC nacional (API de series de tiempo, datos.gob.ar)' }, 3600);
  } catch (error) {
    console.error(error);
  }
  try {
    const data = await bcraGet(`${MONETARIAS}/monetarias/27`, { desde: '2016-12-01', limit: 3000 }, 2, deadline);
    const monthly = new Map<string, number>();
    for (const r of [...(data.results?.[0]?.detalle ?? [])].sort((a: any, b: any) => (a.fecha < b.fecha ? -1 : 1))) monthly.set(String(r.fecha).slice(0, 7), r.valor);
    let index = 100;
    const points = [...monthly].map(([month, change], i) => [month, (index = i ? index * (1 + change / 100) : 100)]);
    if (!points.length) throw new Error('Sin datos');
    return json({ points, source: 'BCRA, variación mensual del IPC encadenada (variable 27)' }, 600);
  } catch (error) {
    return handle(error);
  }
}
