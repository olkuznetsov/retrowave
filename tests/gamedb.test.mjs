import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { crc32, identify, splitName, loadGameDb } from '../src/lib/gamedb.js';
import { storedZip } from '../src/lib/zip.js';
import { mockFetch } from './helpers.mjs';

const hex = (n) => n.toString(16).padStart(8, '0');
const nesRom = new Uint8Array([0x4e, 0x45, 0x53, 0x1a, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...Array.from({ length: 64 }, (_, i) => i)]);
const bare = nesRom.slice(16);

// A tiny fake NES database: one game known by its headerless CRC, PS1-style names for the name fallback
const db = {
  v: 1, console: 'nes', system: 'Nintendo - Nintendo Entertainment System',
  games: [['Test Quest (USA)', 1990], ['Crash Test (Japan)', 0], ['Crash Test (USA)', 1996], ['Crash Test (Europe)', 0]],
  crc: { [hex(crc32(bare))]: 0, aaaaaaaa: 1, bbbbbbbb: 2, cccccccc: 3 },
};
mockFetch({ 'gamedb/nes.json.gz': db });

test('crc32 matches zlib', () => {
  const data = new TextEncoder().encode('RetroWave — retro games in your browser');
  assert.equal(crc32(data), zlib.crc32(data));
});

test('splitName separates title and tags', () => {
  assert.deepEqual(splitName('Gran Turismo 2 (USA) (Simulation Mode)'), { title: 'Gran Turismo 2', tags: 'USA · Simulation Mode' });
});

test('identifies a headered NES ROM by its headerless CRC, whatever the file is called', async () => {
  const r = await identify(new File([nesRom], 'my backup copy.nes'), 'nes');
  assert.equal(r.title, 'Test Quest');
  assert.equal(r.year, 1990);
  assert.equal(r.how, 'crc');
  assert.equal(r.id, `db-${hex(crc32(bare))}`);
  assert.match(r.cover, /^https:\/\/cdn\.jsdelivr\.net\/gh\/libretro-thumbnails\/Nintendo_-_Nintendo_Entertainment_System@master\/Named_Boxarts\//);
});

test('reads the CRC from a zip without unpacking it', async () => {
  const zip = storedZip([['readme.txt', new TextEncoder().encode('hi')], ['game.nes', bare]]);
  const r = await identify(new File([zip], 'whatever.zip'), 'nes');
  assert.equal(r?.title, 'Test Quest');
});

test('falls back to the file name, preferring USA', async () => {
  const r = await identify(new File([new Uint8Array(10)], 'Crash Test.nes'), 'nes');
  assert.equal(r.name, 'Crash Test (USA)');
  assert.equal(r.how, 'name');
  assert.equal(r.id, 'db-bbbbbbbb');
});

test('unknown file → null', async () => {
  assert.equal(await identify(new File([new Uint8Array(10)], 'nothing like it.nes'), 'nes'), null);
});

test('loadGameDb caches per console', async () => {
  assert.equal(await loadGameDb('nes'), await loadGameDb('nes'));
});
