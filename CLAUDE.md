# RetroWave — CLAUDE.md

Live: https://retrowave.pages.dev
Mirror: https://retrowave.askuznetsov6996.workers.dev (Ukrainian ISPs block *.pages.dev DNS)

**Every deploy goes to BOTH** — use `npm run deploy`, never deploy just one.

## Git — commit & push after every change (standing rule; don't wait to be asked)

After completing any code change, **automatically `git commit` + `git push origin main`** — no need to ask each time.
- Descriptive message, ending `Co-Authored-By: Claude <noreply@anthropic.com>`.
- **Never commit secrets.** R2 + Firebase keys live in the gitignored `.env` (`scripts/r2.mjs` reads R2 creds via `process.loadEnvFile()`); `.gitignore` covers `.env`, `node_modules/`, `dist/`, `.wrangler/`. Verify no key is staged before committing.
- Repo: `git@github.com:olkuznetsov/retrowave.git`, branch `main`.

## What this is
A retro gaming platform with a Final Fantasy X / PS2-era aesthetic. Users can play classic ROMs directly in the browser via EmulatorJS. Built by Sasha (Oleksandr Kuznetsov).

## Stack
| Layer | Tech |
|-------|------|
| Frontend | React 19 + Vite |
| Styling | CSS Modules + custom theme vars (`src/styles/theme.css`) |
| Emulation | EmulatorJS v4.2.3 (self-hosted on Cloudflare R2) |
| Auth | Firebase Authentication (Google + Email/Password) |
| Database | Cloud Firestore (favorites only, via `firebase/firestore/lite`); rules in `firestore.rules` |
| Save states + memory cards | Device: IndexedDB `retrowave/states`, `retrowave/cards`. Cloud: `retrowave-api` Worker (`api/`) → private R2 bucket `retrowave-saves`. Firebase Storage was never created (needs the paid plan) — don't use it |
| ROM/asset storage | Cloudflare R2 (S3-compatible, public bucket) |
| Hosting | Cloudflare Pages |

## Project structure
```
src/
  components/
    AuthModal/         — sign in / sign up modal
    ConsoleCarousel/   — homepage console picker
    EmulatorPlayer/    — desktop iframe wrapper + gamepad indicator
    SavesList/         — saves on the game page (device + cloud), Continue / delete
    FavoriteButton/    — heart toggle, writes to Firestore
    GameInfo/          — game detail panel
    GameList/          — grid of games for a console
    Layout/            — shell (navbar + wave bg)
    MusicToggle/       — procedural ambient music toggle
    Navbar/            — top nav
    WaveBackground/    — animated SVG wave (FFX vibe)
  context/
    AuthContext.jsx    — Firebase auth state
    MusicContext.jsx   — ambient music state
  data/
    consoles.js        — all 22 consoles + helpers (getGame, getGamesForConsole…)
    catalog.js         — GAMES, loaded from catalog.json on R2 before the app renders (src/main.jsx)
  hooks/
    useAuth.js
    useFavorites.js
    useMusic.js
    useSaveStates.js   — lists a game's saves for the game page
  pages/
    HomePage.jsx       — console carousel
    ConsolePage.jsx    — game list for a console
    PlayPage.jsx       — launches EmulatorPlayer
    ProfilePage.jsx    — user favorites + save states
  styles/
    global.css
    theme.css          — CSS vars: --ffx-glow, --ffx-light, --font-heading, etc.
  emulator/main.js     — the player page's script: EmulatorJS config + Save/Load State
  lib/saves.js         — save states: gzip, IndexedDB slot, cloud API client
  firebase.js          — Firebase app init

emulator.html          — the player page (2nd Vite entry, see vite.config.js); desktop iframe + mobile redirect

api/                   — retrowave-api Worker (cloud saves); deploy: npm run deploy:api

public/
  emulatorjs/          — EmulatorJS assets (also mirrored on R2)
  images/consoles/     — SVG console art
  audio/               — ambient music assets
```

## Key architectural decisions

### Desktop vs mobile emulation
- **Desktop**: game runs in an `<iframe src="/emulator.html">` inside `EmulatorPlayer`. The iframe has `allow="gamepad; autoplay; fullscreen"`.
- **Mobile**: `EmulatorPlayer` does a full-page redirect to `/emulator.html` — avoids iOS Safari's WebGL-in-iframe block.

### EmulatorJS config (`src/emulator/main.js`)
All EmulatorJS globals are set in `configureEmulator()`:
- `EJS_pathtodata` → R2 bucket URL (self-hosted cores/loader)
- EmulatorJS cache: on for library games with `EJS_CacheLimit` 50 MB (cores, BIOS, small ROMs; big PS1 images stay out — iOS quota), off for own ROMs (`EJS_disableDatabases = isOwn`). Save states never use it
- `EJS_onSaveState` / `EJS_onLoadState` → ours: save = device slot + cloud upload when signed in; load = the newer of device and cloud
- `?state=local|<cloud id>` → that save is applied on game start ("Continue" on the game page)
- In-game saves (memory cards/SRAM): DON'T rely on EmulatorJS's IDBFS `/data/saves` — its autoPersist never fires here and its unload path (flush → unmount) wipes the store if a sync is running. The card lives in our IndexedDB `retrowave/cards`; on start it's put into the core like EJS's "Load Save Files" button (write file + `gameManager.loadSaveFiles()`). Signed in, it syncs with `/cards/...` on the API: on start the changed/newer side wins, then every flush (60 s, page hidden, exit) uploads. The core's empty card (hashed right after boot) is never uploaded
- `EJS_startOnLoaded = true`
- Mobile gets a tap-to-start overlay (unlocks iOS AudioContext via user gesture)
- Desktop loads immediately

