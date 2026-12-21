import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSaveStates } from '../../hooks/useSaveStates';
import { useAuth } from '../../hooks/useAuth';
import { shareCloudSave, shareUrl } from '../../lib/saves';
import { getGame } from '../../data/consoles';
import styles from './SavesList.module.css';
import { t, lang } from '../../i18n';

const when = (ms) => new Date(ms).toLocaleString(lang === 'uk' ? 'uk-UA' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export default function SavesList({ consoleId, gameId }) {
  const navigate = useNavigate();
  const { saves, loading, cloudError, signedIn, removeCloudSave } = useSaveStates(consoleId, gameId);
  const [deleting, setDeleting] = useState(null);
  const { user } = useAuth();
  const [sharing, setSharing] = useState(null);
  const [shared, setShared] = useState(null); // { id, url, copied }

  // "Play from my spot": a link that starts this game from this save, for anyone, for 30 days
  const share = async (saveId) => {
    setSharing(saveId);
    try {
      const { id } = await shareCloudSave(user, consoleId, gameId, saveId);
      const url = shareUrl(consoleId, gameId, id);
      const title = getGame(consoleId, gameId)?.title || 'RetroWave';
      let copied = false;
      if (navigator.share && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) {
        await navigator.share({ title, text: t('Play {title} from my spot', { title }), url }).catch(() => {});
      } else {
        copied = await navigator.clipboard?.writeText(url).then(() => true, () => false);
      }
      setShared({ id: saveId, url, copied });
    } catch (err) {
      window.alert(`${t('Could not create the link:')} ${err.message}`);
    } finally {
      setSharing(null);
    }
  };

  const play = (id) => navigate(`/play/${consoleId}/${gameId}?state=${id}`);

  const remove = async (id) => {
    if (!window.confirm(t('Delete this cloud save? This cannot be undone.'))) return;
    setDeleting(id);
    try {
      await removeCloudSave(id);
    } catch (err) {
      window.alert(`${t('Could not delete:')} ${err.message}`);
    } finally {
      setDeleting(null);
    }
  };

  return (
    <section className={styles.saves} aria-label={t('Saves')}>
      <h3 className={styles.heading}>{t('Saves')}</h3>

      {loading && saves.length === 0 && <p className={styles.hint}>{t('Looking for saves…')}</p>}

      {!loading && saves.length === 0 && (
        <p className={styles.hint}>
          {t('No saves yet. In the game, open the menu bar and press')} <b>{t('Save State')}</b>.
          {!signedIn && ` ${t('Sign in to keep saves in the cloud and continue on any device.')}`}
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
                <span className={styles.where}>{save.where === 'cloud' ? t('Cloud') : t('This device only')}</span>
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.continueBtn} onClick={() => play(save.id)}>
                  {t('Continue')}
                </button>
                {save.where === 'cloud' && (
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    onClick={() => share(save.id)}
                    disabled={sharing === save.id}
                    title={t('Share: a friend plays from this spot')}
                    aria-label={t('Share: a friend plays from this spot')}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
                      <line x1="15.4" y1="6.5" x2="8.6" y2="10.5" />
                    </svg>
                  </button>
                )}
                {save.where === 'cloud' && (
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    onClick={() => remove(save.id)}
                    disabled={deleting === save.id}
                    title={t('Delete save')}
                    aria-label={t('Delete save')}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </button>
                )}
              </div>
              {shared?.id === save.id && (
                <p className={styles.shareNote}>
                  {shared.copied ? t('Link copied.') : t('Your link:')}{' '}
                  <input
                    className={styles.shareUrl}
                    value={shared.url}
                    readOnly
                    onFocus={(e) => e.target.select()}
                    aria-label={t('Link to this save')}
                  />
                  {' '}{t('Whoever opens it starts the game right here. Works for 30 days.')}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {signedIn && cloudError && <p className={styles.error}>{t('Cloud saves unavailable right now.')}</p>}
      {!signedIn && saves.length > 0 && (
        <p className={styles.hint}>{t('Sign in to keep saves in the cloud and continue on any device.')}</p>
      )}
    </section>
  );
}
