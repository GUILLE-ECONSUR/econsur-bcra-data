// Solo servidor: cliente de las APIs públicas del BCRA (sin token), con la misma lógica
// de paginación y manejo de errores que `bcra_client.py`.
import https from 'node:https';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { certificateChain } from './tls-chain';

const BASE = process.env.BCRA_BASE_URL || 'https://api.bcra.gob.ar';
export const MONETARIAS = `${BASE}/estadisticas/v4.0`;
export const CAMBIARIAS = `${BASE}/estadisticascambiarias/v1.0`;
export const INDICADORES = `${BASE}/indicadorescambiarios/v1`;

export class BcraError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

const CHAIN_ERRORS = ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'UNABLE_TO_GET_ISSUER_CERT'];
let extraCa: string[] | undefined;

function download(url: URL, deadline: number, ca?: string[]): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'http:' ? http : https;
    const request = lib.get(url, { signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())), headers: { Accept: 'application/json', 'Accept-Language': 'es-AR' }, ...(ca ? { ca } : {}) }, response => {
      const chunks: Buffer[] = [];
      response.on('data', c => chunks.push(c));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
      response.on('error', reject);
    });
    request.setTimeout(20_000, () => request.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
    request.on('error', reject);
  });
}

/**
 * La API del BCRA puede entregar la cadena de certificados incompleta. La verificación
 * nunca se desactiva: se agrega el certificado intermedio, previa comprobación.
 */
async function secureGet(url: URL, deadline: number) {
  const bundle = process.env.BCRA_CA_BUNDLE;
  if (bundle) extraCa ??= [readFileSync(bundle, 'utf8')];
  try {
    return await download(url, deadline, extraCa);
  } catch (error) {
    if (!CHAIN_ERRORS.includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
    extraCa = await certificateChain(url.hostname, Number(url.port || 443));
    return download(url, deadline, extraCa);
  }
}

export async function bcraGet(url: string, params: Record<string, string | number> = {}, retries = 2, deadline = Date.now() + 45_000): Promise<any> {
  const target = new URL(url);
  for (const [k, v] of Object.entries(params)) target.searchParams.set(k, String(v));
  let last = '';
  for (let attempt = 0; attempt <= retries && Date.now() < deadline; attempt++) {
    try {
      const { status, body } = await secureGet(target, deadline);
      let json: any = null;
      try { json = JSON.parse(body); } catch {}
      if (status === 200 && json) return json;
      const detail = json?.errorMessages?.join('; ') || json?.Mensaje || json?.mensaje || body.slice(0, 200);
      if (status === 400 || status === 404) throw new BcraError(`La API del BCRA respondió ${status}. ${detail}`, status);
      last = `Error ${status} de la API del BCRA. ${detail}`;
    } catch (error) {
      if (error instanceof BcraError) throw error;
      const code = (error as NodeJS.ErrnoException).code ?? '';
      last = /CERT|SIGNATURE/.test(code)
        ? `Falló la verificación del certificado de la API del BCRA (${code}).`
        : `No se pudo conectar con la API del BCRA (${code || (error as Error).message}).`;
    }
    if (attempt < retries && Date.now() + 1000 * (attempt + 1) < deadline) await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
  }
  throw new BcraError(last || 'Se agotó el tiempo de espera de la API del BCRA.', last ? 502 : 504);
}
