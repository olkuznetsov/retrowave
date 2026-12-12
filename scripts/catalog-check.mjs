// Checks the live catalog the way the site sees it: catalog.json from the public R2 URL,
// every entry well-formed, every ROM and cover reachable (200, non-empty, CORS open). Exit 1 on any problem.
//
//   npm run check:catalog
import { CONSOLES } from '../src/data/consoles.js';
import { CATALOG_KEY, PUBLIC_URL } from './r2.mjs';
import UK from '../src/i18n/uk.js';

const problems = [];
const res = await fetch(`${PUBLIC_URL}/${CATALOG_KEY}`, { cache: 'no-store', headers: { Origin: 'https://retrowave.pages.dev' } });
if (!res.ok) {
  console.error(`✗ ${CATALOG_KEY}: HTTP ${res.status}`);
  process.exit(1);
}
if (res.headers.get('access-control-allow-origin') == null) problems.push('catalog.json: no CORS header — the site cannot read it');
const catalog = await res.json();
const games = catalog.games || {};

const urls = new Map(); // url → [labels]
for (const [consoleId, list] of Object.entries(games)) {
  const consoleData = CONSOLES.find(c => c.id === consoleId);
  if (!consoleData) problems.push(`${consoleId}: unknown console id`);
  const ids = new Set();
  for (const g of list) {
    const label = `${consoleId}/${g.id ?? '?'}`;
    if (!g.id || !/^[a-z0-9-]{1,64}$/.test(g.id)) problems.push(`${label}: bad id`);
    if (ids.has(g.id)) problems.push(`${label}: duplicate id`);
    ids.add(g.id);
    if (!g.title) problems.push(`${label}: no title`);
    if (g.genre && !(g.genre in UK)) problems.push(`${label}: genre "${g.genre}" has no Ukrainian translation in src/i18n/uk.js`);
    if (!g.rom) problems.push(`${label}: no rom`);
    else if (consoleData && !consoleData.extensions.some(ext => g.rom.toLowerCase().endsWith(ext))) {
      problems.push(`${label}: ${g.rom} is not a ${consoleData.extensions.join('/')} file`);
    }
    for (const [kind, path] of [['rom', g.rom], ['cover', g.cover], ['og', g.og]]) {
      if (!path) continue;
      const url = /^https?:\/\//.test(path) ? path : `${PUBLIC_URL}/${path}`;
      urls.set(url, [...(urls.get(url) || []), `${label} ${kind}`]);
    }
  }
}

for (const key of catalog.featured || []) {
  const [c, g] = key.split('/');
  if (!(games[c] || []).some(x => x.id === g)) problems.push(`featured ${key}: no such game`);
}

const sizes = new Map(Object.values(games).flatMap((l) => l.filter(g => g.rom && g.size).map(g => [/^https?:/.test(g.rom) ? g.rom : `${PUBLIC_URL}/${g.rom}`, g.size])));
const checked = await Promise.all([...urls].map(async ([url, labels]) => {
  try {
    const head = await fetch(url, { method: 'HEAD', headers: { Origin: 'https://retrowave.pages.dev' } });
    const size = Number(head.headers.get('content-length') || 0);
    if (!head.ok) return `${labels.join(', ')}: HTTP ${head.status} (${url})`;
    if (!size) return `${labels.join(', ')}: empty file (${url})`;
    if (sizes.has(url) && sizes.get(url) !== size) return `${labels.join(', ')}: catalog says ${sizes.get(url)} bytes, file is ${size}`;
    if (head.headers.get('access-control-allow-origin') == null) return `${labels.join(', ')}: no CORS header (${url})`;
    return null;
  } catch (err) {
    return `${labels.join(', ')}: ${err.message} (${url})`;
  }
}));
problems.push(...checked.filter(Boolean));

const count = Object.values(games).flat().length;
const perConsole = Object.entries(games).map(([c, l]) => `${c} ${l.length}`).join(', ');
console.log(`${CATALOG_KEY} (updated ${catalog.updatedAt ?? '?'}): ${count} games — ${perConsole}; ${(catalog.featured || []).length} featured; ${urls.size} files checked`);
if (problems.length) {
  for (const p of problems) console.error(`✗ ${p}`);
  process.exit(1);
}
console.log('✓ all good');
