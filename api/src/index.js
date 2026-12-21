// RetroWave cloud saves — save states in a private R2 bucket, keyed by Firebase user.
//
//   GET    /saves/:console/:game              → [{ id, savedAt, size, shot }] newest first
//   PUT    /saves/:console/:game              ← multipart: state (gzip bytes), shot (image, optional)
//   GET    /saves/:console/:game/:id          → state bytes (as uploaded)
//   GET    /saves/:console/:game/:id/shot     → screenshot
//   DELETE /saves/:console/:game/:id
//
//   GET    /cards/:console/:game              → { hash, updatedAt, size } | null   (in-game memory card / SRAM)
//   GET    /cards/:console/:game/data         → card bytes (gzip, as uploaded)
//   PUT    /cards/:console/:game              ← raw body (gzip), header X-Card-Hash = sha256 of the raw card
//                                               (the replaced card is kept as memcard.prev)
//
//   POST   /event                             ← { type: view|play|error, path?, console?, game?, source?, title?, ref?,
//                                                 kind?, message?, core? } — anonymous stats,
//                                               no auth, no cookies; stored without IP or account (R8.1)
//   GET    /stats?days=30                     → aggregates — admins only (Firebase uid in the ADMIN_UIDS secret)
//
//   POST   /shares                            ← { console, game, save } (one of the caller's cloud saves) → { id, expiresAt }
//   GET    /shares/:id?console=&game=         → state bytes — NO sign-in: anyone with the link ("play from my spot")
//                                               Copies live under shares/ — an R2 lifecycle rule deletes them after
//                                               SHARE_DAYS; at most MAX_SHARES live links per account.
//
//   GET    /library                           → the player's own games ("My games"), newest first
//   PUT    /library/:console/:game            ← JSON entry (metadata only — ROM files never leave the device)
//   DELETE /library/:console/:game
//
// Limits: 30 writes / 300 reads per minute per account, 60 stats events per minute per IP (429 when over);
// 300 MB / 2000 files of cloud storage per account (413 "Cloud storage full" on new saves and cards).
//
// Every request needs `Authorization: Bearer <Firebase ID token>`; objects live under <uid>/.

const KEEP_PER_GAME = 5;
// Per-account cloud quota (save states + screenshots + memory cards + library) — the free R2 tier is 10 GB in all
const QUOTA_BYTES = 300 * 1024 * 1024;
const QUOTA_OBJECTS = 2000;
const MAX_STATE_BYTES = 32 * 1024 * 1024;
const MAX_SHOT_BYTES = 2 * 1024 * 1024;
const ID = /^[a-z0-9-]{1,64}$/;
const SAVE_ID = /^\d{13}$/;
const MAX_CARD_BYTES = 4 * 1024 * 1024;
const HASH = /^[0-9a-f]{64}$/;
const SHARE_DAYS = 30; // must match the bucket's lifecycle rule on shares/ (see CLAUDE.md)
const MAX_SHARES = 50;
const SHARE_ID = /^[a-z0-9]{12}$/;
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const res = await route(request, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      return json({ error: err.message }, status, cors);
    }
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'health') return json({ ok: true });
  if (parts[0] === 'cards') return routeCards(request, env, parts);
  if (parts[0] === 'library') return routeLibrary(request, env, parts);
  if (parts[0] === 'shares') return routeShares(request, env, parts, url);
  if (parts[0] === 'event' && parts.length === 1 && request.method === 'POST') return recordEvent(request, env);
  if (parts[0] === 'stats' && parts.length === 1 && request.method === 'GET') return statsSummary(request, env, url);
  if (parts[0] !== 'saves' || parts.length < 3 || parts.length > 5) throw new HttpError(404, 'Not found');

  const [, consoleId, gameId, saveId, extra] = parts;
  if (!ID.test(consoleId) || !ID.test(gameId)) throw new HttpError(400, 'Bad game id');
  if (saveId !== undefined && !SAVE_ID.test(saveId)) throw new HttpError(400, 'Bad save id');
  if (extra !== undefined && extra !== 'shot') throw new HttpError(404, 'Not found');

  const uid = await verifyFirebaseToken(request, env);
  const prefix = `${uid}/${consoleId}/${gameId}/`;
  const method = request.method;
  await limit(isWrite(method) ? env.WRITE_LIMITER : env.READ_LIMITER, uid);

  if (!saveId && method === 'GET') return json(await listSaves(env, prefix));
  if (!saveId && method === 'PUT') return json(await putSave(request, env, prefix), 201);
  if (saveId && !extra && method === 'GET') return object(env, `${prefix}${saveId}.state`);
  if (saveId && extra && method === 'GET') return object(env, `${prefix}${saveId}.shot`);
  if (saveId && !extra && method === 'DELETE') {
    await env.SAVES.delete([`${prefix}${saveId}.state`, `${prefix}${saveId}.shot`]);
    return json({ ok: true });
  }
  throw new HttpError(405, 'Method not allowed');
}

