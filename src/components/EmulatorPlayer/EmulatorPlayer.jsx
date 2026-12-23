import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ControlsHelp from '../ControlsHelp/ControlsHelp';
import styles from './EmulatorPlayer.module.css';
import { t } from '../../i18n';

// Safe for SSR/test environments — guard with typeof
const isMobile = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const countPads = () => (isMobile || !navigator.getGamepads ? 0 : Array.from(navigator.getGamepads()).filter(Boolean).length);

export default function EmulatorPlayer({ game, consoleData, onExit }) {
  const [searchParams] = useSearchParams();
  // Full-page player (no iframe): mobile (iOS blocks WebGL in iframes) and multi-threaded cores (PSP) —
  // cross-origin isolation can't reach an iframe inside the normal, non-isolated site page
  const fullPage = isMobile || Boolean(consoleData.threads);
  const startState = searchParams.get('state'); // a save picked on the game page
  const shareId = searchParams.get('share'); // "play from my spot" — someone's shared save
  const [gamepadCount, setGamepadCount] = useState(countPads);
  // Controls help: opens by itself the first time someone plays on this browser, then via the ? button
  const [helpOpen, setHelpOpen] = useState(() => {
    try { return !isMobile && !localStorage.getItem('retrowave:help-seen'); } catch { return false; }
  });
  const closeHelp = () => {
    setHelpOpen(false);
    try { localStorage.setItem('retrowave:help-seen', '1'); } catch { /* private mode */ }
  };

  // Own ROM: the player page tells us which game the file turned out to be
  const [ownTitle, setOwnTitle] = useState(null);
  const title = (game.own && (ownTitle || searchParams.get('libTitle'))) || game.title;

  useEffect(() => {
    if (!game.own) return undefined;
    const onMessage = (e) => {
      if (e.origin === window.location.origin && e.data?.type === 'retrowave:title') setOwnTitle(String(e.data.title).slice(0, 200));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [game.own]);

  // CRT filter: the player page applies it (EmulatorJS shader) and reports whether it's on
  const frameRef = useRef(null);
  const [crtOn, setCrtOn] = useState(null); // null until the game runs
  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin === window.location.origin && e.data?.type === 'retrowave:crt-state') setCrtOn(Boolean(e.data.on));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  const toggleCrt = () => {
    const frame = frameRef.current;
    frame?.contentWindow?.postMessage({ type: 'retrowave:crt' }, window.location.origin);
    frame?.focus(); // keys go back to the game
  };

  // Build emulator URL — memoize to avoid rebuilding on every render
  const emulatorUrl = useMemo(() => {
    const params = new URLSearchParams({
      core: consoleData.core,
      console: consoleData.id,
      // Mobile exit (EmulatorJS "Exit") goes back to the game list, not to this /play redirect
      returnUrl: `${window.location.origin}/console/${consoleData.id}${game.own ? '' : `/${game.id}`}`,
    });
    if (game.own) {
      // The player page asks for the file itself (works the same in the iframe and on mobile)
      params.set('own', '1');
      params.set('consoleName', consoleData.name);
      params.set('exts', consoleData.extensions.join(','));
      // Continue from "My games": the player uses the kept ROM, or asks for this file again
      for (const k of ['lib', 'libTitle', 'libFile']) {
        if (searchParams.get(k)) params.set(k, searchParams.get(k));
      }
    } else {
      params.set('rom', game.rom);
      params.set('name', game.title);
      params.set('game', game.id);
      if (startState) params.set('state', startState);
      if (shareId) params.set('share', shareId);
    }
    if (consoleData.bios) {
      const R2_BASE = import.meta.env.VITE_R2_PUBLIC_URL || '';
      params.set('bios', `${R2_BASE}/bios/${consoleData.bios}`);
    }
    return `/emulator.html?${params.toString()}`;
  }, [consoleData.id, consoleData.core, consoleData.bios, consoleData.name, consoleData.extensions, game.own, game.id, game.rom, game.title, startState, shareId, searchParams]);

  // On mobile: navigate directly to emulator.html (iOS once refused WebGL in a frame; it doesn't any more, but a full page is still the lightest)
  useEffect(() => {
    if (fullPage) {
      window.location.replace(emulatorUrl); // no /play entry left in history to bounce back into
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Fire once on mount — URL is stable for the session

  // Save states are handled inside emulator.html (src/emulator/main.js) — same origin, same sign-in.

  // ESC to exit (desktop only)
  useEffect(() => {
    if (fullPage) return;
    const handleKey = (e) => {
      if (e.key !== 'Escape') return;
      if (helpOpen) closeHelp();
      else onExit();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onExit, helpOpen, fullPage]);

  // Gamepad detection — shows indicator when controller is connected
  useEffect(() => {
    if (fullPage) return;
    const onConnect = () => setGamepadCount(countPads());
    const onDisconnect = () => setGamepadCount(countPads());
    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);
    return () => {
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, [fullPage]);

  // Full-page player: show a loading state while redirecting
  if (fullPage) {
    return (
      <div className={styles.playerContainer}>
        <div className={styles.mobileRedirect}>
          <div className={styles.mobileSpinner} />
          <p>{t('Loading game…')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.playerContainer}>
      <button className={styles.exitBtn} onClick={onExit} title={t('Exit (Esc)')}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
        <span>{t('Exit')}</span>
      </button>

      <button className={styles.helpBtn} onClick={() => setHelpOpen(true)} title={t('Controls')} aria-label={t('Controls')}>?</button>
      {crtOn !== null && (
        <button
          className={`${styles.crtBtn} ${crtOn ? styles.crtOn : ''}`}
          onClick={toggleCrt}
          title={t('CRT filter')}
          aria-label={t('CRT filter')}
          aria-pressed={crtOn}
        >
          CRT
        </button>
      )}
      {helpOpen && <ControlsHelp consoleData={consoleData} onClose={closeHelp} />}

      <div className={styles.titleBar}>
        <span className={styles.gameName}>{title}</span>
        <span className={styles.consoleBadge}>{consoleData.shortName}</span>
      </div>

      <div className={`${styles.gamepadIndicator} ${gamepadCount > 0 ? styles.gamepadConnected : ''}`}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
          <path d="M7 6h10l2.4 7.2A2 2 0 0 1 17.5 16h-11a2 2 0 0 1-1.9-2.8L7 6zm5-4a2 2 0 0 1 2 2H10a2 2 0 0 1 2-2zM9 10v2H7v1h2v2h1v-2h2v-1h-2v-2H9zm7 1a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm2 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/>
        </svg>
        <span>{gamepadCount > 0 ? t('Gamepad ready ({n})', { n: gamepadCount }) : t('No gamepad — press a button to connect')}</span>
      </div>

      <iframe
        ref={frameRef}
        src={emulatorUrl}
        className={styles.iframe}
        title={t('Playing {title}', { title })}
        allow="gamepad; autoplay; fullscreen; screen-wake-lock"
        allowFullScreen
      />
    </div>
  );
}
