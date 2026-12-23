import { Link } from 'react-router-dom';
import { t } from '../../i18n';
import styles from './RoomBanner.module.css';

// The way into the 3D room (/room). The picture is a frame from the room itself (room/hero.mjs)
export default function RoomBanner() {
  return (
    <Link to="/room" className={styles.banner}>
      <picture>
        <source media="(max-width: 700px)" srcSet="/room3d/hero-s.webp" />
        <img src="/room3d/hero.webp" alt="" width="1600" height="640" fetchPriority="high" />
      </picture>
      <span className={styles.text}>
        <b>{t('Enter the room')}</b>
        <span>{t('A night room with a real TV: pick a console and the game comes alive on its screen.')}</span>
      </span>
    </Link>
  );
}
