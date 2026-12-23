// The player page (emulator.html): configures EmulatorJS and owns save states and memory cards.
// Runs in an iframe on desktop and as a full page on mobile — either way it is the
// site's own origin, so it sees the same Firebase sign-in and the same IndexedDB.
//
// URL: ?core&rom&name&bios&returnUrl&console&game[&state=local|<cloud save id>]
//      ?core&console&own=1&exts&consoleName[&lib=<game id>&libTitle&libFile]   — the player's own ROM

import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/auth';
import {
  gzip, gunzip, sha256, getLocalSave, putLocalSave, listCloudSaves, uploadCloudSave, downloadCloudSave,
  openDb, getCardSync, getCloudCardMeta, downloadCloudCard, uploadCloudCard,
  getLibraryEntry, putLibraryEntry, getKeptRom, putKeptRom, putCloudLibraryEntry, MAX_KEPT_ROM,
  getOwnBios, putOwnBios, fetchSharedSave,
} from '../lib/saves';
import { identify, boxArtThumb, GAMEDB_CREDIT } from '../lib/gamedb';
import { track } from '../lib/track';
import { getConsole, hasRewind } from '../data/consoles';
import { storedZip } from '../lib/zip';
import { t, lang } from '../i18n';

const R2 = 'https://pub-44598954bf774754af38263b7890873b.r2.dev';
const LOADER_URL = `${R2}/emulatorjs/loader.js`;

const params = new URLSearchParams(window.location.search);

// On the TV in the 3D room (?tv=1): the room copies this page's canvas every frame, so keep the drawn picture
// around, and don't render at Retina size — a CRT shows 240 lines anyway
if (params.get('tv')) {
  // tv=2, phones: the page lies on the TV's glass and is looked at directly, so it stays sharper and shows nothing but the game
  if (params.get('tv') === '2') document.documentElement.classList.add('on-glass');
  const ratio = params.get('tv') === '2' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  Object.defineProperty(window, 'devicePixelRatio', { get: () => ratio });
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function patched(type, attrs) {
    return getContext.call(this, type, /webgl/.test(type) ? { ...attrs, preserveDrawingBuffer: true } : attrs);
  };
}
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
if (isMobile && !params.get('tv')) document.documentElement.classList.add('phone');
const consoleId = params.get('console');
// "Your own ROM" (?own=1): the player picks a file here; the game id comes from its name and size
const isOwn = params.get('own') === '1';
let ownFile = null;
let gameName = params.get('name') || 'Game';
let gameId = isOwn ? null : params.get('game');
const canSave = () => Boolean(consoleId && gameId);

// ---------- sign-in (shared with the site via Firebase's IndexedDB persistence) ----------

const authReady = new Promise(resolve => {
  const off = onAuthStateChanged(auth, () => { off(); resolve(); });
});
const currentUser = async () => { await authReady; return auth.currentUser; };

// ---------- helpers ----------

const emu = () => window.EJS_emulator;
const say = (text, ms = 4000) => emu()?.displayMessage(text, ms);
const when = (ms) => new Date(ms).toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

// Small JPEG of the current frame for the saves list (EmulatorJS 4.2.3 passes none to onSaveState)
function thumbnail() {
  const shot = new Promise(resolve => {
    try {
      emu().screenshot(async (blob) => {
        try {
          const bmp = await createImageBitmap(blob);
          const w = 320;
          const h = Math.round(bmp.height * (w / bmp.width));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
          canvas.toBlob(resolve, 'image/jpeg', 0.8);
        } catch { resolve(null); }
      }, 'canvas', 'png', 1);
    } catch { resolve(null); }
  });
  const timeout = new Promise(resolve => setTimeout(() => resolve(null), 8000));
  return Promise.race([shot, timeout]);
}

// ---------- save / load state ----------

async function saveState({ state }) {
  if (!canSave()) return say(t('Saving is not available here'));
  let savedLocally = false;
  try {
    const [gz, shot] = await Promise.all([gzip(state), thumbnail()]);
    const local = { state: gz, shot, savedAt: Date.now() };
    await putLocalSave(consoleId, gameId, local);
    savedLocally = true;

    const user = await currentUser();
    if (!user) return say(t('Saved on this device · sign in to sync across devices'));
    say(t('Saved · syncing to cloud…'), 10000);
    const cloud = await uploadCloudSave(user, consoleId, gameId, gz, shot);
    await putLocalSave(consoleId, gameId, { ...local, cloudId: cloud.id });
    say(t('Saved · synced to cloud'));
  } catch (err) {
    console.error('Save failed:', err);
    reportError('save-failed', `save: ${err?.message || err}`);
    const why = /storage full/i.test(err?.message) ? t('cloud storage is full — delete old saves on the game page')
      : /too many/i.test(err?.message) ? t('too many saves at once, try again in a minute') : t('cloud sync failed');
    say(savedLocally ? `${t('Saved on this device')} · ${why}` : t('Save failed'));
  }
}

