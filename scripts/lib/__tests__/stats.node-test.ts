/** Percentiles por rango más cercano: el valor en la posición ceil(p/100 · n), contando desde 1. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { stats } from '../harness';

/** 1..n desordenado de forma determinista, para comprobar que stats ordena. */
function shuffled(n: number): number[] {
  const out = Array.from({ length: n }, (_, i) => i + 1);
  for (let i = out.length - 1; i > 0; i--) {
    const j = (i * 7919) % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

test('n = 1: todos los percentiles son la única muestra', () => {
  assert.deepEqual(stats([42]), { n: 1, min: 42, p50: 42, p95: 42, max: 42, mean: 42 });
});

test('n = 100 (1..100): p50 es la muestra 50 y p95 la 95', () => {
  const s = stats(shuffled(100));
  assert.deepEqual(s, { n: 100, min: 1, p50: 50, p95: 95, max: 100, mean: 50.5 });
});

test('n impar y n pequeño: nearest-rank no interpola', () => {
  // n = 5: p50 → ceil(2.5) = 3.ª; p95 → ceil(4.75) = 5.ª
  assert.equal(stats([50, 10, 40, 20, 30]).p50, 30);
  assert.equal(stats([50, 10, 40, 20, 30]).p95, 50);
  // n = 2: p50 → 1.ª (no el promedio); p95 → 2.ª
  assert.equal(stats([10, 20]).p50, 10);
  assert.equal(stats([10, 20]).p95, 20);
});

test('n = 20: p95 es la muestra 19, no la máxima', () => {
  const s = stats(shuffled(20));
  assert.equal(s.p50, 10);
  assert.equal(s.p95, 19);
  assert.equal(s.max, 20);
});

test('redondea a un decimal y no modifica el arreglo de entrada', () => {
  const input = [3.26, 1.24];
  const s = stats(input);
  assert.deepEqual([s.min, s.max], [1.2, 3.3]);
  assert.deepEqual(input, [3.26, 1.24]);
});
