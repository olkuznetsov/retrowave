// "Play from my spot" links in the API worker (api/src/index.js), against an in-memory R2 bucket
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../api/src/index.js';

function fakeBucket(objects) {
  return {
    async get(key) {
      const o = objects[key];
      return o ? { body: new Blob([o.bytes]).stream(), customMetadata: o.meta, httpMetadata: {} } : null;
    },
    async put(key, body, opts) { objects[key] = { bytes: body, meta: opts?.customMetadata }; },
    async list() { return { objects: [] }; },
  };
}

const env = (objects) => ({
  SAVES: fakeBucket(objects),
  ALLOWED_ORIGINS: 'https://retrowave.askuznetsov6996.workers.dev',
  FIREBASE_PROJECT_ID: 'test',
});
const get = (path, e) => worker.fetch(new Request(`https://api.test${path}`), e);
const day = 86400000;

const objects = {
  'shares/abcdefghijk1.state': { bytes: new Uint8Array([1, 2, 3]), meta: { console: 'gb', game: 'libbet', created: String(Date.now() - day), savedAt: '1765000000000' } },
  'shares/abcdefghijk2.state': { bytes: new Uint8Array([4]), meta: { console: 'gb', game: 'libbet', created: String(Date.now() - 31 * day), savedAt: '1' } },
};

test('a shared save opens for anyone, without signing in', async () => {
  const res = await get('/shares/abcdefghijk1?console=gb&game=libbet', env(objects));
  assert.equal(res.status, 200);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), new Uint8Array([1, 2, 3]));
  assert.equal(res.headers.get('X-Saved-At'), '1765000000000');
});

test('a link only opens its own game', async () => {
  assert.equal((await get('/shares/abcdefghijk1?console=nes&game=libbet', env(objects))).status, 404);
  assert.equal((await get('/shares/abcdefghijk1', env(objects))).status, 404);
});

test('expired, unknown and malformed links are 404', async () => {
  assert.equal((await get('/shares/abcdefghijk2?console=gb&game=libbet', env(objects))).status, 404);
  assert.equal((await get('/shares/zzzzzzzzzzzz?console=gb&game=libbet', env(objects))).status, 404);
  assert.equal((await get('/shares/../../uid/x?console=gb&game=libbet', env(objects))).status, 404);
});

test('creating a link needs a signed-in player', async () => {
  const res = await worker.fetch(new Request('https://api.test/shares', {
    method: 'POST', body: JSON.stringify({ console: 'gb', game: 'libbet', save: '1765000000000' }),
  }), env(objects));
  assert.equal(res.status, 401);
});