// Load = the newest of this device's save and the cloud's latest
async function loadState() {
  if (!canSave()) return say(t('Loading is not available here'));
  say(t('Loading save…'), 10000);
  try {
    const local = await getLocalSave(consoleId, gameId);
    let pick = local ? { from: 'device', savedAt: local.savedAt } : null;

    const user = await currentUser();
    if (user) {
      try {
        const [latest] = await listCloudSaves(user, consoleId, gameId);
        const ts = latest && Date.parse(latest.savedAt);
        if (latest && latest.id !== local?.cloudId && (!pick || ts > pick.savedAt)) {
          pick = { from: 'cloud', id: latest.id, savedAt: ts };
        }
      } catch (err) {
        console.error('Cloud list failed:', err);
      }
    }
    if (!pick) return say(t('No saves yet — use Save State first'));

    const gz = pick.from === 'device' ? local.state : await downloadCloudSave(user, consoleId, gameId, pick.id);
    emu().gameManager.loadState(await gunzip(gz));
    say(t('Loaded save from {when}', { when: when(pick.savedAt) }));
  } catch (err) {
    console.error('Load failed:', err);
    reportError('save-failed', `load: ${err?.message || err}`);
    say(t('Could not load the save'));
  }
}

// A save picked on the game page — fetched while the ROM downloads, applied on start
async function fetchStartState(which) {
  // "Continue" from My games: the newest of this device's save and the cloud's latest; none → just start
  if (which === 'latest') {
    const local = await getLocalSave(consoleId, gameId);
    let best = local ? { from: 'device', savedAt: local.savedAt } : null;
    const user = await currentUser();
    if (user) {
      const [latest] = await listCloudSaves(user, consoleId, gameId).catch(() => []);
      const ts = latest && Date.parse(latest.savedAt);
      if (latest && latest.id !== local?.cloudId && (!best || ts > best.savedAt)) best = { from: 'cloud', id: latest.id, savedAt: ts };
    }
    if (!best) return { none: true };
    const gz = best.from === 'device' ? local.state : await downloadCloudSave(user, consoleId, gameId, best.id);
    return { bytes: await gunzip(gz), savedAt: best.savedAt };
  }
  if (which === 'local') {
    const local = await getLocalSave(consoleId, gameId);
    return local ? { bytes: await gunzip(local.state), savedAt: local.savedAt } : null;
  }
  if (!/^\d{13}$/.test(which)) return null;
  const user = await currentUser();
  if (!user) return null;
  return { bytes: await gunzip(await downloadCloudSave(user, consoleId, gameId, which)), savedAt: Number(which) };
}

const startParam = params.get('state');
const shareParam = params.get('share');
const startState = shareParam && canSave()
  // Someone's shared save: the game starts from their spot (it is never written over anything of this player's)
  ? fetchSharedSave(consoleId, gameId, shareParam)
    .then(async ({ state, savedAt }) => ({ bytes: await gunzip(state), savedAt, shared: true }))
    .catch(err => { console.error('Shared save failed:', err); return { expired: err.message === 'expired' }; })
  : startParam && canSave()
    ? fetchStartState(startParam).catch(err => { console.error('Start save failed:', err); return null; })
    : null;

// ---------- rewind & CRT filter ----------

const rewindOn = hasRewind(consoleId);
const CRT_SHADER = 'crt-easymode.glslp'; // one of EmulatorJS's built-in shaders: scanlines, slight glow, no curvature
const CRT_KEY = 'retrowave:crt'; // the player's choice, for every game: '1' on, '0' off

const crtActive = () => {
  const s = emu()?.allSettings?.shader;
  return Boolean(s) && s !== 'disabled';
};

function showCrtState() {
  const on = crtActive();
  const b = document.getElementById('mb-crt');
  if (b) b.classList.toggle('on', on);
  if (window.parent !== window) window.parent.postMessage({ type: 'retrowave:crt-state', on }, window.location.origin);
}

function applyShader(value) {
  emu().changeSettingOption('shader', value); // the EmulatorJS menu shows the same
  emu().menuOptionChanged('shader', value);   // applies it and keeps it in that game's settings
}

function toggleCrt() {
  if (!emu()?.started) return;
  const on = !crtActive();
  applyShader(on ? CRT_SHADER : 'disabled');
  try { localStorage.setItem(CRT_KEY, on ? '1' : '0'); } catch { /* private mode */ }
  say(on ? t('CRT filter on') : t('CRT filter off'), 2000);
  showCrtState();
}

