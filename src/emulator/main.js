// The player page (emulator.html): configures EmulatorJS and owns save states.
// Runs in an iframe on desktop and as a full page on mobile — either way it is the
// site's own origin, so it sees the same Firebase sign-in and the same IndexedDB.
//
// URL: ?core&rom&name&bios&returnUrl&console&game[&state=local|<cloud save id>]

import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { app } from '../firebase';
import {
  gzip, gunzip, getLocalSave, putLocalSave, listCloudSaves, uploadCloudSave, downloadCloudSave,
} from '../lib/saves';

const R2 = 'https://pub-44598954bf774754af38263b7890873b.r2.dev';
const LOADER_URL = `${R2}/emulatorjs/loader.js`;

const params = new URLSearchParams(window.location.search);
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const gameName = params.get('name') || 'Game';
const consoleId = params.get('console');
const gameId = params.get('game');
const canSave = Boolean(consoleId && gameId);

// ---------- sign-in (shared with the site via Firebase's IndexedDB persistence) ----------

const auth = getAuth(app);
const authReady = new Promise(resolve => {
  const off = onAuthStateChanged(auth, () => { off(); resolve(); });
});
const currentUser = async () => { await authReady; return auth.currentUser; };

// ---------- helpers ----------

const emu = () => window.EJS_emulator;
const say = (text, ms = 4000) => emu()?.displayMessage(text, ms);
const when = (t) => new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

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
  if (!canSave) return say('Saving is not available here');
  let savedLocally = false;
  try {
    const [gz, shot] = await Promise.all([gzip(state), thumbnail()]);
    const local = { state: gz, shot, savedAt: Date.now() };
    await putLocalSave(consoleId, gameId, local);
    savedLocally = true;

    const user = await currentUser();
    if (!user) return say('Saved on this device · sign in to sync across devices');
    say('Saved · syncing to cloud…', 10000);
    const cloud = await uploadCloudSave(user, consoleId, gameId, gz, shot);
    await putLocalSave(consoleId, gameId, { ...local, cloudId: cloud.id });
    say('Saved · synced to cloud');
  } catch (err) {
    console.error('Save failed:', err);
    say(savedLocally ? 'Saved on this device · cloud sync failed' : 'Save failed');
  }
}

// Load = the newest of this device's save and the cloud's latest
async function loadState() {
  if (!canSave) return say('Loading is not available here');
  say('Loading save…', 10000);
  try {
    const local = await getLocalSave(consoleId, gameId);
    let pick = local ? { from: 'device', savedAt: local.savedAt } : null;

    const user = await currentUser();
    if (user) {
      try {
        const [latest] = await listCloudSaves(user, consoleId, gameId);
        const t = latest && Date.parse(latest.savedAt);
        if (latest && latest.id !== local?.cloudId && (!pick || t > pick.savedAt)) {
          pick = { from: 'cloud', id: latest.id, savedAt: t };
        }
      } catch (err) {
        console.error('Cloud list failed:', err);
      }
    }
    if (!pick) return say('No saves yet — use Save State first');

    const gz = pick.from === 'device' ? local.state : await downloadCloudSave(user, consoleId, gameId, pick.id);
    emu().gameManager.loadState(await gunzip(gz));
    say(`Loaded save from ${when(pick.savedAt)}`);
  } catch (err) {
    console.error('Load failed:', err);
    say('Could not load the save');
  }
}

// A save picked on the game page — fetched while the ROM downloads, applied on start
async function fetchStartState(which) {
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
const startState = startParam && canSave
  ? fetchStartState(startParam).catch(err => { console.error('Start save failed:', err); return null; })
  : null;

async function onGameStart() {
  if (!startState) return;
  const picked = await startState;
  if (!picked) return say('Could not load that save — starting fresh');
  setTimeout(() => {
    emu().gameManager.loadState(picked.bytes);
    say(`Continuing from ${when(picked.savedAt)}`);
  }, 10);
}

// In-game saves (memory cards, SRAM) live in EmulatorJS's own IndexedDB file system.
// Flush them when the page is hidden, not only on its 1-minute timer.
function flushInGameSaves() {
  try { if (emu()?.started) emu().gameManager.saveSaveFiles(); } catch (err) { console.error(err); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushInGameSaves(); });
window.addEventListener('pagehide', flushInGameSaves);

// ---------- EmulatorJS ----------

function configureEmulator() {
  const core = params.get('core') || 'fceumm';
  Object.assign(window, {
    EJS_player: '#game',
    EJS_core: core,
    EJS_gameUrl: params.get('rom') || '',
    EJS_gameName: gameName,
    EJS_color: '#1a4a7a',
    // English UI like the site; no fetch of the browser's language file (uk.json isn't on R2)
    EJS_language: 'en-US',
    EJS_disableAutoLang: false,
    EJS_startOnLoaded: true,
    EJS_pathtodata: `${R2}/emulatorjs/`, // EmulatorJS 4.2.3 hosted on R2
    // ROM/BIOS/core cache stays off — iOS Safari rejects large ROMs (>50MB quota).
    // Save states don't use it: they go to our own IndexedDB store (src/lib/saves.js).
    EJS_disableDatabases: true,
    EJS_defaultOptions: {
      'save-save-interval': '60',
      ...(core === 'pcsx_rearmed' ? { pcsx_rearmed_aspect_ratio: '16:9' } : {}),
    },
    EJS_onSaveState: saveState,
    EJS_onLoadState: loadState,
    EJS_onGameStart: onGameStart,
  });
  if (params.get('bios')) window.EJS_biosUrl = params.get('bios');
  if (params.get('returnUrl')) window.EJS_ExitLink = params.get('returnUrl');
}

function loadEmulatorScript() {
  const s = document.createElement('script');
  s.src = LOADER_URL;
  document.body.appendChild(s);
}

document.getElementById('overlay-title').textContent = gameName;
const overlay = document.getElementById('tap-overlay');

if (isMobile) {
  // Mobile: wait for a tap to unlock AudioContext, THEN load EmulatorJS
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
    configureEmulator();
    loadEmulatorScript();
  });
} else {
  overlay.classList.add('hidden');
  configureEmulator();
  loadEmulatorScript();
}
