import { NextRequest } from 'next/server';
import { bcraGet, MONETARIAS } from '@/lib/bcra-server';
import { fail, handle, json } from '@/lib/api';

export const runtime = 'nodejs';

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,6}$/.test(id)) return fail(400, 'Variable no válida.');
  try {
    const data = await bcraGet(`${MONETARIAS}/metodologia/${id}`);
    return json({ text: String(data.results?.[0]?.detalle ?? '') }, 86400);
  } catch (error) {
    return handle(error);
  }
}
