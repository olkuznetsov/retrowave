import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mockFetch } from './helpers.mjs';
import { metaFor } from '../edge/og.js';

mockFetch({
  'catalog.json': {
    games: {
      ps1: [{ id: 'gran-turismo', title: 'Gran Turismo', year: 1997, genre: 'Racing', description: 'Cars.', cover: 'covers/ps1/gt.jpg', og: 'og/ps1/gran-turismo.png' }],
      gb: [{ id: 'libbet', title: 'Libbet', cover: 'covers/gb/libbet.jpg' }],
    },
  },
});
const at = (path) => metaFor(new URL(`https://retrowave.example${path}`));

test('game page: title, facts and its card', async () => {
  const m = await at('/console/ps1/gran-turismo');
  assert.equal(m.ogTitle, 'Gran Turismo');
  assert.match(m.description, /^PlayStation · 1997 · Racing\. Cars\./);
  assert.match(m.image, /\/og\/ps1\/gran-turismo\.png$/);
  assert.equal(m.imageWide, true);
  assert.equal(m.url, 'https://retrowave.example/console/ps1/gran-turismo');
});

test('play page works too; without a card the cover is used (not wide)', async () => {
  const m = await at('/play/gb/libbet');
  assert.match(m.image, /\/covers\/gb\/libbet\.jpg$/);
  assert.equal(m.imageWide, false);
});

test('console page and unknown game → console description, site-wide image', async () => {
  const m = await at('/console/gb/nope');
  assert.equal(m.ogTitle, 'Game Boy — RetroWave');
  assert.match(m.description, /^1 GB game to play free/);
  assert.equal(m.image, null);
});

test('other paths and unknown consoles are left alone', async () => {
  assert.equal(await at('/'), null);
  assert.equal(await at('/profile'), null);
  assert.equal(await at('/console/dreamcast'), null);
});

test('canonical address is the workers.dev mirror; the player maps to the game page', async () => {
  assert.equal((await at('/play/ps1/gran-turismo')).canonical, 'https://retrowave.askuznetsov6996.workers.dev/console/ps1/gran-turismo');
  assert.equal((await at('/console/gb/')).canonical, 'https://retrowave.askuznetsov6996.workers.dev/console/gb');
});

test('the 3D room has its own card', async () => {
  const m = await metaFor(new URL('https://retrowave.pages.dev/room'));
  assert.equal(m.canonical, 'https://retrowave.askuznetsov6996.workers.dev/room');
  assert.match(m.image, /^https:\/\/retrowave\.pages\.dev\/room3d\/og\.jpg$/);
  assert.equal(await metaFor(new URL('https://retrowave.pages.dev/rooms')), null);
});

test('sitemap lists home, every console and every catalog game', async () => {
  const { sitemap } = await import('../edge/sitemap.js');
  const xml = await (await sitemap()).text();
  assert.match(xml, /<loc>https:\/\/retrowave\.askuznetsov6996\.workers\.dev\/<\/loc>/);
  assert.match(xml, /\/console\/psp<\/loc>/);
  assert.match(xml, /\/console\/ps1\/gran-turismo<\/loc>/);
  assert.match(xml, /\/console\/gb\/libbet<\/loc>/);
});
