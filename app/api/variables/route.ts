import snapshot from '@/data/bcra_variables_catalog.json';
import { bcraGet, MONETARIAS } from '@/lib/bcra-server';
import { json, badParams, fail } from '@/lib/api';
import type { Variable } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const normalize = (x: any): Variable => ({
  id: String(x.idVariable),
  descripcion: String(x.descripcion ?? '').replace(/\s+/g, ' ').trim(),
  categoria: x.categoria ?? 'Otras variables',
  tipoSerie: x.tipoSerie ?? '',
  periodicidad: x.periodicidad ?? 'D',
  unidad: x.unidadExpresion ?? '',
  moneda: x.moneda ?? '',
  desde: x.primerFechaInformada ?? '',
  hasta: x.ultFechaInformada ?? '',
  ultimo: typeof x.ultValorInformado === 'number' ? x.ultValorInformado : null
});

/** Listado en vivo; si el BCRA no responde, el catálogo incluido en el proyecto. */
export async function GET(req: Request) {
  if (badParams(req, [])) return fail(400, 'Parámetros no válidos.');
  const deadline = Date.now() + 50000;
  try {
    const all: any[] = [];
    for (let offset = 0; offset < 10_000; offset += 1000) {
      const data = await bcraGet(`${MONETARIAS}/monetarias`, { offset, limit: 1000 }, 1, deadline);
      const results = data.results ?? [];
      all.push(...results);
      if (!results.length || all.length >= (data.metadata?.resultset?.count ?? all.length)) break;
    }
    if (!all.length) throw new Error('Listado vacío');
    return json({ live: true, variables: all.map(normalize) }, 600);
  } catch (error) {
    console.error(error);
    return json({ live: false, snapshot: snapshot._meta.snapshot_fecha, reason: (error as Error).message, variables: snapshot.variables.map(normalize) }, 60);
  }
}
