import { NextRequest } from 'next/server';
import { bcraGet, CAMBIARIAS } from '@/lib/bcra-server';
import { fail, handle, isDate, json, badParams } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Todas las monedas a una fecha. Si ese día no hubo cotización, retrocede al anterior. */
export async function GET(req: NextRequest) {
  if (badParams(req, ['fecha'])) return fail(400, 'Parámetros no válidos.');
  const deadline = Date.now() + 50000;
  const requested = req.nextUrl.searchParams.get('fecha') ?? '';
  if (requested && !isDate(requested)) return fail(400, 'Fecha no válida (AAAA-MM-DD).');
  try {
    const day = new Date(`${requested || new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    for (let back = 0; back < 10; back++) {
      const fecha = new Date(day.getTime() - back * 86_400_000).toISOString().slice(0, 10);
      const data = await bcraGet(`${CAMBIARIAS}/Cotizaciones`, requested || back ? { fecha } : {}, 2, deadline);
      const detail = data.results?.detalle ?? [];
      if (detail.length) {
        return json({
          date: String(data.results.fecha ?? fecha).slice(0, 10),
          quotes: detail.map((d: any) => ({ code: String(d.codigoMoneda).trim(), name: String(d.descripcion).trim(), value: Number(d.tipoCotizacion) }))
        }, 600);
      }
    }
    return fail(404, 'No hay cotizaciones publicadas cerca de esa fecha.');
  } catch (error) {
    return handle(error);
  }
}