// EmulatorJS snapshots the whole machine every 6 frames for rewind, which cost up to a third of the frame rate
// (measured on an Iris Plus 645: NES 41 fps, SNES 27-54). Every 25 frames is free there and still rewinds fine;
// on slower devices the watchdog makes it rarer, and in the end practically switches it off — speed comes first.
function keepRewindCheap() {
  const gm = emu()?.gameManager;
  if (!gm || !emu().rewindEnabled || emu().preGetSetting('rewind-granularity')) return; // the player chose a step
  const steps = [25, 60, 100000];
  gm.setRewindGranularity(steps.shift());
  let slow = 0;
  let last = null;
  const timer = setInterval(() => {
    const e = emu();
    if (exited || !steps.length) return clearInterval(timer);
    if (document.hidden || e.paused || e.isFastForward || e.isSlowMotion) { last = null; return; }
    const now = { frame: gm.getFrameNum(), t: performance.now() };
    if (last) {
      const fps = (now.frame - last.frame) / (now.t - last.t) * 1000;
      slow = fps > 5 && fps < 48 ? slow + 1 : 0; // PAL games run at 50
      if (slow >= 2) { gm.setRewindGranularity(steps.shift()); slow = 0; }
    }
    last = now;
  }, 2000);
}

let crtAndRewindReady = false;
function setUpCrtAndRewind() {
  if (crtAndRewindReady) return; // once per page, even if the game restarts
  crtAndRewindReady = true;
  let wanted = null;
  try { wanted = localStorage.getItem(CRT_KEY); } catch { /* private mode */ }
  if (wanted === '1' && !crtActive()) applyShader(CRT_SHADER);
  showCrtState();

  // Desktop: the site's own CRT button sits outside the iframe
  window.addEventListener('message', (e) => {
    if (e.origin === window.location.origin && e.data?.type === 'retrowave:crt') toggleCrt();
  });

  if (!rewindOn) return;
  keepRewindCheap();
  // Hold Backspace to rewind (EmulatorJS has the feature but no key for it)
  const hold = (down) => (e) => {
    if (e.key !== 'Backspace' || e.target?.closest?.('input, textarea, [contenteditable]')) return;
    e.preventDefault();
    if (e.repeat) return;
    try { emu().gameManager.functions.toggleRewind(down ? 1 : 0); } catch { /* not running */ }
  };
  document.addEventListener('keydown', hold(true));
  document.addEventListener('keyup', hold(false));
  window.addEventListener('blur', () => { try { emu().gameManager.functions.toggleRewind(0); } catch { /* */ } });
}

// ---------- phones ----------

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
let hintTimer = null;

function showHint(text, ms = 6000) {
  const el = document.getElementById('hint');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => el.classList.add('hidden'), ms);
  el.onclick = () => el.classList.add('hidden');
}

// Exit / Save State / Load State always one tap away (EmulatorJS keeps them inside its menu)
function setUpMobileBar() {
  const bar = document.getElementById('mobile-bar');
  bar.querySelectorAll('[data-i18n-label]').forEach((b) => {
    b.title = t(b.dataset.i18nLabel);
    b.setAttribute('aria-label', t(b.dataset.i18nLabel));
  });
  document.getElementById('mb-save').onclick = () => emu().elements.bottomBar.saveState[0].click();
  document.getElementById('mb-load').onclick = () => emu().elements.bottomBar.loadState[0].click();
  document.getElementById('mb-crt').onclick = toggleCrt;
  document.getElementById('mb-exit').onclick = () => {
    flushInGameSaves(); // memory card first — then leave
    setTimeout(() => { window.location.href = params.get('returnUrl') || '/'; }, 400);
  };
  bar.classList.remove('hidden');
  document.body.classList.add('has-mobile-bar');
}

function mobileHints() {
  // Landscape gives the game the whole height and puts the buttons at the sides
  const portrait = window.matchMedia('(orientation: portrait)');
  try {
    if (portrait.matches && !sessionStorage.getItem('retrowave:rotate-hint')) {
      sessionStorage.setItem('retrowave:rotate-hint', '1');
      showHint(t('Turn your phone sideways for a bigger picture'));
      portrait.addEventListener('change', () => document.getElementById('hint').classList.add('hidden'), { once: true });
      return;
    }
    // Safari on iPhone can't go full screen for games — a Home Screen app can
    if (isIOS && !isStandalone && !localStorage.getItem('retrowave:a2hs-hint')) {
      localStorage.setItem('retrowave:a2hs-hint', '1');
      showHint(t('Tip: Share → Add to Home Screen, and RetroWave opens full screen like an app'), 9000);
    }
  } catch { /* private mode */ }
}

