// Builds the game database the player uses to recognise a player's own ROM file:
// names, release years and CRC32s from libretro-database (CC BY-SA 4.0), one gzipped JSON per console
// on R2 at gamedb/<console>.json.gz, plus gamedb/index.json.
//
//   npm run build:gamedb            (re-run now and then; pinned to a libretro-database commit below)
//
// Per-console file: { v, console, system, source, games: [[name, year]], crc: { "<crc32 hex>": gameIndex }, sets?: { "<zip set>": gameIndex } }
import { gzipSync } from 'node:zlib';
import { putBytes } from './r2.mjs';

const COMMIT = 'c6bfd134a1161805429f1cd28c7a981d25df7b78'; // libretro/libretro-database master, 12.12.2026
const RAW = `https://raw.githubusercontent.com/libretro/libretro-database/${COMMIT}/metadat`;
const SOURCE = {
  name: 'libretro-database',
  url: `https://github.com/libretro/libretro-database/tree/${COMMIT}`,
  license: 'CC BY-SA 4.0',
};

// console id → dat files (the first is the identity list; years come from releaseyear/ where it exists)
const CONSOLES = {
  nes: 'no-intro/Nintendo - Nintendo Entertainment System',
  snes: 'no-intro/Nintendo - Super Nintendo Entertainment System',
  n64: 'no-intro/Nintendo - Nintendo 64',
  gb: 'no-intro/Nintendo - Game Boy',
  gbc: 'no-intro/Nintendo - Game Boy Color',
  gba: 'no-intro/Nintendo - Game Boy Advance',
  nds: 'no-intro/Nintendo - Nintendo DS',
  vb: 'no-intro/Nintendo - Virtual Boy',
  ps1: 'redump/Sony - PlayStation',
  genesis: 'no-intro/Sega - Mega Drive - Genesis',
  gg: 'no-intro/Sega - Game Gear',
  '32x': 'no-intro/Sega - 32X',
  atari2600: 'no-intro/Atari - 2600',
  atari7800: 'no-intro/Atari - 7800',
  lynx: 'no-intro/Atari - Lynx',
  jaguar: 'no-intro/Atari - Jaguar',
  c64: 'no-intro/Commodore - 64',
  arcade: 'fbneo-split/FBNeo - Arcade Games',
};

async function fetchDat(path) {
  const res = await fetch(`${RAW}/${path.split('/').map(encodeURIComponent).join('/')}.dat`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.text();
}

// clrmamepro: game ( name "…" releaseyear "…" rom ( name … crc XXXXXXXX … ) … )
function* games(dat) {
  for (const block of dat.split(/\ngame \(\n/).slice(1)) {
    const name = /^\s*name "((?:[^"\\]|\\.)*)"/m.exec(block)?.[1];
    const comment = /^\s*comment "((?:[^"\\]|\\.)*)"/m.exec(block)?.[1];
    const year = /^\s*releaseyear "?(\d{4})/m.exec(block)?.[1];
    const roms = [...block.matchAll(/rom \( name "?([^"]+?)"? size (\d+) crc ([0-9A-Fa-f]{8})/g)]
      .map(m => ({ file: m[1], size: Number(m[2]), crc: m[3].toLowerCase() }));
    const crcOnly = [...block.matchAll(/rom \( crc ([0-9A-Fa-f]{8}) \)/g)].map(m => m[1].toLowerCase());
    yield { name: name ?? comment, year: year ? Number(year) : 0, roms, crcOnly };
  }
}

const index = { v: 1, built: new Date().toISOString(), source: SOURCE, consoles: {} };

for (const [consoleId, path] of Object.entries(CONSOLES)) {
  const dat = await fetchDat(path);
  if (!dat) throw new Error(`${path}: not found`);
  const system = path.split('/')[1];
  const years = new Map();
  const yearDat = consoleId === 'arcade' ? null : await fetchDat(`releaseyear/${system}`);
  if (yearDat) for (const g of games(yearDat)) for (const crc of g.crcOnly) years.set(crc, g.year);

  // system = libretro's name for it — also the folder of its box art on thumbnails.libretro.com
  const out = { v: 1, console: consoleId, system, source: SOURCE, games: [], crc: {}, ...(consoleId === 'arcade' ? { sets: {} } : {}) };
  const byName = new Map();
  for (const g of games(dat)) {
    if (!g.name || !g.roms.length) continue;
    let i = byName.get(g.name);
    if (i === undefined) {
      i = out.games.push([g.name, g.year || 0]) - 1;
      byName.set(g.name, i);
    }
    for (const rom of g.roms) {
      // Multi-track discs: only the first track identifies the game (and big tracks are named, not hashed)
      if (/\(Track (?:0?[2-9]|\d\d)\)/.test(rom.file)) continue;
      out.crc[rom.crc] ??= i;
      if (!out.games[i][1] && years.has(rom.crc)) out.games[i][1] = years.get(rom.crc);
      if (out.sets && rom.file.endsWith('.zip')) out.sets[rom.file.slice(0, -4).toLowerCase()] = i;
    }
  }

  const body = gzipSync(JSON.stringify(out), { level: 9 });
  await putBytes(`gamedb/${consoleId}.json.gz`, body, 'application/octet-stream', 'public, max-age=86400');
  index.consoles[consoleId] = { games: out.games.length, bytes: body.length };
  console.log(`${consoleId.padEnd(10)} ${String(out.games.length).padStart(6)} games  ${Object.keys(out.crc).length} crcs  ${(body.length / 1024).toFixed(0)} KB`);
}

await putBytes('gamedb/index.json', `${JSON.stringify(index, null, 2)}\n`, 'application/json', 'no-cache');
console.log('✓ gamedb/index.json');
