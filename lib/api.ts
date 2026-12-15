// Solo servidor: utilidades comunes de las rutas.
import { NextResponse } from 'next/server';
import { BcraError } from './bcra-server';

export const json = (data: unknown, seconds: number) =>
  NextResponse.json(data, { headers: { 'Cache-Control': `public, s-maxage=${seconds}, stale-while-revalidate=${seconds}` } });
export const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export function handle(error: unknown) {
  if (error instanceof BcraError) return fail(error.status, error.message);
  console.error(error);
  return fail(500, 'Error interno al consultar el BCRA.');
}
