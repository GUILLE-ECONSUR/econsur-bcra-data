'use client';
import { X13_OPTIONS } from '@/lib/x13-config';
import { CLIENT_X13, type ClientX13 } from '@/lib/analysis';

const LABELS = { transform: 'Transformación', model: 'Modelo ARIMA', days: 'Efecto calendario (mensual)', seasonal: 'Filtro estacional', henderson: 'Tendencia Henderson' };

export default function X13Settings({ config = CLIENT_X13, onChange }: { config?: ClientX13; onChange: (c: ClientX13) => void }) {
  return (
    <details className="x13-settings">
      <summary>Configuración de X-13</summary>
      <div className="filters">
        {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map(field => (
          <label className="dim" key={field}>{LABELS[field]}
            <select value={config[field]} onChange={e => onChange({ ...config, [field]: field === 'henderson' ? Number(e.target.value) : e.target.value })}>
              {field === 'days' && <option value="auto">Automático (días hábiles en flujos)</option>}
              {Object.entries(X13_OPTIONS[field]).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </label>
        ))}
        <label className="check"><input type="checkbox" checked={config.easter} onChange={e => onChange({ ...config, easter: e.target.checked })} /> Efecto Pascua</label>
        <label className="check"><input type="checkbox" checked={config.outliers} onChange={e => onChange({ ...config, outliers: e.target.checked })} /> Detectar valores atípicos</label>
        <button className="clear-filters" onClick={() => onChange(CLIENT_X13)}>Restablecer</button>
      </div>
      <p className="updated">Metodología X-13ARIMA-SEATS con módulo X-11, la que usa INDEC. Es un cálculo propio: el BCRA no publica estas series desestacionalizadas.</p>
    </details>
  );
}