// ---------- shared saves ("play from my spot") ----------

async function routeShares(request, env, parts, url) {
  if (parts.length === 1 && request.method === 'POST') return createShare(request, env);
  if (parts.length === 2 && request.method === 'GET') {
    const id = parts[1];
    if (!SHARE_ID.test(id)) throw new HttpError(404, 'Not found');
    await limit(env.READ_LIMITER, `ip:${request.headers.get('CF-Connecting-IP') || 'unknown'}`);
    const obj = await env.SAVES.get(`shares/${id}.state`);
    const meta = obj?.customMetadata || {};
    const age = Date.now() - Number(meta.created || 0);
    // A link only opens its own game (no PS1 state into a NES core), and never after its time is up
    if (!obj || meta.console !== url.searchParams.get('console') || meta.game !== url.searchParams.get('game')
      || age > SHARE_DAYS * 86400000) {
      throw new HttpError(404, 'This link has expired or does not exist');
    }
    return new Response(obj.body, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600',
        'X-Saved-At': meta.savedAt || meta.savedat || '',
        'Access-Control-Expose-Headers': 'X-Saved-At',
      },
    });
  }
  throw new HttpError(405, 'Method not allowed');
}

async function createShare(request, env) {
  const uid = await verifyFirebaseToken(request, env);
  await limit(env.WRITE_LIMITER, uid);
  const body = await request.json().catch(() => ({}));
  const { console: consoleId, game: gameId, save: saveId } = body;
  if (!ID.test(consoleId || '') || !ID.test(gameId || '')) throw new HttpError(400, 'Bad game id');
  if (!SAVE_ID.test(saveId || '')) throw new HttpError(400, 'Bad save id');

  // Live links of this account: index markers share-index/<uid>/<id> (same lifecycle rule as the copies)
  const live = await env.SAVES.list({ prefix: `share-index/${uid}/`, include: ['customMetadata'] });
  const now = Date.now();
  const current = live.objects.filter(o => now - Number(o.customMetadata?.created || 0) < SHARE_DAYS * 86400000);
  if (current.length >= MAX_SHARES) throw new HttpError(429, `You already have ${MAX_SHARES} shared links — older ones expire after ${SHARE_DAYS} days`);

  const source = await env.SAVES.get(`${uid}/${consoleId}/${gameId}/${saveId}.state`);
  if (!source) throw new HttpError(404, 'Save not found');
  const id = shareId();
  const meta = { console: consoleId, game: gameId, uid, created: String(now), savedAt: saveId };
  await env.SAVES.put(`shares/${id}.state`, source.body, {
    httpMetadata: { contentType: 'application/octet-stream' },
    customMetadata: meta,
  });
  await env.SAVES.put(`share-index/${uid}/${id}`, '', { customMetadata: meta });
  return json({ id, expiresAt: new Date(now + SHARE_DAYS * 86400000).toISOString() }, 201);
}

// 12 characters from 36 — about 62 bits, not guessable
function shareId() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, b => abc[b % 36]).join('');
}

// ---------- anonymous stats ----------