async function onGameStart() {
  setUpCrtAndRewind();
  if (isMobile && !params.get('tv')) {
    setUpMobileBar();
    mobileHints();
  }
  // Stats: which game — but never anything about an unrecognised file of the player's
  track('play', {
    console: consoleId,
    game: !isOwn || recognised ? gameId : null,
    source: !isOwn ? 'catalog' : recognised ? 'recognised' : 'own',
    ...(isOwn && recognised ? { title: recognised.title } : {}),
  });
  if (isOwn) rememberGame().catch(err => console.error('My games:', err));
  else if (canSave()) rememberLibraryGame().catch(err => console.error('My games:', err));
  // A shared save carries the sharer's in-game save (cartridge RAM) inside it — this session must not sync
  // that over the player's own memory card, so it doesn't touch the card at all
  if (canSave() && shareParam) emu().on('exit', () => { exited = true; });
  if (canSave() && !shareParam) {
    emu().on('saveSaveFiles', onCardFlushed);
    emu().on('exit', () => { exited = true; }); // EmulatorJS flushes and unmounts on exit/unload
    // On failure cardReady stays false: flushes are ignored, so the stored card is never overwritten
    reconcileCard().catch(err => console.error('Memory card start-up failed:', err));
  }
  if (!startState) return;
  const picked = await startState;
  if (picked?.none) return; // nothing saved yet — a fresh start is right
  if (picked?.expired) return say(t('That shared save has expired — starting fresh'), 6000);
  if (!picked?.bytes) return say(t('Could not load that save — starting fresh'));
  setTimeout(() => {
    emu().gameManager.loadState(picked.bytes);
    say(picked.shared
      ? t('Playing from a shared save ({when})', { when: picked.savedAt ? when(picked.savedAt) : '—' })
      : t('Continuing from {when}', { when: when(picked.savedAt) }));
  }, 10);
}

// ---------- in-game saves (memory cards / SRAM) ----------
// The core keeps its card as a file in EmulatorJS's IDBFS mount (/data/saves/<core>/<rom>.srm),
// but that mount can't be trusted: its autoPersist never fires in this build, and on page unload
// EmulatorJS flushes and then unmounts it, so any sync started there wipes the stored copy
// (both found 12.12). So the card lives in OUR IndexedDB record (`retrowave/cards`, per game):
//   card — the bytes; localHash/localChangedAt — when they last changed here;
//   syncedHash — the card this device and the cloud last agreed on; blankHash — the core's empty card.
// On start the chosen card (this device's or the cloud's, newer wins) is put into the running core
// the way EmulatorJS's own "Load Save Files" button does. After that every flush is stored and,
// signed in, uploaded.

let db = null;           // kept open so a flush during page unload can start its write at once
let cardRec = {};
let cardReady = false;   // until the start-up card is in place, flushes carry the core's empty card
let cardWork = Promise.resolve();
const cardKey = () => `${consoleId}/${gameId}`;

function saveCardRec() {
  return new Promise((resolve, reject) => {
    const txn = db.transaction('cards', 'readwrite');
    txn.objectStore('cards').put(cardRec, cardKey());
    txn.oncomplete = resolve;
    txn.onerror = () => reject(txn.error);
  });
}

const sameBytes = (a, b) => a && b && a.length === b.length && a.every((v, i) => v === b[i]);

// Same steps as EmulatorJS's own "Load Save Files" button
function writeCard(bytes) {
  const gm = emu().gameManager;
  const path = gm.getSaveFilePath();
  let dir = '';
  for (const part of path.split('/').slice(0, -1).filter(Boolean)) {
    dir += `/${part}`;
    if (!gm.FS.analyzePath(dir).exists) gm.FS.mkdir(dir);
  }
  if (gm.FS.analyzePath(path).exists) gm.FS.unlink(path);
  gm.FS.writeFile(path, bytes);
  gm.loadSaveFiles();
}

async function pushCard(user, bytes, hash) {
  await uploadCloudCard(user, consoleId, gameId, await gzip(bytes), hash);
  cardRec.syncedHash = hash;
  await saveCardRec();
}

