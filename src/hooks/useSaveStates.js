import { useState, useEffect, useCallback } from 'react';
import { useAuth } from './useAuth';
import { getLocalSave, listCloudSaves, fetchCloudShot, deleteCloudSave } from '../lib/saves';

// Saves for one game, for the game page: this device's latest slot + the cloud's newest few.
// The emulator page (src/emulator/main.js) writes them; this only lists, previews and deletes.
export function useSaveStates(consoleId, gameId) {
  const { user } = useAuth();
  // Result of the last fetch, tagged with what it was fetched for — a different key means "loading"
  const key = `${user?.uid || '-'}/${consoleId}/${gameId}`;
  const [result, setResult] = useState({ key: null, local: null, cloud: [], cloudError: null });
  const loading = result.key !== key;
  const local = loading ? null : result.local;   // { savedAt, shotUrl, cloudId }
  const cloud = loading ? [] : result.cloud;     // [{ id, savedAt, shotUrl }]
  const cloudError = loading ? null : result.cloudError;

  useEffect(() => {
    if (!consoleId || !gameId) return undefined;
    let cancelled = false;
    const urls = [];
    const toUrl = (blob) => {
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      return url;
    };

    (async () => {
      const next = { key, local: null, cloud: [], cloudError: null };
      try {
        const saved = await getLocalSave(consoleId, gameId);
        if (saved) next.local = { savedAt: saved.savedAt, shotUrl: toUrl(saved.shot), cloudId: saved.cloudId };
      } catch (err) {
        console.error('Local saves:', err);
      }

      if (user) {
        try {
          const list = await listCloudSaves(user, consoleId, gameId);
          const withShots = await Promise.all(list.map(async (s) => ({
            id: s.id,
            savedAt: Date.parse(s.savedAt),
            shotUrl: s.shot ? toUrl(await fetchCloudShot(user, consoleId, gameId, s.id).catch(() => null)) : null,
          })));
          next.cloud = withShots;
        } catch (err) {
          console.error('Cloud saves:', err);
          next.cloudError = err.message;
        }
      }
      if (!cancelled) setResult(next);
    })();

    return () => {
      cancelled = true;
      urls.forEach(URL.revokeObjectURL);
    };
  }, [key, user, consoleId, gameId]);

  const removeCloudSave = useCallback(async (id) => {
    await deleteCloudSave(user, consoleId, gameId, id);
    setResult(prev => ({ ...prev, cloud: prev.cloud.filter(s => s.id !== id) }));
  }, [user, consoleId, gameId]);

  // One list, newest first. The device slot is hidden when it is the same save as a cloud one.
  const saves = [
    ...cloud.map(s => ({ ...s, where: 'cloud', key: s.id })),
    ...(local && !cloud.some(s => s.id === local.cloudId)
      ? [{ ...local, where: 'device', id: 'local', key: 'local' }]
      : []),
  ].sort((a, b) => b.savedAt - a.savedAt);

  return { saves, loading, cloudError, signedIn: Boolean(user), removeCloudSave };
}
