import { useNavigate } from 'react-router-dom';
import { FEATURED } from '../../data/catalog';
import { getConsole, getGame } from '../../data/consoles';
import { formatSize } from '../../lib/download';
import GameCover from '../GameCover/GameCover';
import styles from './FeaturedGames.module.css';
import { t } from '../../i18n';

// "Try these" — a hand-picked mix (catalog.json `featured`), so a first visit is one click from playing
export default function FeaturedGames() {
  const navigate = useNavigate();
  const picks = FEATURED
    .map(({ consoleId, gameId }) => ({ consoleData: getConsole(consoleId), game: getGame(consoleId, gameId) }))
    .filter(p => p.consoleData && p.game);
  if (!picks.length) return null;

  return (
    <section className={styles.featured} aria-label={t('Try these')}>
      <h2 className={styles.heading}>{t('Try these')}</h2>
      <div className={styles.grid}>
        {picks.map(({ consoleData, game }) => (
          <article
            key={`${consoleData.id}/${game.id}`}
            className={`glass-panel ${styles.card}`}
            onClick={() => navigate(`/console/${consoleData.id}/${game.id}`)}
          >
            <div className={styles.cover}>
              <GameCover
                src={game.cover}
                alt={game.title}
                className={styles.coverImage}
                fallback={<span>{game.title.slice(0, 2).toUpperCase()}</span>}
              />
              {game.size > 0 && (
                <span className={`${styles.size} ${game.size > 50 * 1024 * 1024 ? styles.sizeBig : ''}`}>
                  {formatSize(game.size)}
                </span>
              )}
            </div>
            <div className={styles.body}>
              <h3 className={styles.title}>{game.title}</h3>
              <span className={styles.meta}>
                {consoleData.shortName}{game.year ? ` · ${game.year}` : ''}{game.genre ? ` · ${t(game.genre)}` : ''}
              </span>
              <button
                type="button"
                className={styles.play}
                onClick={(e) => { e.stopPropagation(); navigate(`/play/${consoleData.id}/${game.id}`); }}
              >
                ▶ {t('Play')}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
