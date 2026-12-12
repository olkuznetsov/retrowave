import { useNavigate } from 'react-router-dom';
import { CONSOLES, GAMES } from '../../data/consoles';
import { formatSize } from '../../lib/download';
import GameCover from '../GameCover/GameCover';
import styles from './GameOfTheDay.module.css';
import { t, describe } from '../../i18n';
import { gameOfTheDay, luckyPick } from './pick';

// One game a day (Kyiv time) from the whole catalog, plus "Surprise me" — a random game
export default function GameOfTheDay() {
  const navigate = useNavigate();
  const pool = CONSOLES
    .filter(c => !c.threads) // PSP needs a computer browser — not something to land on by chance
    .flatMap(c => (GAMES[c.id] || []).map(game => ({ consoleData: c, game })));
  const today = gameOfTheDay(pool);
  if (!today) return null;
  const { consoleData, game } = today;
  const open = (pick) => navigate(`/console/${pick.consoleData.id}/${pick.game.id}`);

  return (
    <section className={styles.row} aria-label={t('Game of the day')}>
      <article className={`glass-panel ${styles.card}`}>
        <div className={styles.cover} onClick={() => open(today)}>
          <GameCover
            src={game.cover}
            alt={game.title}
            className={styles.coverImage}
            fallback={<span>{game.title.slice(0, 2).toUpperCase()}</span>}
          />
        </div>
        <div className={styles.body}>
          <span className={styles.label}>{t('Game of the day')}</span>
          <h2 className={styles.title} onClick={() => open(today)}>{game.title}</h2>
          <span className={styles.meta}>
            {consoleData.shortName}{game.year ? ` · ${game.year}` : ''}{game.genre ? ` · ${t(game.genre)}` : ''}
            {game.size > 0 ? ` · ${formatSize(game.size)}` : ''}
          </span>
          <p className={styles.description}>{describe(game)}</p>
          <div className={styles.actions}>
            <button type="button" className={styles.play} onClick={() => navigate(`/play/${consoleData.id}/${game.id}`)}>
              ▶ {t('Play')}
            </button>
            <button type="button" className={styles.lucky} onClick={() => open(luckyPick(pool, today))}>
              🎲 {t('Surprise me')}
            </button>
          </div>
        </div>
      </article>
    </section>
  );
}
