import { bcraGet, INDICADORES } from '@/lib/bcra-server';
import { json, badParams, fail } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

/** Maestros de conceptos y de sectores. Si el BCRA falla, se devuelven vacíos: la app sigue funcionando. */
export async function GET(req: Request) {
  if (badParams(req, [])) return fail(400, 'Parámetros no válidos.');
  const deadline = Date.now() + 50000;
  const [concepts, sectors] = await Promise.allSettled([bcraGet(`${INDICADORES}/concepto`, {}, 1, deadline), bcraGet(`${INDICADORES}/sectores/maestro`, {}, 1, deadline)]);
  const groups = concepts.status === 'fulfilled' ? (concepts.value.conceptos ?? []).map((g: any) => ({
    tipo: String(g.tipo ?? '').trim(),
    items: (g.items ?? []).map((i: any) => ({ id: Number(i.id), descripcion: String(i.descripcion ?? '').trim() }))
  })) : [];
  // La lista puede venir suelta o dentro de una propiedad (results, sectores, etc.).
  const value: any = sectors.status === 'fulfilled' ? sectors.value : [];
  const raw: any[] = Array.isArray(value) ? value : (Object.values(value ?? {}).find(Array.isArray) as any[] | undefined) ?? [];
  const list = raw
    .map((s: any) => ({ codigo: Number(s.codigo ?? s.sector ?? s.id), descripcion: String(s.descripcion ?? s['descripción'] ?? s.nombre ?? s.denominacion ?? '').trim() }))
    .filter(s => Number.isFinite(s.codigo) && s.descripcion);
  const ok = concepts.status === 'fulfilled' && list.length > 0;
  return json({ groups, sectors: list }, ok ? 86400 : 60);
}