async function reconcileCard() {
  db = await openDb();
  cardRec = (await getCardSync(consoleId, gameId)) || {};

  // The game has only just booted, so whatever the core holds now is its empty card
  const blank = emu().gameManager.getSaveFile();
  if (blank) cardRec.blankHash = await sha256(blank);

  let local = cardRec.card ? { bytes: cardRec.card, hash: cardRec.localHash || await sha256(cardRec.card) } : null;
  if (local?.hash === cardRec.blankHash) local = null;

  let chosen = local;
  let user = await currentUser();
  if (user) {
    try {
      const cloud = await getCloudCardMeta(user, consoleId, gameId);
      if (cloud && cloud.hash !== local?.hash) {
        const localChanged = Boolean(local) && local.hash !== cardRec.syncedHash;
        const cloudChanged = cloud.hash !== cardRec.syncedHash;
        const cloudWins = !localChanged || (cloudChanged && Date.parse(cloud.updatedAt) > (cardRec.localChangedAt || 0));
        if (cloudWins) {
          const bytes = await downloadCloudCard(user, consoleId, gameId, cloud.hash);
          if (local) cardRec.replaced = local.bytes; // the card we overwrite, just in case
          chosen = { bytes, hash: cloud.hash, changedAt: Date.parse(cloud.updatedAt), synced: true, fromCloud: cloud.updatedAt };
        }
      } else if (cloud) {
        cardRec.syncedHash = cloud.hash;
      }
    } catch (err) {
      // Offline or the API is down: play with this device's card; it goes up on the next start
      console.error('Cloud memory card unavailable:', err);
      chosen = local;
      user = null;
    }
  }

  if (chosen) {
    writeCard(chosen.bytes);
    cardRec = {
      ...cardRec,
      card: chosen.bytes,
      localHash: chosen.hash,
      localChangedAt: chosen.changedAt ?? cardRec.localChangedAt ?? Date.now(),
      ...(chosen.synced ? { syncedHash: chosen.hash } : {}),
    };
  }
  await saveCardRec();
  cardReady = true;
  if (chosen?.fromCloud) say(t('Memory card synced from the cloud ({when})', { when: when(chosen.fromCloud) }));

  // A change made here while signed out or offline goes up now
  if (user && chosen && !chosen.synced && chosen.hash !== cardRec.syncedHash) await pushCard(user, chosen.bytes, chosen.hash);
}

// EmulatorJS event after every flush of in-game saves (1-minute timer, page hidden, exit/unload)
function onCardFlushed(bytes) {
  if (!cardReady || !bytes || sameBytes(bytes, cardRec.card)) return;
  const card = bytes.slice();
  cardRec = { ...cardRec, card, localHash: null, localChangedAt: Date.now() };
  const stored = saveCardRec(); // starts synchronously — survives an unload better than anything awaited

  cardWork = cardWork.then(async () => {
    await stored;
    const hash = await sha256(card);
    if (cardRec.card !== card) return; // a newer flush took over
    cardRec.localHash = hash;
    await saveCardRec();
    const user = auth.currentUser;
    if (user && hash !== cardRec.blankHash && hash !== cardRec.syncedHash) await pushCard(user, card, hash);
  }).catch(err => console.error('Memory card save failed:', err));
}

// Flush when the page is hidden, not only on the 1-minute timer (not after exit: the file system is gone)
let exited = false;
function flushInGameSaves() {
  try { if (emu()?.started && !exited) emu().gameManager.saveSaveFiles(); } catch (err) { console.error(err); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushInGameSaves(); });
window.addEventListener('pagehide', flushInGameSaves);

// ---------- EmulatorJS ----------

// One core runs several Sega machines, and EmulatorJS picks the on-screen buttons by core: all of them got the
// Master System's two buttons and no Start, so on a phone a Genesis game couldn't be started
const PAD = { genesis: 'segaMD', segacd: 'segaCD', '32x': 'sega32x', gg: 'segaGG' };

function configureEmulator() {
  const core = params.get('core') || 'fceumm';
  Object.assign(window, {
    EJS_player: '#game',
    EJS_core: core,
    EJS_gameUrl: ownFile || params.get('rom') || '',
    EJS_gameName: gameName,
    EJS_color: '#1a4a7a',
    // The site's language; never the browser's own (EmulatorJS has no Ukrainian file of its own)
    EJS_language: lang === 'uk' ? 'uk-UA' : 'en-US', // uk-UA.json on R2: our partial translation (design/emulatorjs)
    EJS_disableAutoLang: false,
    EJS_startOnLoaded: true,
    EJS_pathtodata: `${R2}/emulatorjs/`, // EmulatorJS 4.2.3 hosted on R2
    // EmulatorJS's own cache (IndexedDB): cores, BIOS and library ROMs under 50 MB, so a second start skips
    // the download (a HEAD request checks the size first). Big PS1 images stay out — iOS Safari's storage quota
    // broke them. Own ROMs: off, "My games" already keeps them. Save states never use it (src/lib/saves.js).
    EJS_disableDatabases: isOwn,
    EJS_CacheLimit: 50 * 1024 * 1024, // (sic — the loader reads EJS_CacheLimit)
    EJS_defaultOptions: {
      'save-save-interval': '60',
      ...(core === 'pcsx_rearmed' ? { pcsx_rearmed_aspect_ratio: '16:9' } : {}),
    },
    // Multi-threaded cores (PSP/PPSSPP) — needs this page cross-origin isolated (public/_headers)
    EJS_threads: Boolean(getConsole(consoleId)?.threads),
    ...(PAD[consoleId] ? { EJS_controlScheme: PAD[consoleId] } : {}),
    EJS_onSaveState: saveState,
    EJS_onLoadState: loadState,
    EJS_onGameStart: onGameStart,
  });
  if (ownBiosUrl) window.EJS_biosUrl = ownBiosUrl; // the player's own BIOS, zipped under the names the core expects
  else if (params.get('bios')) window.EJS_biosUrl = params.get('bios');
  if (params.get('returnUrl')) window.EJS_ExitLink = params.get('returnUrl');
}

