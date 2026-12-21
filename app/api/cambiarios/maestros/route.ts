import { bcraGet, INDICADORES } from '@/lib/bcra-server';
import { json } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Maestros de conceptos y de sectores. Si el BCRA falla, se devuelven vacíos: la app sigue funcionando. */
export async function GET() {
  const [concepts, sectors] = await Promise.allSettled([bcraGet(`${INDICADORES}/concepto`, {}, 1), bcraGet(`${INDICADORES}/sectores/maestro`, {}, 1)]);
  const groups = concepts.status === 'fulfilled' ? (concepts.value.conceptos ?? []).map((g: any) => ({
    tipo: String(g.tipo ?? '').trim(),
    items: (g.items ?? []).map((i: any) => ({ id: Number(i.id), descripcion: String(i.descripcion ?? '').trim() }))
  })) : [];
  const raw = sectors.status === 'fulfilled' ? (Array.isArray(sectors.value) ? sectors.value : sectors.value.results ?? []) : [];
  const list = raw.map((s: any) => ({ codigo: Number(s.codigo), descripcion: String(s.descripcion ?? '').trim() }));
  const ok = concepts.status === 'fulfilled' && sectors.status === 'fulfilled';
  return json({ groups, sectors: list }, ok ? 86400 : 60);
}
