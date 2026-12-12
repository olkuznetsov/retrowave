import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore/lite'; // REST-only client: all we need is get/set/delete
import { app } from '../firebase';
import { useAuth } from './useAuth';

const db = getFirestore(app);

export function useFavorites() {
  const { user } = useAuth();
  // Favorites as last fetched, tagged with whose they are — another uid means "not loaded yet"
  const [loaded, setLoaded] = useState({ uid: null, list: [] });
  const loading = Boolean(user) && loaded.uid !== user.uid;
  const favorites = useMemo(() => (user && loaded.uid === user.uid ? loaded.list : []), [user, loaded]);
  const setFavorites = useCallback((update) => {
    setLoaded(prev => ({ ...prev, list: update(prev.list) }));
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    getDocs(collection(db, 'users', user.uid, 'favorites'))
      .then(snapshot => {
        if (!cancelled) setLoaded({ uid: user.uid, list: snapshot.docs.map(d => ({ id: d.id, ...d.data() })) });
      })
      .catch(err => {
        console.error('Error loading favorites:', err);
        if (!cancelled) setLoaded({ uid: user.uid, list: [] });
      });
    return () => { cancelled = true; };
  }, [user]);

  // Add to favorites
  const addFavorite = useCallback(async (consoleId, gameId) => {
    if (!user) return;

    const favRef = doc(db, 'users', user.uid, 'favorites', `${consoleId}_${gameId}`);
    await setDoc(favRef, {
      consoleId,
      gameId,
      addedAt: serverTimestamp(),
    });

    setFavorites(prev => [...prev, { id: `${consoleId}_${gameId}`, consoleId, gameId }]);
  }, [user, setFavorites]);

  // Remove from favorites
  const removeFavorite = useCallback(async (consoleId, gameId) => {
    if (!user) return;

    const favRef = doc(db, 'users', user.uid, 'favorites', `${consoleId}_${gameId}`);
    await deleteDoc(favRef);

    setFavorites(prev => prev.filter(f => f.id !== `${consoleId}_${gameId}`));
  }, [user, setFavorites]);

  // Check if a game is favorited
  const isFavorite = useCallback((consoleId, gameId) => {
    return favorites.some(f => f.consoleId === consoleId && f.gameId === gameId);
  }, [favorites]);

  // Toggle favorite
  const toggleFavorite = useCallback(async (consoleId, gameId) => {
    if (isFavorite(consoleId, gameId)) {
      await removeFavorite(consoleId, gameId);
    } else {
      await addFavorite(consoleId, gameId);
    }
  }, [isFavorite, addFavorite, removeFavorite]);

  return {
    favorites,
    loading,
    addFavorite,
    removeFavorite,
    isFavorite,
    toggleFavorite,
  };
}
