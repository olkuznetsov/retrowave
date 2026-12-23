import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getConsole, getGamesForConsole } from '../data/consoles';
import { formatSize } from '../lib/download';
import * as sound from '../room/sound';
import { t, count, describe, lang } from '../i18n';
import TouchPad from '../room/TouchPad';
import styles from './RoomPage.module.css';

const CONSOLES = ['nes', 'snes', 'genesis', 'ps1', 'gb', 'gbc', 'gba'];
const TOUCH = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
// A phone held upright: the TV in the upper half, room for thumbs below. On its side: the TV between the thumbs
const playView = () => (!TOUCH ? 'play' : window.innerHeight > window.innerWidth ? 'hand' : 'side');
const HUES = [[0.93, 0.075], [0.5, 0.9], [0.03, 0.55], [0.76, 0.48], [0.35, 0.13]]; // pairs for the two neon tubes

const playerUrl = (consoleData, game) => `/emulator.html?${new URLSearchParams({
  core: consoleData.core, console: consoleData.id, rom: game.rom, name: game.title, game: game.id, tv: TOUCH ? '2' : '1',
  ...(consoleData.bios ? { bios: `${import.meta.env.VITE_R2_PUBLIC_URL || ''}/bios/${consoleData.bios}` } : {}),
})}`;

