import ConsoleCarousel from '../components/ConsoleCarousel/ConsoleCarousel';
import MyGames from '../components/MyGames/MyGames';
import FeaturedGames from '../components/FeaturedGames/FeaturedGames';
import GameOfTheDay from '../components/GameOfTheDay/GameOfTheDay';
import { t, lang } from '../i18n';

const footer = {
  textAlign: 'center',
  margin: '48px 0 24px',
  fontSize: '0.8rem',
  color: 'var(--text-muted)',
};

export default function HomePage() {
  return (
    <>
      <ConsoleCarousel />
      <MyGames limit={6} />
      <GameOfTheDay />
      <FeaturedGames />
      <p style={footer}>
        <a href={lang === 'uk' ? '/privacy-uk.html' : '/privacy.html'} style={{ color: 'inherit' }}>{t('Privacy')}</a> · {t('No ads, no tracking cookies')}
      </p>
    </>
  );
}
