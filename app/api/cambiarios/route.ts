import { NextRequest } from 'next/server';
import { BcraError, bcraGet, INDICADORES } from '@/lib/bcra-server';
import { fail, handle, json } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 60;

const PATHS: Record<string, string> = { balance: 'balance', mercado: 'mercado', sectores: 'sectores' };
const MAX_MONTHS = 24;

type Row = { c: number; d: string; m: number; p: number | null; s?: number };

/** Aplana el árbol de conceptos de un período: una fila por nodo, con su concepto padre. */
function flatten(nodes: any[] | null | undefined, parent: number | null, out: Row[], sector?: number) {
  for (const n of nodes ?? []) {
    const row: Row = { c: Number(n.codigo), d: String(n['descripción'] ?? n.descripcion ?? '').trim(), m: Number(n.monto), p: parent };
    if (n.sector !== undefined) row.s = Number(n.sector);
    else if (sector !== undefined) row.s = sector;
    if (Number.isFinite(row.c) && Number.isFinite(row.m)) out.push(row);
    flatten(n.hijos, row.c, out, row.s);
  }
}

const months = (from: string, to: string) => {
  const list: string[] = [];
  let y = +from.slice(0, 4), m = +from.slice(4);
  while (y * 12 + m <= +to.slice(0, 4) * 12 + +to.slice(4)) { list.push(`${y}${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } }
  return list;
};

/** Datos de un tramo de meses (hasta 24). Los meses sin publicar se omiten. */
export async function GET(req: NextRequest) {
  const view = req.nextUrl.searchParams.get('vista') ?? '';
  const from = req.nextUrl.searchParams.get('desde') ?? '';
  const to = req.nextUrl.searchParams.get('hasta') ?? from;
  if (!PATHS[view]) return fail(400, 'Vista no válida.');
  if (!/^(19|20)\d{2}(0[1-9]|1[0-2])$/.test(from) || !/^(19|20)\d{2}(0[1-9]|1[0-2])$/.test(to) || to < from) return fail(400, 'Período no válido (AAAAMM).');
  const list = months(from, to);
  if (list.length > MAX_MONTHS) return fail(400, `Máximo ${MAX_MONTHS} meses por consulta.`);
  try {
    const data: Record<string, Row[]> = {};
    for (let i = 0; i < list.length; i += 4) {
      await Promise.all(list.slice(i, i + 4).map(async period => {
        try {
          const response = await bcraGet(`${INDICADORES}/${PATHS[view]}`, { periodo: period }, 1);
          const rows: Row[] = [];
          if (view === 'sectores') for (const block of Array.isArray(response) ? response : [response]) flatten(block?.Sectores ?? block?.sectores, null, rows);
          else flatten(response?.rubros, null, rows);
          if (rows.length) data[period] = rows;
        } catch (error) {
          // Un mes todavía no publicado devuelve 400/404: no es un error del tramo.
          if (!(error instanceof BcraError) || ![400, 404].includes(error.status)) throw error;
        }
      }));
    }
    // Los años cerrados no cambian; el año en curso se refresca cada hora.
    const closed = to < `${new Date().getFullYear() - 1}12`;
    return json({ data }, closed ? 86400 : 3600);
  } catch (error) {
    return handle(error);
  }
}
