import { bcraGet, INDICADORES } from '@/lib/bcra-server';
import { handle, json } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Maestros de conceptos y de sectores. */
export async function GET() {
  try {
    const [concepts, sectors] = await Promise.all([bcraGet(`${INDICADORES}/concepto`), bcraGet(`${INDICADORES}/sectores/maestro`)]);
    const groups = (concepts.conceptos ?? []).map((g: any) => ({
      tipo: String(g.tipo ?? '').trim(),
      items: (g.items ?? []).map((i: any) => ({ id: Number(i.id), descripcion: String(i.descripcion ?? '').trim() }))
    }));
    const list = (Array.isArray(sectors) ? sectors : sectors.results ?? []).map((s: any) => ({ codigo: Number(s.codigo), descripcion: String(s.descripcion ?? '').trim() }));
    return json({ groups, sectors: list }, 86400);
  } catch (error) {
    return handle(error);
  }
}
