import { bcraGet, CAMBIARIAS } from '@/lib/bcra-server';
import { handle, json } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await bcraGet(`${CAMBIARIAS}/Maestros/Divisas`);
    return json({ currencies: (data.results ?? []).map((r: any) => ({ code: String(r.codigo).trim(), name: String(r.denominacion).trim() })) }, 86400);
  } catch (error) {
    return handle(error);
  }
}
