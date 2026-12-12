import ConsoleCarousel from '../components/ConsoleCarousel/ConsoleCarousel';
import MyGames from '../components/MyGames/MyGames';
import FeaturedGames from '../components/FeaturedGames/FeaturedGames';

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
      <FeaturedGames />
      <p style={footer}>
        <a href="/privacy.html" style={{ color: 'inherit' }}>Privacy</a> · No ads, no tracking cookies
      </p>
    </>
  );
}
