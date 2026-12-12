import ConsoleCarousel from '../components/ConsoleCarousel/ConsoleCarousel';
import MyGames from '../components/MyGames/MyGames';

export default function HomePage() {
  return (
    <>
      <ConsoleCarousel />
      <MyGames limit={6} />
    </>
  );
}
