// Puts dist/ (after `vite build`) on Pages and on the workers.dev mirror, in two steps, so nobody asks for a file
// that isn't there yet:
//   1. the new files, under the pages people already have;
//   2. a minute later, once they have spread, the new pages.
// Why: a deploy takes some seconds to spread. An edge could serve the new index.html while the new script's name was
// still unknown there — and got index.html as the "script": a blank page (seen on 23 Dec 2026).
// The scripts of the last few builds stay up too: a tab left open across a deploy still finds what it loads later.
// Remembered in .deploy/ (not in git): the last builds' scripts, the pages that are up.
import { spawnSync } from 'node:child_process';
import { constants, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const at = (...p) => join(root, ...p);
const HOSTS = ['https://retrowave.askuznetsov6996.workers.dev', 'https://retrowave.pages.dev'];
const KEEP_BUILDS = 5;
const SPREAD_MS = 60_000;
const dist = at('dist'), stage = at('.deploy/stage'), live = at('.deploy/live'), builds = at('.deploy/builds');

const clone = (from, to) => cpSync(from, to, { recursive: true, mode: constants.COPYFILE_FICLONE });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const scriptsIn = (dir) => readdirSync(dir).filter((f) => /\.(js|css)$/.test(f));
const pagesIn = (dir) => readdirSync(dir).filter((f) => f.endsWith('.html'));

const build = /assets\/main-([\w-]+)\.js/.exec(readFileSync(join(dist, 'index.html'), 'utf8'))?.[1];
if (!build) throw new Error('deploy-site: no build in dist/ — run `npm run build` first');

const mine = join(builds, build);
mkdirSync(mine, { recursive: true });
for (const f of scriptsIn(join(dist, 'assets'))) clone(join(dist, 'assets', f), join(mine, f));
utimesSync(mine, new Date(), new Date());
const byAge = readdirSync(builds).sort((a, b) => statSync(join(builds, b)).mtimeMs - statSync(join(builds, a)).mtimeMs);
for (const b of byAge.slice(KEEP_BUILDS)) rmSync(join(builds, b), { recursive: true });

/** What goes up: this build plus the last ones' scripts, with the pages from `pages` */
function prepare(pages) {
  rmSync(stage, { recursive: true, force: true });
  clone(dist, stage);
  for (const b of readdirSync(builds)) {
    for (const f of readdirSync(join(builds, b))) if (!existsSync(join(stage, 'assets', f))) clone(join(builds, b, f), join(stage, 'assets', f));
  }
  for (const f of pagesIn(pages)) clone(join(pages, f), join(stage, f));
}
function upload() {
  for (const args of [
    ['pages', 'deploy', stage, '--project-name', 'retrowave', '--branch', 'main', '--commit-dirty=true'],
    ['deploy', '--config', 'wrangler.mirror.jsonc', '--assets', stage],
  ]) {
    const r = spawnSync('npx', ['wrangler', ...args], { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) { console.error(r.stdout, r.stderr); throw new Error(`deploy-site: wrangler ${args[0]} failed`); }
    console.log(`  ${args[0] === 'pages' ? 'Pages' : 'mirror'} ✓`);
  }
}

if (existsSync(join(live, 'index.html'))) {
  console.log(`1/2 the new files (build ${build}), under the pages that are up`);
  prepare(live); upload();
  console.log(`  … ${SPREAD_MS / 1000} s for them to spread`);
  await sleep(SPREAD_MS);
} else console.log('.deploy/live is empty (first deploy from this computer): one step, the page may be blank for some seconds');

console.log('2/2 the new pages');
prepare(dist); upload();
mkdirSync(live, { recursive: true });
for (const f of pagesIn(dist)) clone(join(dist, f), join(live, f));
rmSync(stage, { recursive: true, force: true });

// Done only when both addresses serve these very pages (the old ones can stay up for another minute) and every script
const same = async (host, page) => (await (await fetch(`${host}/${page.replace(/(index)?\.html$/, '')}?t=${Date.now()}`)).text()) === readFileSync(join(dist, page), 'utf8');
const bad = [];
for (const host of HOSTS) {
  for (const page of ['index.html', 'emulator.html']) {
    let ok = false;
    for (let i = 0; i < 24 && !(ok = await same(host, page)); i++) await sleep(5000);
    if (!ok) bad.push(`${host}: ${page} is still not this build's after 2 minutes`);
  }
  await Promise.all(scriptsIn(join(dist, 'assets')).map(async (f) => {
    const r = await fetch(`${host}/assets/${f}`, { method: 'HEAD' });
    if (!r.ok || /html/.test(r.headers.get('content-type') ?? '')) bad.push(`${host}/assets/${f} (${r.status} ${r.headers.get('content-type')})`);
  }));
}
if (bad.length) { console.error(`NOT RIGHT:\n  ${bad.join('\n  ')}`); process.exit(1); }
console.log(`both addresses serve the pages and every script of build ${build}`);
