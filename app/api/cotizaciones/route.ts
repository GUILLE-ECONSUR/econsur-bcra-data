import { NextRequest } from 'next/server';
import { bcraGet, CAMBIARIAS } from '@/lib/bcra-server';
import { fail, handle, isDate, json } from '@/lib/api';

export const runtime = 'nodejs';

/** Todas las monedas a una fecha. Si ese día no hubo cotización, retrocede al anterior. */
export async function GET(req: NextRequest) {
  const requested = req.nextUrl.searchParams.get('fecha') ?? '';
  if (requested && !isDate(requested)) return fail(400, 'Fecha no válida (AAAA-MM-DD).');
  try {
    const day = new Date(`${requested || new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    for (let back = 0; back < 10; back++) {
      const fecha = new Date(day.getTime() - back * 86_400_000).toISOString().slice(0, 10);
      const data = await bcraGet(`${CAMBIARIAS}/Cotizaciones`, requested || back ? { fecha } : {});
      const detail = data.results?.detalle ?? [];
      if (detail.length) {
        return json({
          date: String(data.results.fecha ?? fecha).slice(0, 10),
          quotes: detail.map((d: any) => ({ code: String(d.codigoMoneda).trim(), name: String(d.descripcion).trim(), value: Number(d.tipoCotizacion) }))
        }, 1800);
      }
    }
    return fail(404, 'No hay cotizaciones publicadas cerca de esa fecha.');
  } catch (error) {
    return handle(error);
  }
}
