import { useState, useEffect, useCallback } from 'react';
import { useAuth } from './useAuth';
import { getLibrary, deleteLibraryEntry, listCloudLibrary, deleteCloudLibraryEntry } from '../lib/saves';
import { getGame } from '../data/consoles';

const keyOf = (e) => `${e.consoleId}/${e.gameId}`;

// "My games": games played here — own ROMs and library games — this device's list merged with the cloud's
// (signed in). Written by the player page (src/emulator/main.js); listed and removed here.
export function useLibrary() {
  const { user } = useAuth();
  const [entries, setEntries] = useState(null); // null = loading

  useEffect(() => {
    let cancelled = false;
    const urls = [];
    (async () => {
      const device = await getLibrary().catch(() => []);
      let cloud = [];
      if (user) cloud = await listCloudLibrary(user).catch(err => { console.error('Cloud library:', err); return []; });
      const merged = new Map();
      for (const e of cloud) merged.set(keyOf(e), { ...e, onDevice: false });
      for (const e of device) {
        const fromCloud = merged.get(keyOf(e));
        let coverUrl = null;
        if (e.coverThumb) {
          coverUrl = URL.createObjectURL(e.coverThumb);
          urls.push(coverUrl);
        }
        merged.set(keyOf(e), {
          ...fromCloud,
          ...e,
          lastPlayed: Math.max(e.lastPlayed || 0, fromCloud?.lastPlayed || 0),
          onDevice: Boolean(e.hasRom),
          coverUrl,
        });
      }
      const list = [...merged.values()]
        .map(e => {
          // Library games: cover, title and year from the catalog; no file to pick, so always one click
          const game = e.catalog ? getGame(e.consoleId, e.gameId) : null;
          if (e.catalog && !game) return null; // no longer in the catalog
          return game
            ? { ...e, title: game.title, year: game.year, coverUrl: game.cover, onDevice: true }
            : { ...e, coverUrl: e.coverUrl || e.cover || null };
        })
        .filter(Boolean)
        .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
      if (!cancelled) setEntries(list);
    })();
    return () => {
      cancelled = true;
      urls.forEach(URL.revokeObjectURL);
    };
  }, [user]);

  // Forget a game here and in the cloud; its saves stay (they come back if it's played again)
  const remove = useCallback(async (entry) => {
    await deleteLibraryEntry(entry.consoleId, entry.gameId);
    if (user) await deleteCloudLibraryEntry(user, entry.consoleId, entry.gameId);
    setEntries(prev => prev.filter(e => keyOf(e) !== keyOf(entry)));
  }, [user]);

  return { entries, remove };
}

/** /play URL that continues a library game (the player uses the kept ROM or asks for the file). */
export function continueUrl(entry) {
  if (entry.catalog) return `/play/${entry.consoleId}/${entry.gameId}?state=latest`;
  const q = new URLSearchParams({ lib: entry.gameId, libTitle: entry.title });
  if (entry.fileName) q.set('libFile', entry.fileName);
  return `/play/${entry.consoleId}/own?${q}`;
}
