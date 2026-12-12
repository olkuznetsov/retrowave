// Link-preview cards (1200x630) for catalog games: design/og-game.html → headless Chrome → R2 og/<console>/<id>.png,
// and the catalog entry gets `og` so the edge (edge/og.js) puts it into og:image.
//
//   npm run render:og                      every game without a card
//   npm run render:og -- --all             re-render all
//   npm run render:og -- ps1/gran-turismo  just these
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CONSOLES } from '../src/data/consoles.js';
import { getCatalog, putCatalog, putBytes, PUBLIC_URL } from './r2.mjs';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (!existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME} (set CHROME=...)`);

const args = process.argv.slice(2);
const all = args.includes('--all');
const only = args.filter(a => a.includes('/'));
const catalog = await getCatalog();
const page = pathToFileURL(resolve('design/og-game.html')).href;
const tmp = mkdtempSync(join(tmpdir(), 'retrowave-og-'));
const profile = mkdtempSync(join(tmpdir(), 'retrowave-chrome-')); // throwaway — never touches the user's Chrome
let rendered = 0;

try {
  for (const [consoleId, games] of Object.entries(catalog.games)) {
    const consoleData = CONSOLES.find(c => c.id === consoleId);
    for (const game of games) {
      const key = `${consoleId}/${game.id}`;
      if (only.length ? !only.includes(key) : (!all && game.og)) continue;
      const data = {
        title: game.title,
        console: consoleData?.name || consoleId,
        consoleIcon: pathToFileURL(resolve(`public${consoleData?.image || ''}`)).href,
        year: game.year || '',
        genre: game.genre || '',
        cover: game.cover ? `${PUBLIC_URL}/${game.cover}` : null,
      };
      const out = join(tmp, `${consoleId}-${game.id}.png`);
      execFileSync(CHROME, [
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
        `--user-data-dir=${profile}`, '--virtual-time-budget=8000', '--window-size=1200,630',
        `--screenshot=${out}`, `${page}#${encodeURIComponent(JSON.stringify(data))}`,
      ], { stdio: 'ignore' });
      const key2 = `og/${consoleId}/${game.id}.png`;
      await putBytes(key2, readFileSync(out), 'image/png', 'public, max-age=86400');
      game.og = key2;
      rendered++;
      console.log(`✓ ${key} → ${key2}`);
    }
  }
  if (rendered) {
    const backup = await putCatalog(catalog);
    console.log(`catalog.json updated with ${rendered} card(s) (previous kept as ${backup})`);
  } else {
    console.log('Nothing to render.');
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
  rmSync(profile, { recursive: true, force: true });
}