export default function RoomPage() {
  const navigate = useNavigate();
  const canvas = useRef(null); const frame = useRef(null); const room = useRef(null); const label = useRef(null);
  const [progress, setProgress] = useState(0); const [ready, setReady] = useState(false); const [failed, setFailed] = useState(null);
  const [hover, setHover] = useState(null); const [picked, setPicked] = useState(null); const [playing, setPlaying] = useState(null);
  const [loadingText, setLoadingText] = useState(null); const [lamp, setLamp] = useState(true); const [neon, setNeon] = useState(0); const [rain, setRain] = useState(false); const [view, setView] = useState(0); const [arcade, setArcade] = useState(false); const [keys, setKeys] = useState(false);
  const [lite, setLite] = useState(() => { try { return localStorage.getItem('retrowave:room-lite') === '1'; } catch { return false; } }); const [hint, setHint] = useState(true); const [asleep, setAsleep] = useState(false); const [fps, setFps] = useState(null);
  const live = useRef({}); // the latest state for handlers that outlive a render
  useEffect(() => { Object.assign(live.current, { playing, picked, view, arcade }); });

  const back = useCallback(() => { setPicked(null); room.current?.fly('sofa'); }, []);
  const stop = useCallback(() => { room.current?.setSource(null); sound.duckRain(false); setPlaying(null); setLoadingText(null); room.current?.fly('sofa'); }, []);
  // Keys belong to the game: EmulatorJS listens on its own element, so that is what must have the focus — not just the frame
  const focusGame = useCallback(() => { const w = frame.current?.contentWindow; w?.focus(); w?.EJS_emulator?.elements?.parent?.focus(); }, []);
  const nextView = useCallback(() => { const order = TOUCH ? [playView(), 'sofa'] : ['play', 'tv', 'cinema', 'sofa']; const n = (live.current.view + 1) % order.length; setView(n); room.current?.fly(order[n]); focusGame(); }, [focusGame]);

  const pick = useCallback((name) => {
    const r = room.current; if (!r) return; setHint(false);
    if (name === 'cat') { r.purr(6); sound.purr(5); if (!live.current.playing) { r.fly('cat'); setPicked(null); clearTimeout(live.current.catT); live.current.catT = setTimeout(() => { if (!live.current.picked && !live.current.playing) r.fly('sofa'); }, 6500); } return; }
    if (name === 'lamp') { setLamp((v) => !v); return; }
    if (name === 'neon') { setNeon((v) => (v + 1) % HUES.length); sound.click(); return; }
    if (live.current.playing) { if (name === 'tv') nextView(); return; }
    if (live.current.arcade) return;
    if (CONSOLES.includes(name)) { sound.click(); setPicked(name); r.fly(name); return; }
    if (name === 'tv') { setPicked(null); r.fly('tv'); return; }
    if (name === 'arcade') { setPicked(null); r.fly('arcade'); sound.beep(990, 0.07); setTimeout(() => sound.beep(1320, 0.25), 80); setArcade(true); return; }
    if (name === 'window') { setPicked(null); r.fly('window'); sound.setRain(true); setRain(true); return; }
    if (name === 'lava') { setPicked(null); r.fly('lava', { k: 1.6 }); return; }
    back();
  }, [back, nextView]);
  // The phone took the graphics away (too much for its memory): the game goes on in the plain player, not on a black page
  const lostRef = useRef(null);
  useEffect(() => { lostRef.current = () => { const p = live.current.playing; if (p) navigate(`/play/${p.consoleId}/${p.game.id}`, { replace: true }); else setFailed(new Error('context lost')); }; }, [navigate]);
  const pickRef = useRef(null);
  useEffect(() => { pickRef.current = pick; }, [pick]);

  useEffect(() => {
    let dead = false; let r = null; document.title = `${t('3D room')} — RetroWave`;
    (async () => {
      try {
        const { createRoom } = await import('../room/engine');
        if (dead) return;
        r = await createRoom(canvas.current, { onProgress: (p) => !dead && setProgress(p), onHover: (n) => setHover(n), onPick: (n) => pickRef.current?.(n), onLost: () => { if (!dead) lostRef.current?.(); }, beep: sound.beep });
        if (dead) { r.dispose(); return; }
        room.current = r; if (import.meta.env.DEV) window.room = r;
        setReady(true); r.lamp(true); setTimeout(() => { if (dead) return; r.power(true); r.fly('sofa'); }, 700); setTimeout(() => !dead && r.neon(true), 1500);
      } catch (err) { console.error('Room failed:', err); if (!dead) setFailed(err); }
    })();
    return () => { dead = true; r?.dispose(); room.current = null; sound.setRain(false); };
  }, []);

  useEffect(() => { room.current?.lamp(lamp); }, [lamp, ready]);
  useEffect(() => { if (!ready) return; room.current?.lite(lite); try { localStorage.setItem('retrowave:room-lite', lite ? '1' : '0'); } catch { /* private mode */ } }, [lite, ready]);
  useEffect(() => { room.current?.quiet(Boolean(playing), picked); }, [playing, picked, ready]);
  useEffect(() => { room.current?.hues(...HUES[neon]); }, [neon, ready]);

  // The name tag follows the thing under the cursor
  useEffect(() => {
    if (!hover || !ready) return undefined; let id;
    const step = () => { const p = room.current?.screenPos(hover); if (p && label.current) label.current.style.transform = `translate(${Math.round(p[0])}px, ${Math.round(p[1])}px) translate(-50%, -130%)`; id = requestAnimationFrame(step); };
    step(); return () => cancelAnimationFrame(id);
  }, [hover, ready]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { if (live.current.playing) stop(); else if (live.current.arcade) setArcade(false); else if (live.current.picked) back(); else navigate('/'); } else if (e.code === 'KeyC' && live.current.playing) nextView(); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [stop, back, nextView, navigate]);

  // STAR KITE, the game in the arcade cabinet: arrows / WASD + space, or just drag
  useEffect(() => {
    const r = room.current; const el = canvas.current; if (!arcade || !r) return undefined;
    const down = new Set(); const input = { x: 0, y: 0, fire: false, to: null }; r.arcade(input); r.quiet(true);
    const MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'f', KeyZ: 'f', Enter: 'f' };
    const sync = () => { input.x = down.has('r') - down.has('l'); input.y = down.has('d') - down.has('u'); input.fire = down.has('f'); };
    const again = () => { if (r.kite.over) r.kite.start(); };
    const key = (on) => (e) => { const k = MAP[e.code]; if (!k) return; e.preventDefault(); if (on) { if (k === 'f' && !e.repeat) again(); down.add(k); } else down.delete(k); sync(); };
    const kd = key(true); const ku = key(false);
    const drag = (e) => { if (e.type === 'pointerdown') again(); if (e.buttons || e.pointerType === 'touch') { const b = el.getBoundingClientRect(); const s = Math.min(b.width, b.height * 1.3); input.to = [((e.clientX - b.left - b.width / 2) / s) * 1.5 + 0.5, ((e.clientY - b.top - b.height / 2) / b.height) * 1.6 + 0.5]; } };
    const up = () => { input.to = null; };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); el.addEventListener('pointerdown', drag); el.addEventListener('pointermove', drag); window.addEventListener('pointerup', up);
    return () => { r.arcade(null); r.quiet(false); r.fly('sofa'); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); el.removeEventListener('pointerdown', drag); el.removeEventListener('pointermove', drag); window.removeEventListener('pointerup', up); };
  }, [arcade]);

  // iPhone holds the game (its sound may only start inside a touch) until a finger lands: say so instead of a black screen
  useEffect(() => {
    if (!playing || !TOUCH) return undefined;
    const id = setInterval(() => { const e = frame.current?.contentWindow?.EJS_emulator; const a = e?.Module?.AL?.currentCtx?.audioCtx; setAsleep(Boolean(e?.started && a && a.state !== 'running')); }, 200);
    return () => { clearInterval(id); setAsleep(false); };
  }, [playing]);

  // Phones: keep the game exactly on the TV's glass while the camera flies
  const glass = useRef(null);
  useEffect(() => {
    const r = room.current; if (!playing || !TOUCH || !r) return undefined; r.direct(true); let id; let was = '';
    const step = () => { id = requestAnimationFrame(step); const b = r.screenRect(); if (!b || !frame.current || !glass.current) return; const key = b.map((v) => v.toFixed(1)).join(); if (key === was) return; was = key;
      frame.current.style.transform = `translate(${b[0]}px, ${b[1]}px) scale(${b[2] / 360}, ${b[3] / 270})`; Object.assign(glass.current.style, { left: `${b[0]}px`, top: `${b[1]}px`, width: `${b[2]}px`, height: `${b[3]}px` }); };
    step(); return () => { cancelAnimationFrame(id); r.direct(false); };
  }, [playing]);

  // /room?fps — how fast the game and the room run on this device
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('fps')) return undefined; let n = 0; let id; let last = performance.now(); let frames = 0;
    const step = (now) => { n++; if (now - last > 2000) { const g = frame.current?.contentWindow?.EJS_emulator?.gameManager; let f = 0; try { f = g?.getFrameNum() || 0; } catch { /* closing */ } const s = (now - last) / 1000; setFps(`${f ? `game ${Math.round((f - frames) / s)} · ` : ''}room ${Math.round(n / s)} · ${canvas.current?.width}×${canvas.current?.height}`); frames = f; n = 0; last = now; } id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step); return () => cancelAnimationFrame(id);
  }, []);

  const input = useCallback((id, value) => { try { frame.current?.contentWindow?.EJS_emulator?.gameManager?.simulateInput(0, id, value); } catch { /* the player is closing */ } }, []);
  const busy = TOUCH && (playing || arcade); // a phone in a game: only what the game needs

  function play(consoleId, game) {
    if (getConsole(consoleId).threads) { navigate(`/play/${consoleId}/${game.id}`); return; }
    setPicked(null); setView(0); setLoadingText(t('Loading game…')); setPlaying({ consoleId, game }); sound.tvOn(); sound.duckRain(true);
    room.current.power(true); room.current.static(1.2); room.current.fly(playView());
  }

  // The player runs in a small hidden frame; its picture is what the TV shows, its keys are the game's keys
  useEffect(() => {
    if (!playing) return undefined; const f = frame.current; let started = false;
    const onKeys = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop(); } else if (e.code === 'KeyC') nextView(); };
    const onLoad = () => { f.contentWindow.addEventListener('keydown', onKeys, true); };
    f.addEventListener('load', onLoad);
    // Clicked the room, a button, another window? The next key still reaches the game, and the focus goes back to it
    const forward = (e) => { const el = f.contentWindow?.EJS_emulator?.elements?.parent; if (!el || e.code === 'Escape' || e.code === 'KeyC' || e.metaKey || e.ctrlKey) return; e.preventDefault(); focusGame(); el.dispatchEvent(new f.contentWindow.KeyboardEvent(e.type, { key: e.key, code: e.code, keyCode: e.keyCode, which: e.keyCode, bubbles: true })); };
    const refocus = () => setTimeout(focusGame, 0);
    // iPhone: sound may only start inside a touch, and the touches land here, not in the player's frame
    const wake = () => { try { const a = f.contentWindow?.EJS_emulator?.Module?.AL?.currentCtx?.audioCtx; if (a && a.state !== 'running') a.resume(); } catch { /* not loaded yet */ } };
    const turned = () => { if (TOUCH && live.current.view === 0) room.current?.fly(playView()); };
    window.addEventListener('pointerup', wake, true); window.addEventListener('pointerdown', wake, true); window.addEventListener('resize', turned);
    window.addEventListener('keydown', forward); window.addEventListener('keyup', forward); window.addEventListener('pointerup', refocus); window.addEventListener('focus', refocus);
    const poll = setInterval(() => {
      const w = f.contentWindow; const e = w?.EJS_emulator; if (!e) return;
      if (e.failedToStart) { setLoadingText(t('The game did not start')); clearInterval(poll); return; }
      if (e.started && !started) { started = true; const c = w.document.querySelector('canvas'); room.current?.setSource(() => c); setLoadingText(null); setKeys(!TOUCH); setTimeout(() => setKeys(false), 12000); focusGame(); clearInterval(poll); return; }
      const text = w.document.querySelector('.ejs_loading_text')?.innerText; if (text) setLoadingText(text);
    }, 150);
    return () => { clearInterval(poll); f.removeEventListener('load', onLoad); window.removeEventListener('keydown', forward); window.removeEventListener('keyup', forward); window.removeEventListener('pointerup', refocus); window.removeEventListener('focus', refocus); window.removeEventListener('pointerup', wake, true); window.removeEventListener('pointerdown', wake, true); window.removeEventListener('resize', turned); };
  }, [playing, stop, nextView, focusGame]);

  const cd = picked && getConsole(picked); const games = cd ? getGamesForConsole(picked) : [];
  const names = { arcade: t('Arcade machine'), tv: t('TV'), cat: lang === 'uk' ? 'Кіт' : 'Cat', lamp: t('Lamp'), lava: t('Lava lamp'), neon: t('Neon'), window: t('Window') };
  const hoverName = hover && hover !== picked && !playing && !arcade ? (getConsole(hover)?.name || names[hover]) : null;

  if (failed) {
    return (
      <div className={styles.fail}><h1>{t("This browser can't draw the room")}</h1><p>{t('It needs WebGL 2. Everything else on the site works as usual.')}</p><p>{t('If it worked before, close the browser completely and open it again.')}</p><Link to="/" className={styles.big}>{t('Back to the consoles')}</Link></div>
    );
  }
  return (
    <div className={styles.page}>
      <canvas ref={canvas} className={`${styles.canvas} ${hoverName ? styles.point : ''}`} aria-label={t('A night room with retro consoles and a TV')} />
      {playing && <iframe key={`${playing.consoleId}/${playing.game.id}`} ref={frame} className={`${styles.frame} ${TOUCH ? styles.onGlass : ''} ${TOUCH && !loadingText && !asleep ? styles.lit : ''}`} src={playerUrl(getConsole(playing.consoleId), playing.game)} title={playing.game.title} allow="gamepad; autoplay; fullscreen; screen-wake-lock" />}
      {playing && TOUCH && <div ref={glass} className={styles.glass} />}
      <div className={`${styles.curtain} ${ready ? styles.gone : ''}`} aria-hidden={ready}><div className={styles.word}>retrowave</div><div className={styles.bar}><i style={{ width: `${Math.round(progress * 100)}%` }} /></div></div>
      {ready && (
        <>
          <Link to="/" className={styles.logo}>← RetroWave</Link>
          {hoverName && <div ref={label} className={styles.tag}>{hoverName}{CONSOLES.includes(hover) && <small>{count(getGamesForConsole(hover).length, 'game')}</small>}</div>}
          {hint && !picked && !playing && !arcade && <p className={styles.hint}>{TOUCH ? t('Tap a console to play it on the TV. Drag to look around') : t('Pick a console — the game will run on the TV')}</p>}
          {cd && (
            <aside className={styles.panel} aria-label={cd.name}>
              <header><div><h1>{cd.name}</h1><span>{cd.manufacturer} · {cd.year}</span></div><button type="button" onClick={back} aria-label={t('Close')}>✕</button></header>
              <ul>
                {games.map((g) => (
                  <li key={g.id}><button type="button" onClick={() => play(picked, g)}>
                    {g.cover ? <img src={g.cover} alt="" loading="lazy" /> : <i>{g.title.slice(0, 2)}</i>}
                    <span><b>{g.title}</b><small>{[g.genre && t(g.genre), g.size > 0 && formatSize(g.size)].filter(Boolean).join(' · ')}</small><em>{describe(g)}</em></span>
                  </button></li>
                ))}
              </ul>
              <Link to={`/console/${picked}`} className={styles.more}>{t('Saves and your own ROMs')} →</Link>
            </aside>
          )}
          {playing && keys && !loadingText && <p className={styles.keys}><kbd>← ↑ ↓ →</kbd> <kbd>Z</kbd> <kbd>X</kbd> <kbd>A</kbd> <kbd>S</kbd> · <kbd>Enter</kbd> Start · <kbd>V</kbd> Select</p>}
          {playing && TOUCH && !loadingText && <TouchPad key={playing.game.id} consoleId={playing.consoleId} onInput={input} />}
          {playing && asleep && !loadingText && <p className={styles.wake}>{t('Tap to start')}</p>}
          {fps && <p className={styles.fps}>{fps}</p>}
          {playing && loadingText && <p className={styles.loading}>{loadingText}</p>}
          {arcade && <p className={styles.keys}>{TOUCH ? t('Drag to fly — stars throw themselves, the tail cuts') : t('Arrows to fly, Space to throw stars. Swing the tail — it cuts!')}</p>}
          <nav className={`${styles.tools} ${cd ? styles.under : ''} ${busy ? styles.busy : ''}`}>
            {arcade && <button type="button" onClick={() => setArcade(false)}>{!TOUCH && <kbd>Esc</kbd>}{t('Step away')}</button>}
            {playing && <button type="button" onClick={stop}>{!TOUCH && <kbd>Esc</kbd>}{t('Turn off')}</button>}
            {playing && <button type="button" onClick={nextView}>{!TOUCH && <kbd>C</kbd>}{t('Camera')}</button>}
            {playing && TOUCH && <Link to={`/play/${playing.consoleId}/${playing.game.id}`}>{t('Full screen')}</Link>}
            {!(TOUCH && playing) && <button type="button" aria-pressed={lamp} onClick={() => { sound.click(); setLamp(!lamp); }}>{t('Lamp')}</button>}
            {!busy && <button type="button" onClick={() => { sound.click(); setNeon((neon + 1) % HUES.length); }}>{t('Neon')}</button>}
            {!busy && <button type="button" aria-pressed={rain} onClick={() => { sound.setRain(!rain); setRain(!rain); }}>{t('Rain')}</button>}
            {!busy && <button type="button" aria-pressed={lite} title={t('For a busy or older computer: a simpler picture, a faster game')} onClick={() => { sound.click(); setLite(!lite); }}>{t('Lighter graphics')}</button>}
          </nav>
        </>
      )}
    </div>
  );
}
