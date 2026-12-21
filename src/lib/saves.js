// Save states: one "latest" slot per game on this device (IndexedDB) and the newest
// few per game in the cloud (retrowave-api Worker → private R2, keyed by Firebase uid).
// States are stored gzip-compressed everywhere.

const API = import.meta.env?.VITE_SAVES_API || 'https://retrowave-api.askuznetsov6996.workers.dev';

// ---------- compression ----------

async function pipeThrough(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
export const gzip = (bytes) => pipeThrough(bytes, new CompressionStream('gzip'));
export const gunzip = (bytes) => pipeThrough(bytes, new DecompressionStream('gzip'));

// ---------- this device (IndexedDB) ----------
// Separate from EmulatorJS's ROM cache, which stays off (iOS Safari rejects big ROMs).

const DB_NAME = 'retrowave';
// states: save-state slot per game; cards: in-game memory card per game;
// library: the player's own games ("My games"); roms: their files, if small enough to keep (< 64 MB)
const STORES = ['states', 'cards', 'library', 'roms', 'bios']; // bios: the player's own BIOS per console (never uploaded)

export function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 4);
    req.onupgradeneeded = () => {
      for (const name of STORES) {
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(store, mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const txn = db.transaction(store, mode);
      const req = fn(txn.objectStore(store));
      txn.oncomplete = () => resolve(req?.result);
      txn.onerror = () => reject(txn.error);
      txn.onabort = () => reject(txn.error);
    });
  } finally {
    db.close();
  }
}

const localKey = (consoleId, gameId) => `${consoleId}/${gameId}`;

/** @returns {Promise<{state: Uint8Array, shot: Blob|null, savedAt: number}|undefined>} state is gzipped */
export const getLocalSave = (consoleId, gameId) => tx('states', 'readonly', s => s.get(localKey(consoleId, gameId)));
export const putLocalSave = (consoleId, gameId, save) => tx('states', 'readwrite', s => s.put(save, localKey(consoleId, gameId)));
export const deleteLocalSave = (consoleId, gameId) => tx('states', 'readwrite', s => s.delete(localKey(consoleId, gameId)));

/** In-game memory card record for a game (fields: see src/emulator/main.js); written there via a kept-open db */
export const getCardSync = (consoleId, gameId) => tx('cards', 'readonly', s => s.get(localKey(consoleId, gameId)));

// ---------- "My games" on this device ----------

export const MAX_KEPT_ROM = 64 * 1024 * 1024;
/** @returns {Promise<Array<object>>} entries: { consoleId, gameId, title, tags, year, cover, coverThumb, fileName, size, recognized, lastPlayed, hasRom } */
export const getLibrary = () => tx('library', 'readonly', s => s.getAll());
export const getLibraryEntry = (consoleId, gameId) => tx('library', 'readonly', s => s.get(localKey(consoleId, gameId)));
export const putLibraryEntry = (entry) => tx('library', 'readwrite', s => s.put(entry, localKey(entry.consoleId, entry.gameId)));
export const getKeptRom = (consoleId, gameId) => tx('roms', 'readonly', s => s.get(localKey(consoleId, gameId)));
export const putKeptRom = (consoleId, gameId, blob) => tx('roms', 'readwrite', s => s.put(blob, localKey(consoleId, gameId)));
export async function deleteLibraryEntry(consoleId, gameId) {
  await tx('library', 'readwrite', s => s.delete(localKey(consoleId, gameId)));
  await tx('roms', 'readwrite', s => s.delete(localKey(consoleId, gameId)));
}

// ---------- the player's own BIOS (device only) ----------

/** @returns {Promise<{name: string, size: number, data: Blob, savedAt: number}|undefined>} */
export const getOwnBios = (consoleId) => tx('bios', 'readonly', s => s.get(consoleId));
export const putOwnBios = (consoleId, rec) => tx('bios', 'readwrite', s => s.put(rec, consoleId));
export const deleteOwnBios = (consoleId) => tx('bios', 'readwrite', s => s.delete(consoleId));

export async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---------- cloud ----------

