import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata = {
  title: 'Series BCRA · Observatorio económico',
  description: 'Tablero interactivo para consultar, comparar y descargar indicadores económicos y sociales publicados por el BCRA.',
  applicationName: 'Series BCRA'
};

// Aplica el tema guardado antes de pintar, para evitar un destello claro.
const THEME_SCRIPT = `try{var t=localStorage.getItem('series-bcra:tema');if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
