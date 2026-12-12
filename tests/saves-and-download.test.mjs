import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzip, gunzip } from '../src/lib/saves.js';
import { formatSize, downloadInfo } from '../src/lib/download.js';

test('save states survive gzip round trip', async () => {
  const state = Uint8Array.from({ length: 300_000 }, (_, i) => (i % 7 ? 0 : i & 0xff));
  const gz = await gzip(state);
  assert.ok(gz.length < state.length / 5);
  assert.deepEqual(await gunzip(gz), state);
});

test('formatSize', () => {
  assert.equal(formatSize(262144), '256 KB');
  assert.equal(formatSize(4194304), '4.0 MB');
  assert.equal(formatSize(352762648), '336 MB');
  assert.equal(formatSize(0), '');
});

test('downloadInfo: small, cached and big games', () => {
  assert.equal(downloadInfo(262144).note, 'starts in seconds');
  assert.match(downloadInfo(24 * 1048576).note, /saved in your browser/);
  const big = downloadInfo(400 * 1048576);
  assert.equal(big.big, true);
  assert.match(big.note, /Wi-Fi/);
  assert.equal(downloadInfo(undefined), null);
});