const EVENT_TYPES = new Set(['view', 'play', 'error']);
const ERROR_KINDS = new Set(['start-failed', 'timeout', 'js-error', 'save-failed']);
const SOURCES = new Set(['catalog', 'recognised', 'own']);
const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|node-fetch/i;
const SITE_HOSTS = /(^|\.)retrowave\.(pages\.dev|askuznetsov6996\.workers\.dev)$|^localhost$/;

async function recordEvent(request, env) {
  const ok = new Response(null, { status: 204 });
  const origin = request.headers.get('Origin') || '';
  const allowed = env.ALLOWED_ORIGINS.split(',').includes(origin) || /^https:\/\/[a-z0-9-]+\.retrowave\.pages\.dev$/.test(origin);
  const ua = request.headers.get('User-Agent') || '';
  if (!allowed || BOTS.test(ua)) return ok; // silently ignore — nothing to tell a bot
  if (env.EVENT_LIMITER) {
    const { success } = await env.EVENT_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
    if (!success) return ok; // stats are best-effort: drop the excess quietly
  }

  let body;
  try {
    const text = await request.text(); // sendBeacon posts text/plain (no CORS preflight)
    if (text.length > 2000) return ok;
    body = JSON.parse(text);
  } catch {
    return ok;
  }
  if (!EVENT_TYPES.has(body.type)) return ok;
  if (body.type === 'error' && !ERROR_KINDS.has(body.kind)) return ok;

  const clean = (v, re, max = 64) => (typeof v === 'string' && v.length <= max && re.test(v) ? v : null);
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const visitor = (await sha256hex(`${env.STATS_SALT || 'dev'}|${day}|${ip}|${ua}`)).slice(0, 16);
  const device = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|iPhone|Android/i.test(ua) ? 'mobile' : 'desktop';
  const isError = body.type === 'error';
  const message = isError && typeof body.message === 'string'
    ? body.message.replace(/(https?:|blob:)[^\s)'"]+/g, (u) => u.split(/[?#]/)[0].split('/').pop() || 'url').slice(0, 300)
    : null;
  let ref = null;
  try {
    const host = body.ref ? new URL(body.ref).hostname : null;
    if (host && !SITE_HOSTS.test(host)) ref = host.slice(0, 100);
  } catch { /* not a URL */ }

  await env.STATS.prepare(
    `INSERT INTO events (ts, day, type, path, console, game, source, country, device, ref, visitor, title, kind, message, core, browser)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    now, day, body.type,
    clean(body.path, /^\/[\w\-./]*$/, 200),
    clean(body.console, ID),
    clean(body.game, ID),
    SOURCES.has(body.source) ? body.source : null,
    request.cf?.country || null,
    device, ref, visitor,
    body.source === 'recognised' && typeof body.title === 'string' ? body.title.slice(0, 120) : null,
    isError ? body.kind : null,
    message,
    isError ? clean(body.core, /^[a-z0-9_]+$/) : null,
    isError ? browserOf(ua) : null,
  ).run();

  // Keep about a year
  if (Math.random() < 0.002) await env.STATS.prepare('DELETE FROM events WHERE ts < ?').bind(now - 400 * 864e5).run();
  return ok;
}

function browserOf(ua) {
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac'
    : /Windows/.test(ua) ? 'Windows' : /Linux|CrOS/.test(ua) ? 'Linux' : 'other';
  const name = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'other';
  return `${name} ${os}`;
}

async function statsSummary(request, env, url) {
  const uid = await verifyFirebaseToken(request, env);
  const admins = (env.ADMIN_UIDS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!admins.includes(uid)) return json({ error: 'Not an admin', uid }, 403);

  const days = Math.min(Math.max(Number(url.searchParams.get('days')) || 30, 1), 400);
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const q = (sql) => env.STATS.prepare(sql).bind(since).all().then(r => r.results);
  const [perDay, topGames, sources, countries, devices, refs, pages, errors, recentErrors] = await Promise.all([
    q(`SELECT day, SUM(type = 'view') AS views, COUNT(DISTINCT CASE WHEN type = 'view' THEN visitor END) AS visitors,
              SUM(type = 'play') AS plays, SUM(type = 'error') AS errors FROM events WHERE day >= ? GROUP BY day ORDER BY day`),
    q(`SELECT console, game, source, MAX(title) AS title, COUNT(*) AS plays FROM events WHERE type = 'play' AND day >= ?
       GROUP BY console, game, source ORDER BY plays DESC LIMIT 25`),
    q(`SELECT source, COUNT(*) AS plays FROM events WHERE type = 'play' AND day >= ? GROUP BY source ORDER BY plays DESC`),
    q(`SELECT country, COUNT(DISTINCT day || visitor) AS visitors FROM events WHERE day >= ? GROUP BY country ORDER BY visitors DESC LIMIT 15`),
    q(`SELECT device, COUNT(DISTINCT day || visitor) AS visitors FROM events WHERE day >= ? GROUP BY device ORDER BY visitors DESC`),
    q(`SELECT ref, COUNT(*) AS views FROM events WHERE type = 'view' AND ref IS NOT NULL AND day >= ? GROUP BY ref ORDER BY views DESC LIMIT 15`),
    q(`SELECT path, COUNT(*) AS views FROM events WHERE type = 'view' AND day >= ? GROUP BY path ORDER BY views DESC LIMIT 15`),
    q(`SELECT kind, message, console, core, browser, COUNT(*) AS count, MAX(day) AS last FROM events
       WHERE type = 'error' AND day >= ? GROUP BY kind, message, console, core, browser ORDER BY count DESC LIMIT 30`),
    q(`SELECT ts, kind, message, console, game, title, source, core, browser, device, country FROM events
       WHERE type = 'error' AND day >= ? ORDER BY ts DESC LIMIT 30`),
  ]);
  return json({ days, since, perDay, topGames, sources, countries, devices, refs, pages, errors, recentErrors });
}

async function sha256hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---------- limits ----------

async function limit(limiter, key) {
  if (!limiter) return; // local dev without the binding
  const { success } = await limiter.limit({ key });
  if (!success) throw new HttpError(429, 'Too many requests — try again in a minute');
}

const isWrite = (method) => method === 'PUT' || method === 'POST' || method === 'DELETE';

async function checkQuota(env, uid, incoming) {
  let bytes = 0;
  let count = 0;
  let cursor;
  for (let page = 0; page < 5; page++) {
    const listed = await env.SAVES.list({ prefix: `${uid}/`, cursor });
    for (const o of listed.objects) { bytes += o.size; count++; }
    if (!listed.truncated) break;
    cursor = listed.cursor;
  }
  const quota = env.QUOTA_MB ? Number(env.QUOTA_MB) * 1048576 : QUOTA_BYTES; // QUOTA_MB: tests only
  if (bytes + incoming > quota || count >= QUOTA_OBJECTS) {
    throw new HttpError(413, `Cloud storage full (${Math.round(bytes / 1048576)} of ${Math.round(quota / 1048576)} MB) — delete old saves`);
  }
}

const LIBRARY_MAX = 500;
const LIBRARY_FIELDS = {
  title: 'string', tags: 'string', year: 'number', cover: 'string', fileName: 'string',
  size: 'number', recognized: 'boolean', catalog: 'boolean', lastPlayed: 'number',
};

async function routeLibrary(request, env, parts) {
  const [, consoleId, gameId, ...rest] = parts;
  if (rest.length || (consoleId !== undefined && (!ID.test(consoleId) || !ID.test(gameId || '')))) throw new HttpError(404, 'Not found');
  const uid = await verifyFirebaseToken(request, env);
  await limit(isWrite(request.method) ? env.WRITE_LIMITER : env.READ_LIMITER, uid);
  const key = `${uid}/library.json`;
  const read = async () => (await (await env.SAVES.get(key))?.json()) || [];
  const write = (list) => env.SAVES.put(key, JSON.stringify(list), { httpMetadata: { contentType: 'application/json' } });
  const method = request.method;

  if (!consoleId && method === 'GET') return json(await read());
  if (consoleId && method === 'PUT') {
    const body = await request.json().catch(() => { throw new HttpError(400, 'Expected JSON'); });
    const entry = { consoleId, gameId };
    for (const [field, type] of Object.entries(LIBRARY_FIELDS)) {
      const v = body[field];
      if (v == null) continue;
      if (typeof v !== type) throw new HttpError(400, `Bad ${field}`);
      entry[field] = type === 'string' ? v.slice(0, field === 'cover' ? 400 : 200) : v;
    }
    if (!entry.title) throw new HttpError(400, 'Missing title');
    if (entry.cover && !entry.cover.startsWith('https://')) throw new HttpError(400, 'Bad cover');
    const list = (await read()).filter(e => !(e.consoleId === consoleId && e.gameId === gameId));
    list.unshift(entry);
    list.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
    await write(list.slice(0, LIBRARY_MAX));
    return json(entry);
  }
  if (consoleId && method === 'DELETE') {
    await write((await read()).filter(e => !(e.consoleId === consoleId && e.gameId === gameId)));
    return json({ ok: true });
  }
  throw new HttpError(405, 'Method not allowed');
}

async function routeCards(request, env, parts) {
  const [, consoleId, gameId, extra, ...rest] = parts;
  if (!ID.test(consoleId || '') || !ID.test(gameId || '') || rest.length) throw new HttpError(404, 'Not found');
  if (extra !== undefined && extra !== 'data') throw new HttpError(404, 'Not found');

  const uid = await verifyFirebaseToken(request, env);
  const key = `${uid}/${consoleId}/${gameId}/memcard`;
  const method = request.method;
  await limit(isWrite(method) ? env.WRITE_LIMITER : env.READ_LIMITER, uid);

  if (!extra && method === 'GET') {
    const head = await env.SAVES.head(key);
    return json(head ? { hash: head.customMetadata.hash, updatedAt: head.customMetadata.updatedAt, size: head.size } : null);
  }
  if (extra && method === 'GET') return object(env, key, 'no-store'); // overwritten in place — never cache
  if (!extra && method === 'PUT') {
    const hash = request.headers.get('X-Card-Hash') || '';
    if (!HASH.test(hash)) throw new HttpError(400, 'Missing X-Card-Hash');
    const body = await request.arrayBuffer();
    if (body.byteLength === 0) throw new HttpError(400, 'Empty card');
    if (body.byteLength > MAX_CARD_BYTES) throw new HttpError(413, 'Card too large');
    await checkQuota(env, uid, body.byteLength * 2); // the replaced card is kept as .prev

    const previous = await env.SAVES.get(key);
    if (previous) {
      await env.SAVES.put(`${key}.prev`, await previous.arrayBuffer(), { customMetadata: previous.customMetadata });
    }
    const updatedAt = new Date().toISOString();
    await env.SAVES.put(key, body, {
      httpMetadata: { contentType: 'application/octet-stream' },
      customMetadata: { hash, updatedAt },
    });
    return json({ hash, updatedAt, size: body.byteLength });
  }
  throw new HttpError(405, 'Method not allowed');
}

async function listSaves(env, prefix) {
  const listed = await env.SAVES.list({ prefix, include: ['customMetadata'] });
  const shots = new Set(listed.objects.filter(o => o.key.endsWith('.shot')).map(o => o.key.slice(prefix.length, -5)));
  return listed.objects
    .filter(o => o.key.endsWith('.state'))
    .map(o => {
      const id = o.key.slice(prefix.length, -6);
      return { id, savedAt: new Date(Number(id)).toISOString(), size: o.size, shot: shots.has(id) };
    })
    .sort((a, b) => b.id.localeCompare(a.id));
}

async function putSave(request, env, prefix) {
  const form = await request.formData().catch(() => { throw new HttpError(400, 'Expected multipart form'); });
  const state = form.get('state');
  const shot = form.get('shot');
  if (!(state instanceof File) || state.size === 0) throw new HttpError(400, 'Missing state');
  if (state.size > MAX_STATE_BYTES) throw new HttpError(413, 'State too large');
  if (shot instanceof File && shot.size > MAX_SHOT_BYTES) throw new HttpError(413, 'Screenshot too large');
  await checkQuota(env, prefix.split('/')[0], state.size + (shot instanceof File ? shot.size : 0));

  const id = String(Date.now());
  await env.SAVES.put(`${prefix}${id}.state`, await state.arrayBuffer(), {
    httpMetadata: { contentType: 'application/octet-stream' },
  });
  if (shot instanceof File && shot.size > 0) {
    await env.SAVES.put(`${prefix}${id}.shot`, await shot.arrayBuffer(), {
      httpMetadata: { contentType: shot.type || 'image/png' },
    });
  }

  // Keep the newest few per game
  const saves = await listSaves(env, prefix);
  const old = saves.slice(KEEP_PER_GAME).flatMap(s => [`${prefix}${s.id}.state`, `${prefix}${s.id}.shot`]);
  if (old.length) await env.SAVES.delete(old);

  return { id, savedAt: new Date(Number(id)).toISOString(), size: state.size, shot: shot instanceof File && shot.size > 0 };
}

// Save states never change under their id, so they may be cached; the memory card may not
async function object(env, key, cacheControl = 'private, max-age=31536000, immutable') {
  const obj = await env.SAVES.get(key);
  if (!obj) throw new HttpError(404, 'Not found');
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream',
      'Cache-Control': cacheControl,
    },
  });
}

// ---------- Firebase ID token (RS256 JWT) ----------

let jwksCache = { keys: null, expires: 0 };

async function getJwks(env) {
  if (jwksCache.keys && Date.now() < jwksCache.expires) return jwksCache.keys;
  // JWKS_URL override exists only for local tests (wrangler dev --var) with a self-made key
  const res = await fetch(env.JWKS_URL || JWKS_URL, { cf: { cacheTtl: 3600 } });
  if (!res.ok) throw new Error(`JWKS fetch failed: ${res.status}`);
  const { keys } = await res.json();
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] || 3600);
  jwksCache = { keys, expires: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 };
  return keys;
}

async function verifyFirebaseToken(request, env) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const segments = token.split('.');
  if (segments.length !== 3) throw new HttpError(401, 'Sign in required');

  let header, payload;
  try {
    header = JSON.parse(b64urlText(segments[0]));
    payload = JSON.parse(b64urlText(segments[1]));
  } catch {
    throw new HttpError(401, 'Malformed token');
  }
  if (header.alg !== 'RS256') throw new HttpError(401, 'Bad token algorithm');

  let jwk = (await getJwks(env)).find(k => k.kid === header.kid);
  if (!jwk) {
    jwksCache.expires = 0; // keys rotated — refetch once
    jwk = (await getJwks(env)).find(k => k.kid === header.kid);
  }
  if (!jwk) throw new HttpError(401, 'Unknown signing key');

  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5', key, b64urlBytes(segments[2]),
    new TextEncoder().encode(`${segments[0]}.${segments[1]}`),
  );
  if (!ok) throw new HttpError(401, 'Bad token signature');

  const now = Math.floor(Date.now() / 1000);
  const project = env.FIREBASE_PROJECT_ID;
  if (payload.aud !== project || payload.iss !== `https://securetoken.google.com/${project}`) throw new HttpError(401, 'Token for another project');
  if (!(payload.exp > now - 30) || !(payload.iat < now + 300)) throw new HttpError(401, 'Token expired');
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw new HttpError(401, 'Bad token subject');
  return payload.sub;
}

function b64urlBytes(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
function b64urlText(s) {
  return new TextDecoder().decode(b64urlBytes(s));
}

// ---------- helpers ----------

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = env.ALLOWED_ORIGINS.split(',').includes(origin) || /^https:\/\/[a-z0-9-]+\.retrowave\.pages\.dev$/.test(origin);
  if (!allowed) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Card-Hash',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
