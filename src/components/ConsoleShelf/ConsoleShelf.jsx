import { Link } from 'react-router-dom';
import { CONSOLES, getGamesForConsole, canPlayOwnRom } from '../../data/consoles';
import { catalogFailed } from '../../data/catalog';
import styles from './ConsoleShelf.module.css';
import { t, count } from '../../i18n';

// Every machine at once: the ones with games in front, the rest (bring your own ROM) smaller below.
// The pictures are path-traced from our own 3D models — room/src/icons.cpp
export default function ConsoleShelf() {
  const all = CONSOLES.map(c => ({ ...c, games: getGamesForConsole(c.id).length }));
  const ready = all.filter(c => c.games > 0);
  const own = all.filter(c => c.games === 0 && canPlayOwnRom(c));

  const item = (c, i, big) => (
    <li key={c.id}>
      <Link to={`/console/${c.id}`} className={styles.item}>
        <img
          src={c.image.replace('.webp', '-s.webp')}
          srcSet={`${c.image.replace('.webp', '-s.webp')} 240w, ${c.image} 480w`}
          sizes={big ? '(max-width: 900px) 46vw, 250px' : '120px'}
          alt="" width="480" height="360" loading={big && i < 4 ? 'eager' : 'lazy'} />
        <span className={styles.name}>{big ? c.name : c.shortName}</span>
        {big && <span className={styles.meta}>{c.year} · <b>{count(c.games, 'game')}</b></span>}
      </Link>
    </li>
  );

  return (
    <section className={styles.shelf}>
      <h1 className={styles.title}>{t('Choose Your Console')}</h1>
      {catalogFailed() && <p className={styles.lead}>{t("The game catalog didn't load — check your connection and refresh. Your own ROMs still work.")}</p>}
      {ready.length > 0 && <ul className={styles.big}>{ready.map((c, i) => item(c, i, true))}</ul>}
      {own.length > 0 && (
        <>
          <h2 className={styles.sub}>{t('With your own ROMs')}</h2>
          <p className={styles.lead}>{t('These run here too: open a console and pick a file. It stays on your device.')}</p>
          <ul className={styles.small}>{own.map((c, i) => item(c, i, false))}</ul>
        </>
      )}
    </section>
  );
}
