import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import FavoriteButton from '../FavoriteButton/FavoriteButton';
import GameCover from '../GameCover/GameCover';
import SavesList from '../SavesList/SavesList';
import { downloadInfo } from '../../lib/download';
import styles from './GameInfo.module.css';
import { t, describe } from '../../i18n';

export default function GameInfo({ game, consoleId, consoleName }) {
  const navigate = useNavigate();
  if (!game) {
    return (
      <div className={styles.gameInfo}>
        <div className={styles.emptyState}>
          <div className={styles.emptyIcon}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.4">
              <rect x="2" y="6" width="20" height="12" rx="2" />
              <circle cx="8" cy="12" r="2" />
              <circle cx="16" cy="12" r="2" />
            </svg>
          </div>
          <p>{t('Select a game to see details')}</p>
        </div>
      </div>
    );
  }

  const download = downloadInfo(game.size);

  return (
    <div className={styles.gameInfo}>
      {/* Cover Art */}
      <div className={styles.coverSection}>
        <div className={styles.coverArt}>
          <GameCover
            key={game.id}
            src={game.cover}
            alt={game.title}
            className={styles.coverImage}
            fallback={
              <div className={styles.coverPlaceholder}>
                <span className={styles.coverTitle}>{game.title}</span>
                <span className={styles.coverYear}>{game.year}</span>
              </div>
            }
          />
        </div>
      </div>

      {/* Game Details */}
      <div className={styles.details}>
        <div className={styles.titleRow}>
          <h2 className={styles.title}>{game.title}</h2>
          <div className={styles.titleActions}>
            <ShareButton game={game} consoleId={consoleId} consoleName={consoleName} />
            <FavoriteButton consoleId={consoleId} gameId={game.id} size={28} />
          </div>
        </div>

        <div className={styles.meta}>
          <span className={styles.tag}>{consoleName}</span>
          {game.year && <span className={styles.tag}>{game.year}</span>}
          {game.genre && <span className={styles.tag}>{t(game.genre)}</span>}
        </div>

        <p className={styles.description}>{describe(game)}</p>

        {(game.author || game.license) && (
          <p className={styles.credit}>
            {game.author && <>{t('Homebrew by {author}', { author: game.author })}</>}
            {game.license && <> · {game.license}</>}
            {game.source && <> · <a href={game.source} target="_blank" rel="noopener noreferrer">{t('Source code')}</a></>}
          </p>
        )}

        {/* Play Button */}
        <button
          className={`btn-ffx ${styles.playBtn}`}
          onClick={() => navigate(`/play/${consoleId}/${game.id}`)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="5 3 19 12 5 21 5 3" />
          </svg>
          {t('Play Now')}
        </button>

        {download && (
          <p className={`${styles.download} ${download.big ? styles.downloadBig : ''}`}>
            {t('Download:')} <b>{download.size}</b> · {download.note}
          </p>
        )}

        <SavesList consoleId={consoleId} gameId={game.id} />
      </div>
    </div>
  );
}

// Share this game's page — its link shows the game's own preview card in Telegram, Threads, etc.
function ShareButton({ game, consoleId, consoleName }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/console/${consoleId}/${game.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${game.title} — RetroWave`, text: t('{title} ({console}) — play it in your browser', { title: game.title, console: consoleName }), url });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t('Copy this link:'), url);
    }
  };
  return (
    <button type="button" className={styles.shareBtn} onClick={share} title={t('Share this game')} aria-label={t('Share this game')}>
      {copied ? t('Link copied') : (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
          <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" /><line x1="15.4" y1="6.5" x2="8.6" y2="10.5" />
        </svg>
      )}
    </button>
  );
}
