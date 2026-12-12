import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useFavorites } from '../hooks/useFavorites';
import { getConsole, getGame } from '../data/consoles';
import GameCover from '../components/GameCover/GameCover';
import MyGames from '../components/MyGames/MyGames';
import styles from './ProfilePage.module.css';
import { t } from '../i18n';

export default function ProfilePage() {
  const { user } = useAuth();
  const { favorites } = useFavorites();
  const navigate = useNavigate();

  // Favorites whose game is still in the catalog — removed games are skipped and not counted
  const shownFavorites = favorites
    .map(fav => ({ fav, consoleData: getConsole(fav.consoleId), game: getGame(fav.consoleId, fav.gameId) }))
    .filter(({ consoleData, game }) => consoleData && game);

  if (!user) {
    // "My games" lives on this device too, so it's shown (and manageable) without an account
    return (
      <div className={styles.profilePage}>
        <div className={styles.notLoggedIn}>
          <h2>{t('Sign in to view your profile')}</h2>
          <p>{t('Create an account to save your favorite games, keep saves in the cloud and see My games on every device.')}</p>
        </div>
        <MyGames variant="manage" />
      </div>
    );
  }

  return (
    <div className={styles.profilePage}>
      {/* User Header */}
      <div className={styles.userHeader}>
        <div className={styles.avatar}>
          {user.displayName?.[0]?.toUpperCase() || user.email?.[0]?.toUpperCase() || '?'}
        </div>
        <div>
          <h1 className={styles.userName}>
            {user.displayName || user.email?.split('@')[0]}
          </h1>
          <p className={styles.userEmail}>{user.email}</p>
        </div>
      </div>

      <MyGames variant="manage" />

      {/* Favorites Section */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="#ff6b9d" stroke="#ff6b9d" strokeWidth="2">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
          {t('Favorite Games')} ({shownFavorites.length})
        </h2>

        {shownFavorites.length === 0 ? (
          <div className={styles.emptyFavs}>
            <p>{t('No favorites yet.')}</p>
            <p className={styles.emptyHint}>
              {t('Browse consoles and click the heart icon to add games!')}
            </p>
          </div>
        ) : (
          <div className={styles.favsGrid}>
            {shownFavorites.map(({ fav, consoleData, game }) => {
              return (
                <div
                  key={fav.id}
                  className={`glass-panel ${styles.favCard}`}
                  onClick={() => navigate(`/console/${fav.consoleId}/${fav.gameId}`)}
                >
                  <div className={styles.favCover}>
                    <GameCover
                      src={game.cover}
                      alt={game.title}
                      className={styles.favCoverImage}
                      fallback={<span>{game.title.substring(0, 2).toUpperCase()}</span>}
                    />
                  </div>
                  <div className={styles.favInfo}>
                    <h4 className={styles.favTitle}>{game.title}</h4>
                    <span className={styles.favConsole}>{consoleData.shortName}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
