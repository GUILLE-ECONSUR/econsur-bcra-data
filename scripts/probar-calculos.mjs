// Pruebas de los cálculos (sin conexión). Uso: npm test
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const out = join(mkdtempSync(join(tmpdir(), 'bcra-')), 'math.mjs');
const source = readFileSync(new URL('../lib/math.ts', import.meta.url), 'utf8');
writeFileSync(out, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const M = await import(pathToFileURL(out).href);

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const daily = (from, to, value) => {
  const rows = [];
  for (let d = from; d <= to; d = M.addDays(d, 1)) if (![0, 6].includes(new Date(d).getUTCDay())) rows.push([d, value(d)]);
  return rows;
};

assert.equal(M.addMonths('2026-03-31', -1), '2026-02-28');
assert.equal(M.addMonths('2026-02-28', -1), '2026-01-31');
assert.equal(M.addMonths('2026-05-15', -12), '2025-05-15');

const s = M.makeSeries('D', daily('2025-01-02', '2026-03-13', d => (d < '2026-01-01' ? 100 : 110)));
close(M.change(s, 'yoy').points.at(-1).v, 10);
close(M.change(s, 'ytd').points.at(-1).v, 10);
close(M.change(s, 'mom').points.at(-1).v, 0);
close(M.change(s, 'yoy', true).points.at(-1).v, 10); // tasas: diferencia en p.p.

// Frecuencia: el mes en curso queda fuera; fin de período, promedio y suma.
const monthly = M.toFrequency(s, 'M', 'last');
assert.equal(monthly.points.at(-1).d, '2026-02-28');
close(M.toFrequency(s, 'M', 'mean').points.at(-1).v, 110);
close(M.toFrequency(s, 'M', 'sum').points.at(-1).v, 110 * 20);
assert.equal(M.toFrequency(s, 'A', 'last').points.length, 1);

// Una variable "diaria" con un dato por mes se trata como mensual.
const inflation = M.makeSeries('D', Array.from({ length: 24 }, (_, i) => [M.monthEnd(2024, i), 2]));
assert.equal(inflation.freq, 'M');

// Ajustes.
const cer = [{ d: '2026-01-02', v: 100 }, { d: '2026-02-02', v: 110 }];
const nominal = { freq: 'D', points: [{ d: '2026-01-02', v: 1000 }, { d: '2026-02-02', v: 1100 }] };
close(M.deflateDaily(nominal, cer, '2026-02-02').points[0].v, 1100);
close(M.toDollars(nominal, cer).points[1].v, 10);
const cpi = new Map([['2026-01', 100], ['2026-02', 120]]);
close(M.deflateMonthly(nominal, cpi, '2026-02').points[0].v, 1200);

close(M.movingAverage(nominal, 2).points[0].v, 1050);
close(M.rebase(nominal, '2026-01-01').series.points[1].v, 110);
assert.equal(M.contiguousTail({ freq: 'M', points: [{ d: '2025-01-31', v: 1 }, { d: '2025-03-31', v: 1 }, { d: '2025-04-30', v: 1 }] }).points.length, 2);
console.log('Cálculos: todas las pruebas pasaron.');

// Un mes faltante no puede estirar la ventana móvil.
const gap = { freq: 'M', points: [0, 1, 3, 4, 5].map(m => ({ d: M.monthEnd(2025, m), v: 10 })) };
assert.deepEqual(M.movingAverage(gap, 3).points.map(p => p.d), [M.monthEnd(2025, 5)]);
console.log('Ventanas con huecos: correctas.');