function loadEmulatorScript() {
  const s = document.createElement('script');
  s.src = LOADER_URL;
  document.body.appendChild(s);
}

// Static texts of emulator.html (data-i18n="English text")
document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });

const overlay = document.getElementById('tap-overlay');

function startEmulator() {
  catchStartErrors();
  configureEmulator();
  loadEmulatorScript();
  // Still loading after 3 minutes → report where it got stuck (download %, core, …)
  setTimeout(() => {
    const e = emu();
    if (unloading || e?.started || e?.failedToStart) return;
    const stage = document.querySelector('.ejs_loading_text')?.innerText || (e ? 'emulator created' : 'loader not run');
    reportError('timeout', `not started after 3 min: ${stage}${document.hidden ? ' (tab hidden)' : ''}`);
  }, 180000);
}

// ---------- error reports (R8.2) ----------
// Anonymous, via the stats endpoint. At most 5 per page, no repeats, and the player's own file name is cut out.

let reportsLeft = 5;
let unloading = false;
const reported = new Set();
window.addEventListener('pagehide', () => { unloading = true; });
window.addEventListener('beforeunload', () => { unloading = true; });

function reportError(kind, message) {
  let text = String(message ?? '').trim() || '(no message)';
  if (ownFile?.name) text = text.split(ownFile.name).join('<file>');
  text = text.slice(0, 300);
  if (!reportsLeft || reported.has(kind + text)) return;
  reportsLeft--;
  reported.add(kind + text);
  track('error', {
    kind,
    message: text,
    console: consoleId,
    game: gameId && (!isOwn || recognised) ? gameId : null,
    source: !isOwn ? 'catalog' : recognised ? 'recognised' : 'own',
    core: params.get('core'),
  });
}

// EmulatorJS reports every failed start (network, core, "Failed to start game", old GPU driver…) through
// startGameError — patch it as the class is defined, before the loader creates the emulator
function catchStartErrors() {
  let EmulatorJSClass = window.EmulatorJS;
  Object.defineProperty(window, 'EmulatorJS', {
    configurable: true,
    get: () => EmulatorJSClass,
    set(cls) {
      const original = cls?.prototype?.startGameError;
      if (original && !original.reported) {
        cls.prototype.startGameError = function startGameError(message) {
          reportError('start-failed', message);
          return original.call(this, message);
        };
        cls.prototype.startGameError.reported = true;
      }
      // Rewind is "Rewind Enabled" in EmulatorJS's settings, read once as the emulator is created. Its default
      // only counts for a game never played before, so answer it here: on, unless the player turned it off.
      const preGet = cls?.prototype?.preGetSetting;
      if (preGet && !preGet.patched) {
        cls.prototype.preGetSetting = function preGetSetting(name) {
          const value = preGet.call(this, name);
          return name === 'rewindEnabled' && value == null && rewindOn ? 'enabled' : value;
        };
        cls.prototype.preGetSetting.patched = true;
      }
      EmulatorJSClass = cls;
    },
  });
}

const NOISE = /Wake Lock|ResizeObserver|NotAllowedError|AbortError|play\(\) request/i;
window.addEventListener('error', (e) => {
  if (unloading || exited || NOISE.test(e.message || '')) return;
  const where = e.filename ? ` @ ${e.filename.split(/[?#]/)[0].split('/').pop()}:${e.lineno}` : '';
  reportError('js-error', `${e.message || e.error?.name || 'error'}${where}`);
});
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  const text = r?.message || (r?.errno ? `ErrnoError ${r.errno}` : String(r));
  if (unloading || exited || NOISE.test(text) || NOISE.test(r?.name || '')) return;
  reportError('js-error', `unhandled: ${text}`);
});

// Mobile waits for a tap (unlocks iOS audio) before loading EmulatorJS; desktop starts at once
function tapToPlay() {
  document.getElementById('overlay-title').textContent = gameName;
  if (!isMobile || params.get('tv')) {
    overlay.classList.add('hidden');
    startEmulator();
    return;
  }
  overlay.classList.remove('hidden');
  overlay.addEventListener('click', () => {
    overlay.classList.add('hidden');
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
      ctx.resume().then(() => ctx.close());
    }
    startEmulator();
  }, { once: true });
}

