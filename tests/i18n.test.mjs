import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import UK from '../src/i18n/uk.js';
import { CONSOLES } from '../src/data/consoles.js';

function sourceFiles(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (f !== 'i18n') sourceFiles(p, out); } else if (/\.(js|jsx)$/.test(f) && p !== join('src', 'i18n.js')) out.push(p);
  }
  return out;
}

test("every t('…') in the code has a Ukrainian translation", () => {
  const re = /\bt\(("((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g;
  const missing = [];
  for (const file of sourceFiles('src')) {
    for (const m of readFileSync(file, 'utf8').matchAll(re)) {
      const key = (m[2] ?? m[3]).replace(/\\'/g, "'").replace(/\\"/g, '"');
      if (!(key in UK)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('every console description is translated (shown with t())', () => {
  assert.deepEqual(CONSOLES.filter(c => !(c.description in UK)).map(c => c.id), []);
});

test('translations keep their {placeholders}', () => {
  const bad = Object.entries(UK).filter(([en, uk]) => {
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    return ph(en) !== ph(uk);
  }).map(([en]) => en);
  assert.deepEqual(bad, []);
});

test('Ukrainian plurals: 1 гра, 3 гри, 5 ігор, 11 ігор, 21 гра', async () => {
  globalThis.localStorage = { getItem: () => 'uk', setItem() {} };
  const { count } = await import(`../src/i18n.js?uk=${Date.now()}`);
  assert.deepEqual([1, 3, 5, 11, 12, 21, 22, 25].map(n => count(n, 'game')),
    ['1 гра', '3 гри', '5 ігор', '11 ігор', '12 ігор', '21 гра', '22 гри', '25 ігор']);
  delete globalThis.localStorage;
});
