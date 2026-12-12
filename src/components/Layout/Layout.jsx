import { lazy, Suspense, useState } from 'react';
import { Outlet } from 'react-router-dom';
import WaveBackground from '../WaveBackground/WaveBackground';
import Navbar from '../Navbar/Navbar';
import MusicToggle from '../MusicToggle/MusicToggle';
import styles from './Layout.module.css';

// Loaded on the first Sign In click, then kept mounted (so its close animation still plays)
const AuthModal = lazy(() => import('../AuthModal/AuthModal'));

export default function Layout() {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalUsed, setAuthModalUsed] = useState(false);

  return (
    <div className={styles.layout}>
      <WaveBackground />
      <Navbar onLoginClick={() => { setAuthModalUsed(true); setAuthModalOpen(true); }} />

      <main className={styles.main}>
        <Outlet />
      </main>

      <MusicToggle />
      {authModalUsed && (
        <Suspense fallback={null}>
          <AuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
