import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLibrary, continueUrl } from '../../hooks/useLibrary';
import { getConsole } from '../../data/consoles';
import GameCover from '../GameCover/GameCover';
import styles from './MyGames.module.css';

// "My games" — games the player has played (library and own ROMs). `row` on the home page (hidden when empty), `manage` in the profile.
export default function MyGames({ variant = 'row', limit }) {
  const navigate = useNavigate();
  const { entries, remove } = useLibrary();
  const [removing, setRemoving] = useState(null);
  const manage = variant === 'manage';

  if (!entries || (!manage && entries.length === 0)) return null;
  const shown = limit ? entries.slice(0, limit) : entries;

  const onRemove = async (e, entry) => {
    e.stopPropagation();
    if (!window.confirm(`Remove ${entry.title} from My games? Its saves are kept.`)) return;
    setRemoving(`${entry.consoleId}/${entry.gameId}`);
    try {
      await remove(entry);
    } catch (err) {
      window.alert(`Could not remove: ${err.message}`);
    } finally {
      setRemoving(null);
    }
  };

  return (
    <section className={manage ? styles.manage : styles.row} aria-label="My games">
      <h2 className={styles.heading}>
        My games{manage && ` (${entries.length})`}
      </h2>
      {manage && entries.length === 0 && (
        <p className={styles.empty}>Games you play show up here, so you can continue in one click.</p>
      )}
      <div className={styles.list}>
        {shown.map((entry) => {
          const consoleData = getConsole(entry.consoleId);
          const key = `${entry.consoleId}/${entry.gameId}`;
          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              className={`glass-panel ${styles.card}`}
              onClick={() => navigate(continueUrl(entry))}
              onKeyDown={(e) => { if (e.key === 'Enter') navigate(continueUrl(entry)); }}
              title={entry.onDevice ? 'Continue' : `Continue — you'll pick ${entry.fileName || 'the file'} again`}
            >
              <div className={styles.cover}>
                <GameCover
                  src={entry.coverUrl}
                  alt={entry.title}
                  className={styles.coverImage}
                  fallback={<span>{entry.title.substring(0, 2).toUpperCase()}</span>}
                />
              </div>
              <div className={styles.info}>
                <span className={styles.title}>{entry.title}</span>
                <span className={styles.meta}>
                  {consoleData?.shortName || entry.consoleId}
                  {entry.year ? ` · ${entry.year}` : ''}
                  {entry.tags ? ` · ${entry.tags}` : ''}
                  {entry.catalog ? '' : ' · your file'}
                </span>
                <span className={styles.continue}>{entry.onDevice ? '▶ Continue' : '▶ Continue · pick file'}</span>
              </div>
              {manage && (
                <button
                  type="button"
                  className={styles.remove}
                  onClick={(e) => onRemove(e, entry)}
                  disabled={removing === key}
                  aria-label={`Remove ${entry.title}`}
                  title="Remove from My games"
                >
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