### Gamepad support
EmulatorJS handles gamepads natively via the Gamepad API (RetroArch retropad system). No extra config needed — just connect a controller and **press any button** while the tab is active. The `EmulatorPlayer` shows a live gamepad indicator (green = connected, grey = none detected) so users know their controller was recognised.

### R2 asset layout
```
/catalog.json          — the game catalog the site reads (Cache-Control: no-cache)
/catalog-history/      — a copy of every previous catalog.json, written by the upload script
/roms/{console-id}/{game-id}.{ext}
/covers/{console-id}/{game-id}.{jpg|png|webp}
/bios/{filename}
/emulatorjs/           — EmulatorJS loader + cores
```

## Environment variables (`.env`)
```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_APP_ID=
VITE_R2_PUBLIC_URL=https://pub-44598954bf774754af38263b7890873b.r2.dev
```

## Languages (EN / УКР)
`src/i18n.js`: `t('English text', vars)`, `count(n, 'game')` (Ukrainian plurals), `describe(game)` (catalog
`descriptionUk`). Ukrainian strings: `src/i18n/uk.js`, keyed by the English text — `npm test` fails on any t('…')
without one, and check:catalog on any genre without one. Never name a variable `t` (ESLint forbids it). Language =
navbar switch (localStorage `retrowave:lang`, reloads) or the browser's. The player page uses the same module
(`data-i18n` in emulator.html) and loads EmulatorJS's `uk-UA.json` — our partial translation, `design/emulatorjs/`,
uploaded to R2 `emulatorjs/localization/`. Privacy: `privacy.html` + `privacy-uk.html`. Link previews stay English.
New game: `npm run upload -- … --description-uk "…"`.

## Player extras
Rewind: on by default for consoles in `hasRewind` (src/data/consoles.js) — patched EmulatorJS `preGetSetting`; hold
Backspace or the touch "Rewind" button. CRT filter: built-in `crt-easymode` shader, toggled by the CRT button (desktop,
postMessage `retrowave:crt` into the iframe) or TV in the mobile quick bar; remembered in localStorage `retrowave:crt`.
Home "Game of the day": src/components/GameOfTheDay/pick.js (Kyiv date, walks the whole catalog, no PSP).

## Search engines
`public/robots.txt` (player/profile/stats not indexed) and `/sitemap.xml` (edge/sitemap.js from the catalog, served by
`functions/sitemap.xml.js` and the mirror worker). Canonical address = the workers.dev mirror (pages.dev doesn't resolve
in Ukraine): index.html has it for "/", edge/og.js rewrites it per console/game page.

