import { NextRequest } from 'next/server';
import { bcraGet, MONETARIAS } from '@/lib/bcra-server';
import { fail, handle, json, badParams } from '@/lib/api';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (badParams(req, [])) return fail(400, 'Parámetros no válidos.');
  const deadline = Date.now() + 50000;
  const { id } = await params;
  if (!/^\d{1,6}$/.test(id)) return fail(400, 'Variable no válida.');
  try {
    const data = await bcraGet(`${MONETARIAS}/metodologia/${id}`, {}, 2, deadline);
    return json({ text: String(data.results?.[0]?.detalle ?? '') }, 86400);
  } catch (error) {
    return handle(error);
  }
}
