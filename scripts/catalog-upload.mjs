// Add or update a game: uploads the ROM (and cover) to R2 and writes catalog.json.
//
//   npm run upload -- <rom file> <console> [--cover <image>] [--id <id>] [--title "..."]
//                     [--year 1999] [--genre Racing] [--description "..."] [--description-uk "..."] [--dry-run]
//                     [--author "..."] [--license MIT] [--source https://…]   (homebrew: shown on the game page)
//   npm run upload -- <console> --id <existing id> [--cover <image>] [--title ...]   (edit, no ROM upload)
//   npm run upload -- <console> --id <id> --remove      (drop from the catalog; files stay on R2)
//   npm run upload -- <console> --id <id> --feature     (add to "Try these" on the home page; --unfeature removes)
//
// The id defaults to the file name ("Gran Turismo (USA).chd" → gran-turismo), the title likewise.
// The previous catalog is kept on R2 as catalog-history/<time>.json.
import { parseArgs } from 'node:util';
import { existsSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { CONSOLES } from '../src/data/consoles.js';
import { CATALOG_KEY, CONTENT_TYPES, COVER_CACHE, getCatalog, putCatalog, putFile } from './r2.mjs';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    cover: { type: 'string' },
    id: { type: 'string' },
    title: { type: 'string' },
    year: { type: 'string' },
    genre: { type: 'string' },
    description: { type: 'string' },
    'description-uk': { type: 'string' },
    author: { type: 'string' },
    license: { type: 'string' },
    source: { type: 'string' },
    'dry-run': { type: 'boolean' },
    remove: { type: 'boolean' },
    feature: { type: 'boolean' },
    unfeature: { type: 'boolean' },
  },
});

const fail = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };
const consoleIds = CONSOLES.map(c => c.id);

const consoleArg = positionals.find(p => consoleIds.includes(p));
const romPath = positionals.find(p => p !== consoleArg);
if (!consoleArg) fail(`Give a console id: ${consoleIds.join(', ')}`);
const consoleData = CONSOLES.find(c => c.id === consoleArg);

let romExt = null;
if (romPath) {
  if (!existsSync(romPath)) fail(`No such file: ${romPath}`);
  romExt = extname(romPath).toLowerCase();
  if (!consoleData.extensions.includes(romExt)) {
    fail(`${consoleData.shortName} takes ${consoleData.extensions.join(' ')} — not ${romExt || 'a file without extension'}`);
  }
}
if (opt.cover) {
  if (!existsSync(opt.cover)) fail(`No such cover: ${opt.cover}`);
  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extname(opt.cover).toLowerCase())) fail('Cover must be .jpg, .png or .webp');
  // The home page shows a dozen covers on a phone — keep each one small (about 640 px wide, JPEG)
  if (statSync(opt.cover).size > 300 * 1024) fail('Cover is over 300 KB — resize it to ~640 px wide (JPEG) first');
}

// "Gran Turismo 2 (USA) (Simulation Mode).chd" → title "Gran Turismo 2", id "gran-turismo-2"
const nameFromFile = romPath ? basename(romPath, extname(romPath)).replace(/\s*[([][^)\]]*[)\]]/g, '').trim() : null;
const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const id = opt.id || (nameFromFile && slug(nameFromFile));
if (!id || !/^[a-z0-9-]{1,64}$/.test(id)) fail(`Bad or missing id "${id ?? ''}" — use --id with a-z, 0-9 and dashes`);
if (opt.year && !/^\d{4}$/.test(opt.year)) fail('--year must be four digits');
if (opt.source && !/^https:\/\//.test(opt.source)) fail('--source must be an https:// link');

const catalog = (await getCatalog()) || { games: {} };
const list = catalog.games[consoleArg] || [];
const existing = list.find(g => g.id === id);
if (!romPath && !existing) fail(`No ${consoleArg}/${id} in the catalog — give a ROM file to add it`);

if ((opt.feature || opt.unfeature) && !romPath && existing && !opt.cover && !opt.title) {
  const key = `${consoleArg}/${id}`;
  const featured = (catalog.featured || []).filter(k => k !== key);
  if (opt.feature) featured.push(key);
  catalog.featured = featured;
  console.log(`${opt.feature ? 'Featured' : 'Unfeatured'} ${key} — "Try these" now: ${featured.join(', ') || '(empty)'}`);
  if (opt['dry-run']) process.exit(0);
  console.log(`✓ ${CATALOG_KEY} updated (previous kept as ${await putCatalog(catalog)})`);
  process.exit(0);
}

if (opt.remove) {
  if (!existing) fail(`No ${consoleArg}/${id} in the catalog`);
  console.log(`Removing ${consoleData.shortName} / ${id} (${existing.title}) from ${CATALOG_KEY}; its files stay on R2`);
  if (opt['dry-run']) process.exit(0);
  catalog.games[consoleArg] = list.filter(g => g.id !== id);
  if (!catalog.games[consoleArg].length) delete catalog.games[consoleArg];
  catalog.featured = (catalog.featured || []).filter(k => k !== `${consoleArg}/${id}`);
  console.log(`✓ removed (previous kept as ${await putCatalog(catalog)})`);
  process.exit(0);
}

const entry = {
  ...(existing || {}),
  id,
  title: opt.title ?? existing?.title ?? nameFromFile,
  ...(romPath ? { rom: `roms/${consoleArg}/${id}${romExt}`, size: statSync(romPath).size } : {}),
  ...(opt.cover ? { cover: `covers/${consoleArg}/${id}${extname(opt.cover).toLowerCase().replace('.jpeg', '.jpg')}` } : {}),
  ...(opt.year ? { year: Number(opt.year) } : {}),
  ...(opt.genre ? { genre: opt.genre } : {}),
  ...(opt.description ? { description: opt.description } : {}),
  ...(opt['description-uk'] ? { descriptionUk: opt['description-uk'] } : {}),
  ...(opt.author ? { author: opt.author } : {}),
  ...(opt.license ? { license: opt.license } : {}),
  ...(opt.source ? { source: opt.source } : {}),
};
if (!entry.title) fail('Missing --title');

console.log(`${existing ? 'Updating' : 'Adding'} ${consoleData.shortName} / ${id}`);
console.log(JSON.stringify(entry, null, 2));
if (!entry.cover) console.log('  (no cover — the game list shows its initials; add one later with --cover)');
if (opt['dry-run']) process.exit(0);

if (romPath) {
  console.log(`Uploading ROM (${(statSync(romPath).size / 1024 / 1024).toFixed(1)} MB) → ${entry.rom}`);
  await putFile(romPath, entry.rom);
}
if (opt.cover) {
  console.log(`Uploading cover → ${entry.cover}`);
  await putFile(opt.cover, entry.cover, CONTENT_TYPES[extname(entry.cover)], COVER_CACHE);
}

catalog.games[consoleArg] = existing ? list.map(g => (g.id === id ? entry : g)) : [...list, entry];
if (opt.feature && !catalog.featured?.includes(`${consoleArg}/${id}`)) catalog.featured = [...(catalog.featured || []), `${consoleArg}/${id}`];
if (opt.unfeature) catalog.featured = (catalog.featured || []).filter(k => k !== `${consoleArg}/${id}`);
const backup = await putCatalog(catalog);
console.log(`✓ ${CATALOG_KEY} updated (previous kept as ${backup})`);
console.log('  Check it: npm run check:catalog — the site picks it up on the next page load, no deploy needed.');
console.log(`  Link-preview card: npm run render:og -- ${consoleArg}/${id}`);