// ---------- your own ROM ----------

// Unrecognised files: same file name + size on any device → same id, so saves still follow it
function ownGameId(file) {
  const base = file.name.replace(/\.[^.]+$/, '');
  const slug = base.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'rom';
  return `own-${slug}-${file.size.toString(36)}`;
}

let recognised = null; // { id, name, title, tags, year, cover } from the game database

// Recognised → database id ("db-<crc>"), so a renamed file or another good dump finds the same saves
async function adoptFile(file) {
  recognised = await Promise.race([
    identify(file, consoleId).catch(err => { console.error('Recognising failed:', err); return null; }),
    new Promise(resolve => setTimeout(() => resolve(null), 15000)),
  ]);
  ownFile = file;
  gameId = recognised?.id || ownGameId(file);
  gameName = recognised ? recognised.title : file.name.replace(/\.[^.]+$/, '');
  document.title = `${gameName} — RetroWave`;
  if (window.parent !== window) window.parent.postMessage({ type: 'retrowave:title', title: gameName }, window.location.origin);
}

// "My games": metadata on this device + in the cloud; small ROMs kept here so Continue is one click
async function rememberGame() {
  const existing = await getLibraryEntry(consoleId, gameId);
  const entry = {
    ...(existing || {}),
    consoleId,
    gameId,
    title: gameName,
    tags: recognised?.tags || existing?.tags || '',
    year: recognised?.year ?? existing?.year ?? null,
    cover: recognised?.cover || existing?.cover || null,
    fileName: ownFile.name,
    size: ownFile.size,
    recognized: Boolean(recognised) || Boolean(existing?.recognized),
    lastPlayed: Date.now(),
  };
  if (ownFile.size <= MAX_KEPT_ROM && !existing?.hasRom) {
    try {
      await putKeptRom(consoleId, gameId, ownFile);
      entry.hasRom = true;
    } catch (err) {
      console.error('Keeping the ROM on this device failed (storage full?):', err);
    }
  }
  if (entry.cover && !entry.coverThumb) entry.coverThumb = await boxArtThumb(entry.cover);
  await putLibraryEntry(entry);
  const user = await currentUser();
  if (user) await putCloudLibraryEntry(user, entry);
}

// Library games go to "My games" too (as recently played) — Continue then resumes from the newest save
async function rememberLibraryGame() {
  const entry = { consoleId, gameId, title: gameName, catalog: true, lastPlayed: Date.now() };
  await putLibraryEntry({ ...(await getLibraryEntry(consoleId, gameId)), ...entry });
  const user = await currentUser();
  if (user) await putCloudLibraryEntry(user, entry);
}

// ---------- bring your own BIOS (Sega CD, Saturn, 3DO) ----------
// Kept in IndexedDB on this device only — never uploaded. Handed to EmulatorJS as a zip so it gets the right name.

const ownBiosSpec = getConsole(consoleId)?.ownBios || null;
let ownBiosUrl = null;

async function prepareOwnBios() {
  if (!ownBiosSpec) return true;
  const rec = await getOwnBios(consoleId).catch(() => null);
  if (!rec) return false;
  const lower = rec.name.toLowerCase();
  const names = ownBiosSpec.known?.includes(lower) ? [lower] : ownBiosSpec.files;
  const bytes = new Uint8Array(await rec.data.arrayBuffer());
  ownBiosUrl = URL.createObjectURL(new Blob([storedZip(names.map(n => [n, bytes]))], { type: 'application/zip' }));
  return true;
}

async function showBiosStatus() {
  const box = document.getElementById('own-bios');
  const statusEl = document.getElementById('own-bios-status');
  const pick = document.getElementById('own-pick');
  box.classList.remove('hidden');
  const rec = await getOwnBios(consoleId).catch(() => null);
  const kb = (n) => t('{n} KB', { n: Math.round(n / 1024) });
  if (rec) {
    statusEl.innerHTML = '';
    const ok = document.createElement('span');
    ok.className = rec.size === ownBiosSpec.size ? 'ok' : 'warn';
    ok.textContent = `✓ ${ownBiosSpec.label}: ${rec.name} (${kb(rec.size)})${rec.size === ownBiosSpec.size ? '' : ` — ${t('usually {size}', { size: kb(ownBiosSpec.size) })}`}`;
    statusEl.append(ok, document.createElement('br'), t('Kept on this device only.'));
    pick.classList.remove('disabled');
  } else {
    statusEl.textContent = t('This console also needs its {bios} ({file}, {size}). Pick your own dump once — it stays on this device and is never uploaded.', { bios: ownBiosSpec.label, file: ownBiosSpec.files[0], size: kb(ownBiosSpec.size) });
    pick.classList.add('disabled');
  }
  return Boolean(rec);
}

