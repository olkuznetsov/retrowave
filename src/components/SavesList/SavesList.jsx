import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSaveStates } from '../../hooks/useSaveStates';
import styles from './SavesList.module.css';

const when = (t) => new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export default function SavesList({ consoleId, gameId }) {
  const navigate = useNavigate();
  const { saves, loading, cloudError, signedIn, removeCloudSave } = useSaveStates(consoleId, gameId);
  const [deleting, setDeleting] = useState(null);

  const play = (id) => navigate(`/play/${consoleId}/${gameId}?state=${id}`);

  const remove = async (id) => {
    if (!window.confirm('Delete this cloud save? This cannot be undone.')) return;
    setDeleting(id);
    try {
      await removeCloudSave(id);
    } catch (err) {
      window.alert(`Could not delete: ${err.message}`);
    } finally {
      setDeleting(null);
    }
  };

  return (
    <section className={styles.saves} aria-label="Saves">
      <h3 className={styles.heading}>Saves</h3>

      {loading && saves.length === 0 && <p className={styles.hint}>Looking for saves…</p>}

      {!loading && saves.length === 0 && (
        <p className={styles.hint}>
          No saves yet. In the game, open the menu bar and press <b>Save State</b>.
          {!signedIn && ' Sign in to keep saves in the cloud and continue on any device.'}
        </p>
      )}

      {saves.length > 0 && (
        <ul className={styles.list}>
          {saves.map((save) => (
            <li key={save.key} className={styles.item}>
              <div className={styles.thumb}>
                {save.shotUrl ? <img src={save.shotUrl} alt="" /> : <span>💾</span>}
              </div>
              <div className={styles.meta}>
                <span className={styles.time}>{when(save.savedAt)}</span>
                <span className={styles.where}>{save.where === 'cloud' ? 'Cloud' : 'This device only'}</span>
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.continueBtn} onClick={() => play(save.id)}>
                  Continue
                </button>
                {save.where === 'cloud' && (
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    onClick={() => remove(save.id)}
                    disabled={deleting === save.id}
                    title="Delete save"
                    aria-label="Delete save"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {signedIn && cloudError && <p className={styles.error}>Cloud saves unavailable right now.</p>}
      {!signedIn && saves.length > 0 && (
        <p className={styles.hint}>Sign in to keep saves in the cloud and continue on any device.</p>
      )}
    </section>
  );
}
