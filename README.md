# Series BCRA · Observatorio monetario (EconSur)

Tablero con las estadísticas monetarias, financieras y cambiarias del BCRA, con actualización automática y herramientas de análisis propias. Usa el mismo formato y metodología que Series AR.

**No necesita token ni variables de entorno.**

## Publicar (GitHub web + Vercel, sin programar)

1. Descomprimí el ZIP en tu computadora.
2. En github.com: **New repository** → nombre (por ejemplo `econsur-bcra`) → **Create repository**.
3. En el repositorio vacío: enlace **uploading an existing file**. Arrastrá **el contenido** de la carpeta `series-bcra` (no la carpeta en sí) y apretá **Commit changes**.
   - Tienen que quedar en la raíz: `package.json`, `vercel.json`, `next.config.js`, `app`, `components`, `lib`, `data`, `bin`, `scripts`.
4. En vercel.com: **Add New → Project** → importá el repositorio.
   - **Application Preset:** `Next.js`. **Root Directory:** `./`. Sin variables de entorno.
5. **Deploy**.

## Primer control después de publicar

1. Que las tarjetas muestren números (si dicen "No se pudo consultar", pasá el mouse para leer el motivo).
2. Que no aparezca el aviso de "catálogo incluido en el proyecto".
3. Abrí una variable y probá **Desestacionalizar (X-13)** con frecuencia mensual.

## Qué incluye

| Sección | Contenido |
|---|---|
| Panel de indicadores | Reservas, dólar mayorista y minorista, base monetaria, M2, depósitos, préstamos, BADLAR, TAMAR, inflación y UVA |
| Explorador | Todas las variables monetarias y las cotizaciones por moneda, con buscador, metodología del BCRA, gráfico, tabla, CSV y Excel |
| Mercado de cambios (sector externo) | API de Indicadores Cambiarios: balance cambiario, operaciones del mercado y datos por sector, mensuales desde 2003. Gráfico por concepto (monto, acumulado 12 meses o del año, variación interanual), frecuencia trimestral o anual y apertura en barras |
| Comparaciones en barras | Factores de la base monetaria y de las reservas; préstamos y depósitos; variación por moneda |
| Comparador | Saldos y precios en base 100, nominales o reales |
| Laboratorio | Hasta 6 series: ajuste (IPC, CER, dólares), frecuencia, X-13, promedio móvil, variaciones, índices y doble eje |

Gráficos: 9 tipos por serie, etiquetas de último, máximo y mínimo, y PNG para informes (fondo claro, ejes negros, "Fuente: EconSur en base a BCRA"). Temas claro, intermedio y oscuro.

## Metodología

| Tipo de serie | Al bajar de frecuencia | Comparaciones |
|---|---|---|
| Saldos | Fin de período | Variación % |
| Flujos y variaciones diarias | Suma | Variación % y acumulado del año |
| Tasas y porcentajes | Promedio (las variaciones ya calculadas: fin de período) | Diferencia en p.p. |
| Tipo de cambio e índices | Promedio | Variación % |

- Orden de cálculo: ajuste → frecuencia → X-13 → promedio móvil → cálculo. El criterio de frecuencia se puede cambiar a mano.
- Mensual e interanual: contra la misma fecha un mes o un año antes, o el dato hábil anterior.
- En los cambios de frecuencia se excluyen los períodos incompletos.
- **Real (CER):** diario. **Real (IPC):** IPC nacional de INDEC vía datos.gob.ar; si no responde, se encadena la inflación mensual del BCRA.
- **En dólares:** tipo de cambio mayorista (variable 5) del día o del hábil anterior, como en el `adjustments.py` de origen.
- **X-13ARIMA-SEATS:** requiere 36 datos mensuales o 20 trimestrales. El efecto de días hábiles argentinos se aplica por defecto solo a flujos. Es un cálculo propio.

## Fuentes de datos

- `https://api.bcra.gob.ar/estadisticas/v4.0/monetarias` (y `/metodologia`)
- `https://api.bcra.gob.ar/estadisticascambiarias/v1.0`
- `https://api.bcra.gob.ar/indicadorescambiarios/v1` (`balance`, `mercado`, `sectores`, `concepto`)
- `https://apis.datos.gob.ar/series/api/series` (solo IPC)

La app consulta desde el servidor y guarda las respuestas entre 30 minutos y 1 hora. Si el BCRA no entrega el listado de variables, usa `data/bcra_variables_catalog.json` (foto del 7/3/2026).

## Nota sobre el mercado de cambios

La especificación de la API no declara la unidad de los montos; la app los rotula como millones de US$. Conviene confirmarlo contra la publicación del BCRA. La primera consulta recorre el historial mes a mes y puede tardar unos segundos; después queda en caché.

## Posibles problemas

- **Error de certificado:** el BCRA a veces entrega la cadena incompleta. La app la completa y verifica sola. Si aun así falla, se puede definir `BCRA_CA_BUNDLE` con la ruta de un archivo de certificados. La verificación nunca se desactiva.
- **Sin conexión o bloqueo desde Vercel:** `vercel.json` ejecuta las funciones en San Pablo (`gru1`), cerca del BCRA.
- **X-13 no converge:** elegir el modelo "Aerolínea" en la configuración.

## Para desarrolladores

`npm ci`, `npm run dev`, `npm test`, `npm run typecheck`, `npm run verificar-api`.
