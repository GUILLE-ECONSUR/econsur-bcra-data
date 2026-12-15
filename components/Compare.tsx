'use client';
import { useState } from 'react';
import { Info } from 'lucide-react';
import { align, buildSeries, newSpec } from '@/lib/analysis';
import { useAsync } from '@/lib/hooks';
import * as M from '@/lib/math';
import { kindOf } from '@/lib/variables';
import type { Variable } from '@/lib/types';
import Chart from './Chart';
import { COLORS, DEFAULT_RANGE, RangeFilter, rangeDates, VariablePicker } from './common';

export default function Compare({ variables, version }: { variables: Variable[]; version: number }) {
  const [ids, setIds] = useState<string[]>(['15', '5']);
  const [base, setBase] = useState('');
  const [real, setReal] = useState(false);
  const [range, setRange] = useState(DEFAULT_RANGE);
  const comparable = variables.filter(v => ['stock', 'price'].includes(kindOf(v)));
  const chosen = ids.map(id => comparable.find(v => v.id === id)).filter((v): v is Variable => !!v);

  const { data, error, loading } = useAsync(chosen.length > 1 ? `compare:${version}:${ids.join()}:${real}` : '', () =>
    Promise.all(chosen.map(v => buildSeries(v, newSpec(v.id, { adjust: real ? 'cer' : 'none' }), { frequency: '', method: '', base: '' }))));

  // Base común: el primer dato del rango (o la fecha elegida) para todas las series.
  const lastDate = data?.map(r => r.series.points.at(-1)!.d).sort()[0];
  const [from, to] = rangeDates(range, lastDate);
  const firstCommon = data?.map(r => r.series.points[0].d).sort().at(-1) ?? '';
  const start = [base, from, firstCommon].sort().at(-1)!;
  const rebased = data?.map(r => ({ ...r, series: M.rebase(r.series, start).series, unit: 'base 100' }));
  const view = rebased ? align(rebased, start, to) : undefined;

  return (
    <div className="compare-view">
      <div className="compare-instructions"><Info size={16} /><span>Elegí entre 2 y {COLORS.length} saldos, precios o índices. Todos se reescalan a 100 en la misma fecha: compara trayectorias, no niveles. Las tasas y los flujos se comparan en el Laboratorio.</span></div>
      <VariablePicker variables={comparable} selected={ids} max={COLORS.length} onPick={id => setIds(old => old.includes(id) ? old.filter(x => x !== id) : [...old, id])} />
      {chosen.length < 2 ? <div className="chart-empty">Seleccioná al menos dos variables.</div>
        : loading ? <div className="chart-empty">Consultando series seleccionadas…</div>
        : error ? <div className="notice error">{error}</div>
        : !view?.dates.length ? <div className="chart-empty">Las series elegidas no tienen fechas en común.</div>
        : (
          <div className="chart-card">
            <div className="chart-head">
              <div><strong>Índice comparado ({M.formatDate(view.dates[0], view.freq)} = 100)</strong><small>{real ? 'Montos en pesos a valores constantes (CER)' : 'Valores nominales'}</small></div>
              <label className="check"><input type="checkbox" checked={real} onChange={e => setReal(e.target.checked)} /> En términos reales (CER)</label>
            </div>
            <div className="filters">
              <RangeFilter range={range} onChange={setRange} />
              <label className="dim">Fecha base<input type="date" className="date-input" value={base} onChange={e => setBase(e.target.value)} /></label>
            </div>
            <Chart name="econsur-bcra-comparador" height={400} labels={view.labels} connect
              series={rebased!.map((r, i) => ({ key: r.spec.id, name: r.variable.descripcion, color: COLORS[i], axis: 'left' as const, unit: 'base 100', values: view.columns[i] }))} />
            <ul className="series-notes">{rebased!.map(r => <li key={r.spec.id}><b>{r.variable.descripcion}:</b> {r.label}{r.warnings.map(w => ` · ${w}`)}</li>)}</ul>
          </div>
        )}
    </div>
  );
}
