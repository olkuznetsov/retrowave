import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameOfTheDay, luckyPick, kyivDay } from '../src/components/GameOfTheDay/pick.js';

const pool = ['nes/a', 'nes/b', 'gb/c', 'gba/d', 'snes/e'].map((key) => {
  const [c, g] = key.split('/');
  return { consoleData: { id: c }, game: { id: g } };
});
const key = (p) => `${p.consoleData.id}/${p.game.id}`;
const day = (n) => new Date(Date.UTC(2026, 11, 1 + n, 12)); // noon UTC = afternoon in Kyiv

test('same game all day, whatever the order of the catalog', () => {
  const shuffled = [...pool].reverse();
  assert.equal(key(gameOfTheDay(pool, day(0))), key(gameOfTheDay(shuffled, day(0))));
});

test('walks through every game before repeating', () => {
  const seen = new Set();
  for (let n = 0; n < pool.length; n++) seen.add(key(gameOfTheDay(pool, day(n))));
  assert.equal(seen.size, pool.length);
});

test('the day turns at midnight in Kyiv, not UTC', () => {
  // 23:30 UTC on 12 Dec is already 13 Dec in Kyiv (UTC+2)
  assert.equal(kyivDay(new Date(Date.UTC(2026, 11, 12, 23, 30))), kyivDay(new Date(Date.UTC(2026, 11, 13, 9))));
});

test('"Surprise me" never offers the game already shown', () => {
  const shown = pool[2];
  for (const r of [0, 0.3, 0.6, 0.99]) assert.notEqual(key(luckyPick(pool, shown, () => r)), key(shown));
  assert.equal(gameOfTheDay([], day(0)), null);
});
