// Shared test helpers: a fake fetch that serves gzipped JSON for given URL substrings.
import { gzipSync } from 'node:zlib';

export function mockFetch(routes) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    for (const [part, body] of Object.entries(routes)) {
      if (u.includes(part)) {
        const bytes = part.endsWith('.gz') ? gzipSync(JSON.stringify(body)) : JSON.stringify(body);
        return new Response(bytes, { status: 200 });
      }
    }
    return new Response('not found', { status: 404 });
  };
  return () => { globalThis.fetch = real; };
}
