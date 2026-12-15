// Consultas desde el navegador, con caché en memoria para no repetir pedidos.
import { makeSeries, type Series } from './math';
import { FX_CATEGORY, normalize } from './variables';
import type { Point, Variable } from './types';

const cache = new Map<string, Promise<any>>();
export const clearCache = () => cache.clear();

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || `Error HTTP ${response.status}`);
  return data;
}

/** Los pedidos se comparten entre componentes, así que no se cancelan individualmente. */
export function cached<T = any>(url: string, init?: RequestInit): Promise<T> {
  const key = url + (init?.body ?? '');
  let promise = cache.get(key);
  if (!promise) {
    promise = request(url, init);
    cache.set(key, promise);
    promise.catch(() => cache.delete(key));
  }
  return promise;
}

export type Catalog = { variables: Variable[]; live: boolean; snapshot?: string; fx: boolean };

export async function loadCatalog(): Promise<Catalog> {
  const [monetary, currencies] = await Promise.all([
    cached<{ variables: Variable[]; live: boolean; snapshot?: string }>('/api/variables'),
    cached<{ currencies: { code: string; name: string }[] }>('/api/divisas').catch(() => undefined)
  ]);
  const fx: Variable[] = (currencies?.currencies ?? [])
    .filter(c => /^[A-Z]{3}$/.test(c.code) && !['ARS', 'ARP'].includes(c.code))
    .map(c => ({
      id: c.code, descripcion: `Cotización ${c.code} · ${c.name}`, categoria: FX_CATEGORY, tipoSerie: 'Cotización',
      periodicidad: 'D', unidad: `ARS por ${c.code}`, moneda: 'ML', desde: '', hasta: '', ultimo: null
    }));
  return { ...monetary, variables: [...monetary.variables, ...fx], fx: !!currencies };
}

export const isCurrency = (id: string) => /^[A-Z]{3}$/.test(id);

export async function loadRows(id: string, from = ''): Promise<[string, number][]> {
  const path = isCurrency(id) ? `/api/cotizaciones/${id}` : `/api/serie/${id}`;
  return (await cached<{ points: [string, number][] }>(from ? `${path}?desde=${from}` : path)).points;
}

export async function loadVariable(v: Variable, from = ''): Promise<Series> {
  return makeSeries(v.periodicidad, await loadRows(v.id, from));
}

export const loadDaily = async (id: string, from = ''): Promise<Point[]> => (await loadRows(id, from)).map(([d, v]) => ({ d, v }));

export async function loadCpi() {
  const data = await cached<{ points: [string, number][]; source: string }>('/api/ipc');
  return { index: new Map(data.points), last: data.points[data.points.length - 1][0], source: data.source };
}

export function search(variables: Variable[], text: string) {
  const words = normalize(text).split(/\s+/).filter(Boolean);
  if (!words.length) return variables;
  return variables.filter(v => {
    const haystack = normalize(`${v.id} ${v.descripcion} ${v.categoria} ${v.tipoSerie} ${v.unidad}`);
    return words.every(w => haystack.includes(w));
  });
}
