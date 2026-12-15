'use client';
import { useAsync } from '@/lib/hooks';
import { loadDaily, loadVariable } from '@/lib/data';
import * as M from '@/lib/math';
import { isPesos, kindOf, shortUnit } from '@/lib/variables';
import type { Variable } from '@/lib/types';
import { fmt } from './common';

export type Card = { id: string; title: string };
export const cards: Card[] = [
  { id: '1', title: 'Reservas internacionales' },
  { id: '5', title: 'Dólar mayorista' },
  { id: '4', title: 'Dólar minorista' },
  { id: '15', title: 'Base monetaria' },
  { id: '109', title: 'M2' },
  { id: '21', title: 'Depósitos en efectivo' },
  { id: '26', title: 'Préstamos al sector privado' },
  { id: '7', title: 'BADLAR (bancos privados)' },
  { id: '44', title: 'TAMAR (bancos privados)' },
  { id: '27', title: 'Inflación mensual' },
  { id: '28', title: 'Inflación interanual' },
  { id: '31', title: 'UVA' }
];

const big = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
/** Millones expresados en billones cuando no entran en la tarjeta. */
function value(v: number, unit: string) {
  if (/^%/.test(unit)) return `${fmt(v)}%`;
  if (/millones de \$/.test(unit) && Math.abs(v) >= 1e6) return `$ ${big.format(v / 1e6)} bill.`;
  if (/millones de US\$/.test(unit)) return `US$ ${big.format(v)} M`;
  if (/millones de \$/.test(unit)) return `$ ${big.format(v)} M`;
  return `$ ${fmt(v)}`;
}

type Line = { label: string; value: number | undefined; unit: string };

async function load(variable: Variable) {
  const from = M.addMonths(new Date().toISOString().slice(0, 10), -16);
  const s = await loadVariable(variable, from);
  const last = s.points[s.points.length - 1];
  if (!last) throw new Error('Sin datos recientes');
  const rate = kindOf(variable) === 'rate';
  const at = (series: M.Series) => series.points.find(p => p.d === last.d)?.v;
  const suffix = rate ? ' p.p.' : '%';
  const lines: Line[] = [
    { label: rate ? 'vs. un mes antes' : 'Mensual', value: at(M.change(s, 'mom', rate)), unit: suffix },
    { label: 'Interanual', value: at(M.change(s, 'yoy', rate)), unit: suffix }
  ];
  if (!rate) lines.push({ label: 'Contra dic.', value: at(M.change(s, 'ytd')), unit: '%' });
  if (isPesos(variable) && /millones/i.test(variable.unidad)) {
    const cer = await loadDaily('30', from).catch(() => undefined);
    if (cer) lines.push({ label: 'i.a. real (CER)', value: at(M.change(M.deflateDaily(s, cer, last.d), 'yoy')), unit: '%' });
  }
  return { text: value(last.v, shortUnit(variable.unidad)), period: M.formatDate(last.d, s.freq), lines };
}

export default function MetricCard({ card, variable, version }: { card: Card; variable: Variable; version: number }) {
  const { data, error, loading } = useAsync(`card:${card.id}:${version}`, () => load(variable));
  return (
    <article className="metric-card" title={variable.descripcion}>
      <div className="metric-top"><span>{card.title}</span><small>{data?.period}</small></div>
      <div className="metric-value">{loading ? '…' : data?.text ?? '—'}</div>
      {error ? <div className="metric-error" title={error}>No se pudo consultar</div> : (
        <dl className="metric-changes">
          {data?.lines.map(l => (
            <div key={l.label}>
              <dt>{l.label}</dt>
              <dd>{l.value === undefined ? '—' : `${l.value > 0 ? '▲ +' : l.value < 0 ? '▼ ' : ''}${fmt(l.value)}${l.unit}`}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}
