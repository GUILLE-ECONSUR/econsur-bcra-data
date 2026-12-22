import { bcraGet, CAMBIARIAS } from '@/lib/bcra-server';
import { handle, json, badParams, fail } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (badParams(req, [])) return fail(400, 'Parámetros no válidos.');
  const deadline = Date.now() + 50000;
  try {
    const data = await bcraGet(`${CAMBIARIAS}/Maestros/Divisas`, {}, 2, deadline);
    return json({ currencies: (data.results ?? []).map((r: any) => ({ code: String(r.codigo).trim(), name: String(r.denominacion).trim() })) }, 86400);
  } catch (error) {
    return handle(error);
  }
}