async function api(user, path, init = {}) {
  const token = await user.getIdToken();
  const res = await fetch(`${API}/${/^(cards|library|shares)(\/|$)/.test(path) ? '' : 'saves/'}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({}));
    throw new Error(error || `Cloud saves: HTTP ${res.status}`);
  }
  return res;
}

/** @returns {Promise<Array<{id: string, savedAt: string, size: number, shot: boolean}>>} newest first */
export async function listCloudSaves(user, consoleId, gameId) {
  return (await api(user, `${consoleId}/${gameId}`)).json();
}

export async function uploadCloudSave(user, consoleId, gameId, gzState, shot) {
  const form = new FormData();
  form.append('state', new Blob([gzState]), 'state.gz');
  if (shot) form.append('shot', shot, 'shot.jpg');
  return (await api(user, `${consoleId}/${gameId}`, { method: 'PUT', body: form })).json();
}

/** @returns {Promise<Uint8Array>} gzipped state */
export async function downloadCloudSave(user, consoleId, gameId, id) {
  return new Uint8Array(await (await api(user, `${consoleId}/${gameId}/${id}`)).arrayBuffer());
}

export async function fetchCloudShot(user, consoleId, gameId, id) {
  return (await api(user, `${consoleId}/${gameId}/${id}/shot`)).blob();
}

export async function deleteCloudSave(user, consoleId, gameId, id) {
  await api(user, `${consoleId}/${gameId}/${id}`, { method: 'DELETE' });
}

// ---------- cloud memory cards (in-game saves) ----------

/** @returns {Promise<{hash: string, updatedAt: string, size: number}|null>} */
export async function getCloudCardMeta(user, consoleId, gameId) {
  return (await api(user, `cards/${consoleId}/${gameId}`, { cache: 'no-store' })).json();
}

/** @returns {Promise<Uint8Array>} the raw card, checked against the hash the cloud reported */
export async function downloadCloudCard(user, consoleId, gameId, expectedHash) {
  const res = await api(user, `cards/${consoleId}/${gameId}/data`, { cache: 'no-store' });
  const card = await gunzip(new Uint8Array(await res.arrayBuffer()));
  if (await sha256(card) !== expectedHash) throw new Error('Cloud memory card changed while downloading');
  return card;
}

// keepalive lets the upload finish while the page is closing (browsers cap such bodies at 64 KB)
export async function uploadCloudCard(user, consoleId, gameId, gzCard, hash) {
  return (await api(user, `cards/${consoleId}/${gameId}`, {
    method: 'PUT',
    body: gzCard,
    headers: { 'X-Card-Hash': hash, 'Content-Type': 'application/octet-stream' },
    keepalive: gzCard.length < 60 * 1024,
  })).json();
}

// ---------- cloud "My games" (metadata only — ROMs never leave the device) ----------

const CLOUD_LIBRARY_FIELDS = ['consoleId', 'gameId', 'title', 'tags', 'year', 'cover', 'fileName', 'size', 'recognized', 'catalog', 'lastPlayed'];

export async function listCloudLibrary(user) {
  return (await api(user, 'library', { cache: 'no-store' })).json();
}

export async function putCloudLibraryEntry(user, entry) {
  const body = Object.fromEntries(CLOUD_LIBRARY_FIELDS.filter(k => entry[k] != null).map(k => [k, entry[k]]));
  return (await api(user, `library/${entry.consoleId}/${entry.gameId}`, {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  })).json();
}

export async function deleteCloudLibraryEntry(user, consoleId, gameId) {
  await api(user, `library/${consoleId}/${gameId}`, { method: 'DELETE' });
}

// ---------- "play from my spot": a link to one of the player's cloud saves ----------

/** @returns {Promise<{id: string, expiresAt: string}>} the copy lives 30 days */
export async function shareCloudSave(user, consoleId, gameId, saveId) {
  return (await api(user, 'shares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ console: consoleId, game: gameId, save: saveId }),
  })).json();
}

/** Anyone with the link — no sign-in. @returns {Promise<{state: Uint8Array, savedAt: number|null}>} state gzipped */
export async function fetchSharedSave(consoleId, gameId, id) {
  const res = await fetch(`${API}/shares/${encodeURIComponent(id)}?console=${consoleId}&game=${gameId}`);
  if (!res.ok) throw new Error(res.status === 404 ? 'expired' : `HTTP ${res.status}`);
  const savedAt = Number(res.headers.get('X-Saved-At')) || null;
  return { state: new Uint8Array(await res.arrayBuffer()), savedAt };
}

/** The address to give out: the workers.dev mirror (pages.dev is blocked by some Ukrainian ISPs) */
export function shareUrl(consoleId, gameId, id) {
  const host = typeof location === 'undefined' ? '' : location.hostname;
  const origin = /(^|\.)retrowave\.(pages\.dev|askuznetsov6996\.workers\.dev)$/.test(host)
    ? 'https://retrowave.askuznetsov6996.workers.dev'
    : location.origin;
  return `${origin}/play/${consoleId}/${gameId}?share=${id}`;
}
