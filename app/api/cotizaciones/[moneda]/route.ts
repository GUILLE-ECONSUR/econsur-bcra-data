import { NextRequest } from 'next/server';
import { bcraGet, CAMBIARIAS } from '@/lib/bcra-server';
import { fail, handle, isDate, json } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ moneda: string }> }) {
  const { moneda } = await params;
  if (!/^[A-Z]{3}$/.test(moneda)) return fail(400, 'Moneda no válida.');
  const from = req.nextUrl.searchParams.get('desde') || '2000-01-01';
  const to = req.nextUrl.searchParams.get('hasta') || new Date().toISOString().slice(0, 10);
  if (!isDate(from) || !isDate(to)) return fail(400, 'Fecha no válida (AAAA-MM-DD).');
  try {
    const points: [string, number][] = [];
    const limit = 999;
    for (let offset = 0; offset < 30_000; offset += limit) {
      const data = await bcraGet(`${CAMBIARIAS}/Cotizaciones/${moneda}`, { fechadesde: from, fechahasta: to, limit, offset });
      const results = data.results ?? [];
      for (const r of results) {
        const value = Number(r.detalle?.[0]?.tipoCotizacion);
        if (Number.isFinite(value) && value > 0) points.push([String(r.fecha).slice(0, 10), value]);
      }
      if (results.length < limit || offset + results.length >= (data.metadata?.resultset?.count ?? 0)) break;
    }
    points.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return json({ points }, 1800);
  } catch (error) {
    return handle(error);
  }
}