function wireBiosPicker() {
  const input = document.getElementById('own-bios-file');
  const error = document.getElementById('own-error');
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      error.textContent = t('{file} is too big for a BIOS ({mb} MB)', { file: file.name, mb: Math.round(file.size / 1048576) });
      return;
    }
    error.textContent = '';
    await putOwnBios(consoleId, { name: file.name, size: file.size, data: file, savedAt: Date.now() });
    await showBiosStatus();
  });
}

function pickOwnRom(hint) {
  const panel = document.getElementById('own-overlay');
  const input = document.getElementById('own-file');
  const error = document.getElementById('own-error');
  const status = document.getElementById('own-status');
  // .cue alone can't play (it only points at .bin tracks) — a .chd/.pbp or a .zip of both does
  const exts = (params.get('exts') || '').split(',').filter(e => e && e !== '.cue');
  document.getElementById('own-console').textContent = params.get('consoleName') || '';
  document.getElementById('own-exts').textContent = exts.join('  ');
  const credit = document.getElementById('own-credit');
  credit.href = GAMEDB_CREDIT.url;
  credit.textContent = `${GAMEDB_CREDIT.name} (${GAMEDB_CREDIT.license})`;
  if (hint) {
    document.getElementById('own-title').textContent = hint.title;
    status.textContent = hint.text;
  }
  input.accept = exts.join(',');
  overlay.classList.add('hidden');
  panel.classList.remove('hidden');
  if (getConsole(consoleId)?.threads && !window.crossOriginIsolated) {
    // Without isolation there's no SharedArrayBuffer, and the core can't start — say why instead of failing later
    document.getElementById('own-pick').classList.add('disabled');
    error.textContent = t("{console} needs Chrome, Edge or Firefox on a computer or Android — Safari (and every browser on iPhone and iPad) can't run its emulator yet.", { console: getConsole(consoleId).shortName });
    reportError('start-failed', 'threads core: page not cross-origin isolated');
    return;
  }
  if (ownBiosSpec) {
    wireBiosPicker();
    showBiosStatus();
  }

  let busy = false;
  const take = async (file) => {
    if (!file || busy) return;
    const ext = (file.name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
    if (exts.length && !exts.includes(ext)) {
      error.textContent = t('{file} — this console takes {exts}', { file: file.name, exts: exts.join(' ') });
      return;
    }
    if (ownBiosSpec && !(await prepareOwnBios())) {
      error.textContent = t('Pick the {bios} first', { bios: ownBiosSpec.label });
      return;
    }
    busy = true;
    error.textContent = '';
    status.textContent = t('Recognising the game…');
    await adoptFile(file);
    status.textContent = recognised ? `${recognised.title}${recognised.year ? ` (${recognised.year})` : ''}` : '';
    panel.classList.add('hidden');
    tapToPlay();
  };

  input.addEventListener('change', () => take(input.files[0]));
  panel.addEventListener('dragover', (e) => { e.preventDefault(); panel.classList.add('dragging'); });
  panel.addEventListener('dragleave', () => panel.classList.remove('dragging'));
  panel.addEventListener('drop', (e) => {
    e.preventDefault();
    panel.classList.remove('dragging');
    take(e.dataTransfer.files[0]);
  });
}

// Continue from "My games" (?lib=<game id>): the kept ROM if this device has it, else ask for the file again
async function continueFromLibrary(libId) {
  const entry = await getLibraryEntry(consoleId, libId).catch(() => null);
  const rom = entry?.hasRom ? await getKeptRom(consoleId, libId).catch(() => null) : null;
  if (entry && rom && await prepareOwnBios()) {
    ownFile = new File([rom], entry.fileName || 'rom', { type: rom.type });
    gameId = libId;
    gameName = entry.title;
    recognised = entry.recognized ? { id: libId, title: entry.title, tags: entry.tags, year: entry.year, cover: entry.cover } : null;
    document.title = `${gameName} — RetroWave`;
    tapToPlay();
    return;
  }
  const title = entry?.title || params.get('libTitle') || t('your game');
  const fileName = entry?.fileName || params.get('libFile');
  pickOwnRom({
    title: t('Continue {title}', { title }),
    text: fileName ? t("Pick “{file}” — it isn't kept on this device", { file: fileName }) : t("Pick the game's file — it isn't kept on this device"),
  });
}

if (isOwn && params.get('lib')) continueFromLibrary(params.get('lib'));
else if (isOwn) pickOwnRom();
else tapToPlay();
