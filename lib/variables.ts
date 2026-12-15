// Clasificación de las variables del BCRA: de ella dependen las transformaciones válidas.
import type { Method } from './math';
import type { Variable } from './types';

export const FX_CATEGORY = 'Cotizaciones cambiarias';
export type Kind = 'stock' | 'flow' | 'rate' | 'price';

export const normalize = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function kindOf(v: Variable): Kind {
  if (/porcentaje/i.test(v.unidad)) return 'rate';
  if (/tipo de cambio|indice|unidad de cuenta|cotizacion/.test(normalize(v.tipoSerie))) return 'price';
  if (/flujo|variacion|monto/.test(normalize(v.tipoSerie))) return 'flow';
  return 'stock';
}
export const KIND_TEXT: Record<Kind, string> = { stock: 'Saldo', flow: 'Flujo', rate: 'Tasa o variación', price: 'Precio o índice' };

/** Montos en pesos: se pueden expresar en términos reales o en dólares. */
export const isPesos = (v: Variable) => /\b(ARS)\b/.test(v.unidad) && !/por d[oó]lar/i.test(v.unidad) && kindOf(v) !== 'rate';
export const canDeflate = (v: Variable) => isPesos(v) || (kindOf(v) === 'price' && /peso|ARS/i.test(v.unidad));

/** Criterio por defecto al pasar a una frecuencia menor. */
export function defaultMethod(v: Variable): Method {
  const kind = kindOf(v);
  if (kind === 'flow') return 'sum';
  if (kind === 'stock') return 'last';
  // Las series que ya son variaciones se toman a fin de período; las tasas y precios, promediadas.
  return /variacion/.test(normalize(v.tipoSerie)) ? 'last' : 'mean';
}

export function shortUnit(unit: string) {
  return unit.replace(/^En /i, '').replace(/porcentaje nominal anual/i, '% n.a.').replace(/porcentaje efectivo anual/i, '% e.a.')
    .replace(/^porcentaje$/i, '%').replace(/Pesos argentinos por d[oó]lar estadounidense/i, '$ por US$').replace(/\bARS\b/g, '$').replace(/USD/g, 'US$');
}

export const currencyLabel = (m: string) => ({ ML: 'Moneda local', ME: 'Moneda extranjera', MEyML: 'Local y extranjera' }[m] ?? m);
