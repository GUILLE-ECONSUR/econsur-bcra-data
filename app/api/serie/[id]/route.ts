import { NextRequest } from 'next/server';
import { bcraGet, MONETARIAS } from '@/lib/bcra-server';
import { fail, handle, isDate, json, badParams } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Evolución de una variable monetaria; pagina de a 3.000 registros. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (badParams(req, ['desde', 'hasta'])) return fail(400, 'Parámetros no válidos.');
  const deadline = Date.now() + 50000;
  const { id } = await params;
  if (!/^\d{1,6}$/.test(id)) return fail(400, 'Variable no válida.');
  const query: Record<string, string> = {};
  for (const key of ['desde', 'hasta']) {
    const value = req.nextUrl.searchParams.get(key);
    if (value && !isDate(value)) return fail(400, 'Fecha no válida (AAAA-MM-DD).');
    if (value) query[key] = value;
  }
  try {
    const points: [string, number][] = [];
    const limit = 3000;
    for (let offset = 0; offset < 60_000; offset += limit) {
      const data = await bcraGet(`${MONETARIAS}/monetarias/${id}`, { ...query, offset, limit }, 2, deadline);
      const detail = data.results?.[0]?.detalle ?? [];
      for (const r of detail) if (typeof r.valor === 'number') points.push([String(r.fecha).slice(0, 10), r.valor]);
      if (detail.length < limit) break;
    }
    points.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return json({ points }, 600);
  } catch (error) {
    return handle(error);
  }
}
