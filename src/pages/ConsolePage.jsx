import { useParams, Link, useNavigate } from 'react-router-dom';
import { getConsole, getGamesForConsole, canPlayOwnRom } from '../data/consoles';
import GameList from '../components/GameList/GameList';
import GameInfo from '../components/GameInfo/GameInfo';
import styles from './ConsolePage.module.css';

export default function ConsolePage() {
  // The selected game lives in the URL (/console/ps1/gran-turismo), so it can be shared with a proper preview
  const { consoleId, gameId } = useParams();
  const navigate = useNavigate();

  const consoleData = getConsole(consoleId);
  const games = getGamesForConsole(consoleId);
  const selectedGame = (gameId && games.find(g => g.id === gameId)) || null;
  const setSelectedGame = (game) => navigate(`/console/${consoleId}/${game.id}`, { replace: true });
  const ownRom = canPlayOwnRom(consoleData);
  const exts = consoleData?.extensions.filter(e => e !== '.cue').join(' / ');
  const playOwn = () => navigate(`/play/${consoleId}/own`);

  if (!consoleData) {
    return (
      <div className={styles.notFound}>
        <h2>Console not found</h2>
        <Link to="/" className="btn-ffx">Back to Consoles</Link>
      </div>
    );
  }

  return (
    <div className={styles.consolePage}>
      {/* Header */}
      <div className={styles.header}>
        <Link to="/" className={styles.backBtn}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          Back
        </Link>
        <div className={styles.headerInfo}>
          <h1 className={styles.consoleTitle}>{consoleData.name}</h1>
          <div className={styles.headerMeta}>
            <span>{consoleData.manufacturer}</span>
            <span>&bull;</span>
            <span>{consoleData.year}</span>
            <span>&bull;</span>
            <span>{games.length} {games.length === 1 ? 'game' : 'games'}</span>
          </div>
        </div>
        {ownRom && games.length > 0 && (
          <button type="button" className={`btn-ffx ${styles.ownBtn}`} onClick={playOwn}>
            Play your own ROM
          </button>
        )}
      </div>

      {games.length === 0 && (
        <div className={`glass-panel ${styles.ownPanel}`}>
          {ownRom ? (
            <>
              <h2>No {consoleData.shortName} games in our library yet</h2>
              <p>Play your own: pick a {exts} file — it stays on your device, nothing is uploaded.
                Saves work as usual and sync to the cloud when you're signed in.</p>
              {consoleData.threads && (
                <p>{consoleData.shortName} runs in Chrome, Edge or Firefox on a computer or Android — not in Safari or on
                  iPhone/iPad yet. It's demanding: a recent computer helps.</p>
              )}
              {consoleData.ownBios && (
                <p>{consoleData.shortName} also needs its BIOS ({consoleData.ownBios.files[0]}) — you pick your own
                  dump once, and it's kept on this device only.</p>
              )}
              <button type="button" className={`btn-ffx ${styles.ownBtnBig}`} onClick={playOwn}>
                Play your own ROM
              </button>
            </>
          ) : (
            <>
              <h2>{consoleData.shortName} is coming soon</h2>
              <p>This console can't run here yet.</p>
            </>
          )}
        </div>
      )}

      {/* Split Panel */}
      {games.length > 0 && (
      <div className={styles.splitPanel}>
        {/* Left — Game List */}
        <div className={`glass-panel ${styles.leftPanel}`}>
          <GameList
            games={games}
            consoleId={consoleId}
            selectedGameId={selectedGame?.id}
            onSelectGame={setSelectedGame}
          />
        </div>

        {/* Right — Game Info */}
        <div className={`glass-panel ${styles.rightPanel}`}>
          <GameInfo
            game={selectedGame}
            consoleId={consoleId}
            consoleName={consoleData.shortName}
          />
        </div>
      </div>
      )}
    </div>
  );
}
