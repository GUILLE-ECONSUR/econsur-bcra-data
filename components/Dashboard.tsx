'use client';
import { useEffect, useState } from 'react';
import { BarChart3, Database, ExternalLink, FlaskConical, GitCompareArrows, Info, PanelLeftClose, PanelLeftOpen, RefreshCw, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { clearCache, loadCatalog, search } from '@/lib/data';
import { useAsync, useDebounced } from '@/lib/hooks';
import { FX_CATEGORY, normalize } from '@/lib/variables';
import MetricCard, { cards } from './MetricCard';
import Explorer from './Explorer';
import Breakdown, { BAR_VIEWS, type BarView } from './Breakdown';
import Compare from './Compare';
import Lab from './Lab';
import Cambiarios from './Cambiarios';
import ThemeSwitch from './ThemeSwitch';
import { fmt } from './common';

type View = 'series' | 'compare' | 'dictionary' | 'lab';

const HEADINGS: Record<View, [string, string]> = {
  lab: ['Laboratorio de análisis', 'Ajustá por precios o tipo de cambio, desestacionalizá, calculá variaciones y compará series en dos ejes.'],
  series: ['Explorador de datos', 'Buscá una variable, analizala y descargá sus observaciones.'],
  compare: ['Comparador de series', 'Comparación temporal con base 100 en una fecha común.'],
  dictionary: ['Catálogo de variables', 'Todas las variables publicadas por las APIs del BCRA.']
};
const BARS = 'Comparaciones en barras';
const FX_FLOWS = 'Mercado de cambios (sector externo)';
const PAGE = 80;
const MAIN = 'Principales Variables';

export default function Dashboard() {
  const [view, setView] = useState<View>('series');
  const [category, setCategory] = useState(MAIN);
  const [selected, setSelected] = useState('1');
  const [text, setText] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [version, setVersion] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const toggleCards = () => {
    try { localStorage.setItem('series-bcra:tarjetas', collapsed ? 'visibles' : 'ocultas'); } catch {}
    setCollapsed(!collapsed);
  };

  const refresh = () => { clearCache(); setVersion(v => v + 1); };
  useEffect(() => {
    try {
      setHidden(localStorage.getItem('series-bcra:menu') === 'oculto');
      setCollapsed(localStorage.getItem('series-bcra:tarjetas') === 'ocultas');
    } catch {}
    // Con la pestaña abierta, vuelve a consultar el BCRA cada hora.
    const timer = setInterval(refresh, 60 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleMenu = () => setHidden(h => {
    try { localStorage.setItem('series-bcra:menu', h ? 'visible' : 'oculto'); } catch {}
    return !h;
  });

  const catalog = useAsync('catalog', loadCatalog, version);
  // Mientras se actualiza se sigue mostrando el catálogo anterior.
  const [last, setLast] = useState<Awaited<ReturnType<typeof loadCatalog>>>();
  useEffect(() => { if (catalog.data) setLast(catalog.data); }, [catalog.data]);
  const data = catalog.data ?? last;
  const variables = data?.variables ?? [];
  const categories = Array.from(new Set([MAIN, ...variables.map(v => v.categoria)]));
  const debounced = useDebounced(text, 250);
  const inCategory = category === 'Todas' ? variables : variables.filter(v => v.categoria === category);
  const list = search(debounced ? variables : inCategory, debounced);
  const barView = BAR_VIEWS.find(v => v.id === selected);
  const variable = variables.find(v => v.id === selected);
  const open = (id: string, group: string) => { setSelected(id); setCategory(group); setText(''); setView('series'); };

  const nav = (id: View, icon: React.ReactNode, label: string) => (
    <button className={view === id ? 'nav-item active' : 'nav-item'} onClick={() => setView(id)} aria-label={label}>{icon} {label}</button>
  );

  return (
    <main className={hidden ? 'shell menu-hidden' : 'shell'}>
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark">S<span>BC</span></div><div><strong>Series BCRA</strong><small>Observatorio monetario</small></div></div>
        <div className="side-label">PLATAFORMA</div>
        {nav('series', <BarChart3 size={17} />, 'Panel de indicadores')}
        {nav('dictionary', <Database size={17} />, 'Catálogo estadístico')}
        {nav('compare', <GitCompareArrows size={17} />, 'Comparador')}
        {nav('lab', <FlaskConical size={17} />, 'Laboratorio')}
        <button className="nav-item" onClick={toggleMenu} aria-label="Ocultar menú"><PanelLeftClose size={17} /> Ocultar menú</button>
        <div className="side-foot"><span className="live-dot" /> Fuente oficial <small>BCRA · APIs públicas</small></div>
      </aside>

      <section className="main">
        <header className="topbar">
          {hidden && <button className="refresh menu-open" onClick={toggleMenu}><PanelLeftOpen size={14} /> Menú</button>}
          <div className="topbar-title"><div className="eyebrow">ECONSUR · ARGENTINA · DATOS ABIERTOS</div><h1>Observatorio monetario</h1><p>Estadísticas monetarias, financieras y cambiarias del Banco Central.</p></div>
          <ThemeSwitch />
          <a className="source-link" href="https://www.bcra.gob.ar/apis-banco-central/" target="_blank" rel="noreferrer">APIs del BCRA <ExternalLink size={14} /></a>
        </header>

        {catalog.error && <div className="notice error"><strong>No se pudo cargar el catálogo.</strong><span>{catalog.error}</span></div>}
        {data && !data.live && <div className="notice">La API del BCRA no respondió al pedir el listado: se usa el catálogo incluido en el proyecto (foto del {data.snapshot}). Los datos de cada serie pueden no estar disponibles hasta que la API vuelva.</div>}

        {view === 'series' && (
          <>
            <div className="section-head">
              <div><h2>Últimos datos publicados</h2><p>Último dato disponible · variaciones calculadas por el tablero sobre las series del BCRA.</p></div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="refresh" onClick={toggleCards} aria-expanded={!collapsed}>{collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />} {collapsed ? 'Mostrar tarjetas' : 'Ocultar tarjetas'}</button>
                <button className="refresh" onClick={refresh}><RefreshCw size={14} /> Actualizar</button>
              </div>
            </div>
            {!collapsed && <div className="metrics-grid">{cards.map(card => {
              const v = variables.find(x => x.id === card.id);
              return v ? <MetricCard key={card.id} card={card} variable={v} version={version} /> : null;
            })}</div>}
          </>
        )}

        <section className="explorer">
          <div className="section-head explorer-heading">
            <div><h2>{HEADINGS[view][0]}</h2><p>{HEADINGS[view][1]}</p></div>
            <span className="count-pill">{data ? `${fmt(variables.length)} series del BCRA` : 'Cargando…'}</span>
          </div>

          {!data ? <div className="chart-empty">Cargando el catálogo del BCRA…</div> : (
            <>
              {view === 'dictionary' && <Dictionary variables={variables} onOpen={open} />}
              {view === 'compare' && <Compare variables={variables} version={version} />}
              {view === 'lab' && <Lab variables={variables} version={version} />}
              {view === 'series' && (
                <>
                  <div className="tabs">
                    {[...categories, BARS, FX_FLOWS, 'Todas'].map(c => (
                      <button key={c} className={category === c ? 'tab active' : 'tab'} onClick={() => {
                        setCategory(c); setText(''); setShown(PAGE);
                        if (c === FX_FLOWS) return;
                        const first = c === BARS ? BAR_VIEWS[0].id : variables.find(v => v.categoria === c)?.id;
                        if (first) setSelected(first);
                      }}>{c}</button>
                    ))}
                  </div>
                  {category === FX_FLOWS ? <Cambiarios version={version} /> : (
                  <div className="workspace">
                    <div className="dataset-list">
                      <div className="list-title">{category === BARS && !debounced ? 'VISTAS' : 'VARIABLES'}</div>
                      <label className="searchbox list-search"><Search size={14} /><input value={text} onChange={e => { setText(e.target.value); setShown(PAGE); }} placeholder="Buscar en todo el catálogo…" /></label>
                      {category === BARS && !debounced
                        ? BAR_VIEWS.map(v => (
                          <button key={v.id} className={selected === v.id ? 'dataset-item selected' : 'dataset-item'} onClick={() => setSelected(v.id)}>
                            <span className="dataset-name">{v.title}</span><span className="dataset-cat">Barras horizontales</span>
                          </button>
                        ))
                        : list.slice(0, shown).map(v => (
                          <button key={v.id} className={selected === v.id ? 'dataset-item selected' : 'dataset-item'} onClick={() => setSelected(v.id)}>
                            <span className="dataset-name">{v.descripcion}</span><span className="dataset-cat">{v.categoria}</span>
                          </button>
                        ))}
                      {(category !== BARS || debounced) && list.length > shown && <button className="clear-filters" onClick={() => setShown(s => s + PAGE)}>Ver más ({fmt(list.length - shown)})</button>}
                      {debounced && !list.length && <p className="updated">Sin coincidencias.</p>}
                    </div>
                    {/* `key` reinicia filtros al cambiar de variable. */}
                    {barView ? <Breakdown view={barView.id as BarView} variables={variables} version={version} />
                      : variable ? <Explorer key={variable.id} variable={variable} version={version} />
                      : <div className="chart-empty">Elegí una variable de la lista.</div>}
                  </div>
                  )}
                </>
              )}
            </>
          )}
        </section>

        <section className="methodology">
          <h3><Info size={15} /> Criterios de lectura</h3>
          <p>Los valores se presentan en la unidad publicada por el BCRA. Las variaciones, índices, ajustes y desestacionalizaciones son cálculos propios y pueden diferir de los informes oficiales.</p>
          <p>Saldos: se toman a fin de período. Flujos: se suman. Tasas y precios: se promedian. En tasas y porcentajes las comparaciones son diferencias en puntos porcentuales. Los datos diarios recientes del BCRA son provisorios y pueden revisarse.</p>
          <p>Las variaciones mensuales e interanuales comparan contra la misma fecha un mes o un año antes (o el último día hábil anterior). Términos reales: CER (diario) o IPC nacional (mensual). Dólares: tipo de cambio mayorista del día o del hábil anterior.</p>
        </section>
        <footer>Fuente: elaboración propia con base en datos del <a href="https://www.bcra.gob.ar/" target="_blank" rel="noreferrer">Banco Central de la República Argentina</a>. <span>Series BCRA · EconSur · Versión 1.1.1</span></footer>
      </section>
    </main>
  );
}

function Dictionary({ variables, onOpen }: { variables: import('@/lib/types').Variable[]; onOpen: (id: string, category: string) => void }) {
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(100);
  const found = search(variables, useDebounced(text, 250));
  const groups = Array.from(new Set(variables.map(v => v.categoria))).sort((a, b) => (normalize(a) === normalize(MAIN) ? -1 : normalize(b) === normalize(MAIN) ? 1 : a.localeCompare(b)));
  return (
    <>
      <div className="filters"><label className="searchbox"><Search size={15} /><input value={text} onChange={e => { setText(e.target.value); setLimit(100); }} placeholder="Buscar por nombre, número de variable o unidad…" /></label>
        <span className="updated">{groups.map(g => `${g}: ${variables.filter(v => v.categoria === g).length}`).join(' · ')}</span></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>N.º</th><th>Variable</th><th>Categoría</th><th>Unidad</th><th>Periodicidad</th><th>Desde</th><th>Hasta</th><th>Último valor</th></tr></thead>
          <tbody>{found.slice(0, limit).map(v => (
            <tr key={v.id}>
              <td>{v.id}</td>
              <td className="wrap"><button className="link-button" onClick={() => onOpen(v.id, v.categoria)}>{v.descripcion}</button></td>
              <td>{v.categoria === FX_CATEGORY ? 'Cambiarias' : v.categoria}</td><td>{v.unidad}</td><td>{v.periodicidad}</td><td>{v.desde || '—'}</td><td>{v.hasta || '—'}</td><td>{fmt(v.ultimo)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {found.length > limit && <button className="clear-filters" onClick={() => setLimit(l => l + 200)}>Ver más ({fmt(found.length - limit)})</button>}
    </>
  );
}
