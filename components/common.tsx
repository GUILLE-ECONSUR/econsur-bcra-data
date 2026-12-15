'use client';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { search } from '@/lib/data';
import { normalize } from '@/lib/variables';
import type { Variable } from '@/lib/types';
import * as M from '@/lib/math';

// Orden fijo, validado para daltonismo. El color sigue a la serie, no a su posición.
export const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];

export const number = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
export const fmt = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : number.format(v));
export const signed = (v: number | null | undefined, suffix = '%') => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : ''}${fmt(v)}${suffix}`);

export const RANGES = [['6', '6 meses'], ['12', '1 año'], ['36', '3 años'], ['120', '10 años'], ['', 'Todo']] as const;
export type Range = { months: string; from: string; to: string };
export const DEFAULT_RANGE: Range = { months: '36', from: '', to: '' };

/** Fechas efectivas del rango, contando hacia atrás desde el último dato. */
export function rangeDates(range: Range, last: string | undefined): [string, string] {
  if (range.from || range.to) return [range.from, range.to];
  return [range.months && last ? M.addMonths(last, -Number(range.months)) : '', ''];
}

export function RangeFilter({ range, onChange }: { range: Range; onChange: (r: Range) => void }) {
  return (
    <>
      <div className="range-buttons" role="group" aria-label="Período mostrado">
        {RANGES.map(([months, text]) => (
          <button key={text} className={!range.from && !range.to && range.months === months ? 'tab active' : 'tab'} onClick={() => onChange({ months, from: '', to: '' })}>{text}</button>
        ))}
      </div>
      <label className="dim">Desde<input type="date" className="date-input" value={range.from} onChange={e => onChange({ ...range, from: e.target.value })} /></label>
      <label className="dim">Hasta<input type="date" className="date-input" value={range.to} onChange={e => onChange({ ...range, to: e.target.value })} /></label>
    </>
  );
}

const PAGE = 60;

/** Buscador de variables del catálogo: texto, categoría y periodicidad. */
export function VariablePicker({ variables, selected, onPick, max, placeholder = 'Buscar: reservas, BADLAR, préstamos hipotecarios…' }: {
  variables: Variable[]; selected: string[]; onPick: (id: string) => void; max: number; placeholder?: string;
}) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState('');
  const categories = Array.from(new Set(variables.map(v => v.categoria)));
  const found = search(category ? variables.filter(v => v.categoria === category) : variables, text)
    .sort((a, b) => (/principales/.test(normalize(a.categoria)) ? 0 : 1) - (/principales/.test(normalize(b.categoria)) ? 0 : 1));
  return (
    <div className="picker">
      <div className="filters">
        <label className="searchbox"><Search size={15} /><input value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} /></label>
        <select aria-label="Categoría" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">Todas las categorías</option>{categories.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="picker-list">
        {found.slice(0, PAGE).map(v => {
          const checked = selected.includes(v.id);
          return (
            <label key={v.id} className="compare-option">
              <input type="checkbox" checked={checked} disabled={!checked && selected.length >= max} onChange={() => onPick(v.id)} />
              <span>{v.descripcion}</span><small>{v.periodicidad === 'D' ? 'Diaria' : v.periodicidad === 'M' ? 'Mensual' : 'Trimestral'} · {v.unidad}</small>
            </label>
          );
        })}
      </div>
      <p className="updated">{found.length > PAGE ? `${fmt(found.length)} coincidencias: se muestran ${PAGE}. Escribí para acotar.` : `${fmt(found.length)} coincidencias.`} Seleccionadas: {selected.length} de {max}.</p>
    </div>
  );
}
