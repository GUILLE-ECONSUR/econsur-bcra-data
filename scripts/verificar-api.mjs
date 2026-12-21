// Comprueba que las APIs públicas del BCRA respondan. Uso: npm run verificar-api
const BASE = 'https://api.bcra.gob.ar';
const checks = [
  ['Listado de variables', '/estadisticas/v4.0/monetarias?limit=5'],
  ['Serie (reservas)', '/estadisticas/v4.0/monetarias/1?limit=5'],
  ['Metodología', '/estadisticas/v4.0/metodologia/1'],
  ['Divisas', '/estadisticascambiarias/v1.0/Maestros/Divisas'],
  ['Cotizaciones del día', '/estadisticascambiarias/v1.0/Cotizaciones'],
  ['Balance cambiario', '/indicadorescambiarios/v1/balance?periodo=202401'],
  ['Maestro de sectores', '/indicadorescambiarios/v1/sectores/maestro'],
  ['Evolución del dólar', '/estadisticascambiarias/v1.0/Cotizaciones/USD?limit=11']
];
let failed = 0;
for (const [name, path] of checks) {
  try {
    const response = await fetch(BASE + path, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await response.json();
    console.log(`OK    ${name}`);
  } catch (e) {
    failed++;
    console.log(`ERROR ${name}: ${e.cause?.code ?? e.message}`);
  }
}
process.exit(failed ? 1 : 0);