## Checks
- `npm test` — unit tests (node:test, `tests/*.test.mjs`): game recognition, BIOS zip, save gzip, download sizes, link previews.
- GitHub Actions: `.github/workflows/ci.yml` (lint + tests + build on every push/PR), `health.yml` (daily 06:17 UTC and
  on demand: both domains, isolated player page, a game's link preview, API health + 401, `check:catalog`; a failed run emails the owner).
- API limits (api/src/index.js): 30 writes / 300 reads per minute per account, 60 stats events per minute per IP;
  300 MB / 2000 files of cloud storage per account (413 "Cloud storage full"). Local tests can shrink it with `--var QUOTA_MB:1`.

## Local dev
```bash
npm install
npm run dev
```

## Deploy
```bash
npm run deploy          # build + Pages + Workers mirror, ~2–3 min (scripts/deploy-site.mjs)
npm run deploy:api      # retrowave-api Worker (cloud saves)
npm run deploy:rules    # Firestore rules (needs `npx firebase-tools login` once)
```
- Two steps on purpose: new files under the old pages, a minute later the new pages. In one step the page was blank for some
  seconds after a deploy. Never call `wrangler deploy` / `wrangler pages deploy` for the site directly. State: `.deploy/` (gitignored).
- The mirror serves the same `dist` as Workers static assets with SPA fallback.
- No `_redirects` file: Workers rejects `/* /index.html 200` as an infinite loop, and Pages
  already falls back to index.html for SPAs when there's no 404.html.
- Firebase Google sign-in on the mirror needs `retrowave.askuznetsov6996.workers.dev` in
  Firebase Console → Authentication → Settings → Authorized domains.

## Your own ROM
`/play/<console>/own` → `emulator.html?own=1&exts=…`: the player page shows its own file picker / drop zone
(same in the desktop iframe and on mobile — the File never leaves the page), then plays it via `EJS_gameUrl = File`.
Game id = `own-<slug of file name>-<size base36>`, so saves/memory cards/cloud follow the same file on any device.
PSP (`threads: true`) needs SharedArrayBuffer: `public/_headers` makes only the player page cross-origin isolated
(COOP same-origin + COEP credentialless — Safari doesn't support credentialless, so no PSP there), and such consoles
always run full-page (isolation can't reach an iframe in the normal site). The dev server sets the same headers. Sega CD, Saturn and 3DO have `ownBios`:
the picker asks once for the player's own BIOS (IndexedDB `retrowave/bios`, never uploaded) and hands it to EmulatorJS
as a blob: zip (`src/lib/zip.js`) whose entries carry the names the core looks for — EmulatorJS names a plain blob
URL after its UUID and can't take a File for the BIOS.
- Recognition (`src/lib/gamedb.js`): CRC32 (zip: from its central directory; NES/Lynx/7800 also headerless), else file
  name, against `gamedb/<console>.json.gz` on R2 (built by `npm run build:gamedb` from libretro-database, CC BY-SA 4.0 —
  keep the credit in the picker). Recognised games get id `db-<crc>` (arcade `db-<set>`); others `own-<name>-<size>`.
- "My games": IndexedDB `library` (+ `roms` for files < 64 MB, so Continue is one click) and `/library` on the API
  (metadata only — ROMs never leave the device). Continue = `/play/<console>/own?lib=<id>&libTitle&libFile`.
- Box art: libretro-thumbnails via jsDelivr, shrunk to a ~30 KB JPEG once and stored with the entry.

## Link previews
Each game has a page `/console/<console>/<game>` (the selected game lives in the URL; "Share" copies it).
Crawlers don't run JS, so `/console/*` and `/play/*` go through the edge: Pages Functions (`functions/console`,
`functions/play`) and the mirror worker (`edge/mirror-worker.js`, `run_worker_first`) both call `edge/og.js`, which
rewrites index.html's title/description/og tags from catalog.json — og:image = the game's card `og/<console>/<id>.png`
on R2 (`npm run render:og`), else its cover. The rest of the site is plain static files.

## Stats (anonymous)
`src/lib/track.js` → `POST /event` on retrowave-api → D1 `retrowave-stats` (schema: `api/migrations/`, apply with
`npx wrangler d1 migrations apply retrowave-stats --remote --config api/wrangler.jsonc`). No cookies/IP/accounts; never
send anything about a player's own unrecognised file. View: `/stats` (Firebase uid must be in the `ADMIN_UIDS` secret)
or `npm run stats [-- days]`. Secrets on retrowave-api: `STATS_SALT`, `ADMIN_UIDS`. Privacy page: `public/privacy.html`.
Emulator errors (type `error`: start-failed / timeout / js-error / save-failed) come from `reportError()` in
src/emulator/main.js — it patches `EmulatorJS.prototype.startGameError` before the loader runs; keep own file names out.

## Adding games (no code change, no deploy)
```bash
npm run upload -- "Gran Turismo (USA).chd" ps1 --cover gt.jpg --year 1997 --genre Racing --description "…"
npm run upload -- ps1 --id gran-turismo --cover new.jpg      # edit an existing game
npm run upload -- ps1 --id gran-turismo --remove             # drop it from the catalog (files stay)
npm run upload -- ps1 --id gran-turismo --feature            # add to "Try these" on the home page (--unfeature)
npm run check:catalog                                        # every entry valid, every file 200 + CORS
npm run render:og -- ps1/gran-turismo                        # its 1200x630 link-preview card (design/og-game.html)
```
- id/title default to the file name without "(USA)"-style tags; the extension must fit the console.
- Entries carry `size` (bytes, set on upload) — shown before playing (src/lib/download.js); check:catalog compares it
  with the file. `featured` (top level, "console/id") is the home page's "Try these".
- `CATALOG_KEY=catalog-test.json npm run …` works on a scratch catalog the site never reads.

## Plan & known issues
See `ROADMAP.md` — the source of truth for work (audit of 12.12.2026, tasks R1–R5, journal).
- Consoles without games in catalog.json show as "Coming soon" in the carousel. If catalog.json
  can't be fetched the site still renders and the carousel says so.
- NDS (melonds) and Saturn (yabause) cores are heavy and slow to load.
- Bundle: pages + auth modal are `lazy()`; vendors split in `vite.config.js` (`react`, `firebase`, `firestore`, `motion`).
  Keep Firestore out of the home page — import it only from code that pages load.

## The 3D room
`/room` — page `src/pages/RoomPage.jsx`, engine `src/room/` (plain WebGL2, no library), modelling + light baking in C++ in
`room/` (read `room/README.md`). Assets: `public/room3d/` (not `public/room/`: that path is the page). `room/bake.sh 2048 44 128`
after any change to `room/src/scene.hpp`; it uses half the cores — don't raise that while other sessions work, the Mac went
down once. Console pictures: `room/icons.sh`. Banner / OG card: `node room/hero.mjs`. The palette lives in
`src/styles/theme.css` (`--ffx-*` names are from the first, blue theme). In `src/room/**` a variable may be called `t`.
