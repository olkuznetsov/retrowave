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
const STORE = 'states';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

const localKey = (consoleId, gameId) => `${consoleId}/${gameId}`;

/** @returns {Promise<{state: Uint8Array, shot: Blob|null, savedAt: number}|undefined>} state is gzipped */
export const getLocalSave = (consoleId, gameId) => tx('readonly', s => s.get(localKey(consoleId, gameId)));
export const putLocalSave = (consoleId, gameId, save) => tx('readwrite', s => s.put(save, localKey(consoleId, gameId)));
export const deleteLocalSave = (consoleId, gameId) => tx('readwrite', s => s.delete(localKey(consoleId, gameId)));

// ---------- cloud ----------

async function api(user, path, init = {}) {
  const token = await user.getIdToken();
  const res = await fetch(`${API}/saves/${path}`, {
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
