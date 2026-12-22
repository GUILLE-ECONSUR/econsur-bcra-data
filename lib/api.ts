// Solo servidor: utilidades comunes de las rutas.
import { NextResponse } from 'next/server';
import { BcraError } from './bcra-server';

export const json = (data: unknown, seconds: number) =>
  NextResponse.json(data, { headers: { 'Cache-Control': `public, s-maxage=${seconds}, stale-while-revalidate=${Math.min(seconds, 300)}` } });
export const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export function handle(error: unknown) {
  if (error instanceof BcraError) return fail(error.status, error.message);
  console.error(error);
  return fail(500, 'Error interno al consultar el BCRA.');
}

/** Rechaza parámetros desconocidos o repetidos, que servirían para saltear la caché. */
export function badParams(req: Request, allowed: string[] = []) {
  const keys = [...new URL(req.url).searchParams.keys()];
  return keys.some(k => !allowed.includes(k)) || new Set(keys).size !== keys.length;
}

// Freno básico por IP. Vale por instancia: el límite firme se configura en el firewall de Vercel.
const hits = new Map<string, { n: number; until: number }>();
export function limited(req: Request, bucket: string, max: number) {
  const key = `${bucket}:${req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local'}`;
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  let h = hits.get(key);
  if (!h || h.until < now) hits.set(key, (h = { n: 0, until: now + 60_000 }));
  return ++h.n > max;
}
