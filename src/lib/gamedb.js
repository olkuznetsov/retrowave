// Recognising a player's own ROM: CRC32 / file name → a game in libretro-database (CC BY-SA 4.0).
// The per-console databases are built by `npm run build:gamedb` into gamedb/<console>.json.gz on R2.
import { gunzip } from './saves.js';

const R2 = import.meta.env?.VITE_R2_PUBLIC_URL || 'https://pub-44598954bf774754af38263b7890873b.r2.dev';
export const GAMEDB_CREDIT = { name: 'libretro-database', url: 'https://github.com/libretro/libretro-database', license: 'CC BY-SA 4.0' };

const MAX_HASH_BYTES = 64 * 1024 * 1024; // bigger files (disc images) are recognised by name only
const dbs = new Map();

export function loadGameDb(consoleId) {
  if (!dbs.has(consoleId)) {
    dbs.set(consoleId, (async () => {
      const res = await fetch(`${R2}/gamedb/${consoleId}.json.gz`);
      if (!res.ok) return null;
      const db = JSON.parse(new TextDecoder().decode(await gunzip(new Uint8Array(await res.arrayBuffer()))));
      db.crcOf = [];
      for (const [crc, i] of Object.entries(db.crc)) db.crcOf[i] ??= crc;
      return db;
    })().catch(err => { console.error('Game database:', err); return null; }));
  }
  return dbs.get(consoleId);
}

// ---------- CRC32 ----------

const TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes, crc = 0) {
  let c = ~crc >>> 0;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return ~c >>> 0;
}

const hex = (n) => n.toString(16).padStart(8, '0');

async function crcOfBlob(blob) {
  let crc = 0;
  const CHUNK = 8 * 1024 * 1024;
  for (let at = 0; at < blob.size; at += CHUNK) {
    crc = crc32(new Uint8Array(await blob.slice(at, at + CHUNK).arrayBuffer()), crc);
  }
  return hex(crc);
}

// Copier/emulator headers that No-Intro hashes without
function headerSize(consoleId, head) {
  const ascii = String.fromCharCode(...head.slice(0, 10));
  if (consoleId === 'nes' && ascii.startsWith('NES\x1a')) return 16;
  if (consoleId === 'lynx' && ascii.startsWith('LYNX')) return 64;
  if (consoleId === 'atari7800' && ascii.slice(1, 10) === 'ATARI7800') return 128;
  return 0;
}

// ---------- .zip: CRCs straight from the central directory, no unpacking ----------

async function zipEntries(file) {
  const tailSize = Math.min(file.size, 65536 + 22);
  const tail = new DataView(await file.slice(file.size - tailSize).arrayBuffer());
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return [];
  const count = tail.getUint16(eocd + 10, true);
  const size = tail.getUint32(eocd + 12, true);
  const offset = tail.getUint32(eocd + 16, true);
  const cd = new DataView(await file.slice(offset, offset + size).arrayBuffer());
  const entries = [];
  for (let p = 0, n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const nameLen = cd.getUint16(p + 28, true);
    const extra = cd.getUint16(p + 30, true);
    const comment = cd.getUint16(p + 32, true);
    const name = new TextDecoder().decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    entries.push({ name, crc: hex(cd.getUint32(p + 16, true)), size: cd.getUint32(p + 24, true) });
    p += 46 + nameLen + extra + comment;
  }
  return entries;
}

// ---------- names ----------

const baseName = (fileName) => fileName.replace(/\.[^.]+$/, '');
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const stripTags = (s) => s.replace(/\s*[([][^)\]]*[)\]]/g, '').trim();

/** "Gran Turismo 2 (USA) (Simulation Mode)" → { title: "Gran Turismo 2", tags: "USA · Simulation Mode" } */
export function splitName(name) {
  const tags = [...name.matchAll(/[([]([^)\]]*)[)\]]/g)].map(m => m[1]);
  return { title: stripTags(name) || name, tags: tags.join(' · ') };
}

const REGION_ORDER = ['USA', 'World', 'Europe', 'Japan'];
const regionRank = (name) => {
  const i = REGION_ORDER.findIndex(r => name.includes(r));
  return (i < 0 ? REGION_ORDER.length : i) * 10 + (/\((Beta|Proto|Demo|Sample|Pirate|Unl)/.test(name) ? 5 : 0);
};

function byName(db, fileName) {
  const wanted = norm(baseName(fileName).replace(/\s*\((Track|Disc) \d+\)/gi, ''));
  const exact = db.games.findIndex(g => norm(g[0]) === wanted);
  if (exact >= 0) return exact;
  const loose = norm(stripTags(wanted));
  if (!loose) return -1;
  const candidates = db.games.map((g, i) => [g, i]).filter(([g]) => norm(stripTags(g[0])) === loose);
  candidates.sort((a, b) => regionRank(a[0][0]) - regionRank(b[0][0]));
  return candidates[0]?.[1] ?? -1;
}

// ---------- box art ----------

// libretro-thumbnails, served by jsDelivr's GitHub CDN (CORS open, so it can be shrunk into a thumbnail)
export function boxArtUrl(db, name) {
  const repo = db.system.replace(/ /g, '_');
  const file = name.replace(/[&*/:`<>?\\|"]/g, '_');
  return `https://cdn.jsdelivr.net/gh/libretro-thumbnails/${encodeURIComponent(repo)}@master/Named_Boxarts/${encodeURIComponent(file)}.png`;
}

/** Download box art once and keep a small JPEG of it (null if there's none). */
export async function boxArtThumb(url, width = 240) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob());
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round(bmp.height * (width / bmp.width));
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  } catch {
    return null;
  }
}

// ---------- identify ----------

/**
 * @returns {Promise<null | { id, name, title, tags, year, how: 'crc'|'name', cover }>}
 *   id is stable for the game whatever the file is called: "db-<crc32 of the game's first ROM>" (arcade: "db-<set>").
 */
export async function identify(file, consoleId) {
  const db = await loadGameDb(consoleId);
  if (!db) return null;
  let index = -1;
  let how = 'crc';
  let id = null;

  const isZip = /\.zip$/i.test(file.name);
  if (isZip && db.sets) {
    const set = baseName(file.name).toLowerCase();
    if (set in db.sets) { index = db.sets[set]; id = `db-${set.replace(/[^a-z0-9-]/g, '-')}`; }
  }
  if (index < 0 && isZip) {
    for (const e of await zipEntries(file)) {
      if (e.crc in db.crc) { index = db.crc[e.crc]; break; }
    }
  }
  if (index < 0 && !isZip && file.size <= MAX_HASH_BYTES) {
    const crc = await crcOfBlob(file);
    if (crc in db.crc) index = db.crc[crc];
    else {
      const skip = headerSize(consoleId, new Uint8Array(await file.slice(0, 16).arrayBuffer()));
      if (skip) {
        const bare = await crcOfBlob(file.slice(skip));
        if (bare in db.crc) index = db.crc[bare];
      }
    }
  }
  if (index < 0) {
    index = byName(db, file.name);
    how = 'name';
  }
  if (index < 0) return null;

  const [name, year] = db.games[index];
  const { title, tags } = splitName(name);
  const slug = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    id: id || (db.crcOf[index] ? `db-${db.crcOf[index]}` : `db-${slug.slice(0, 60)}`),
    name,
    title,
    tags,
    year: year || null,
    how,
    cover: boxArtUrl(db, name),
  };
}
