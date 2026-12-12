import { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { track } from './lib/track';
import { AnimatePresence } from 'framer-motion';
import { AuthProvider } from './context/AuthContext';
import { MusicProvider } from './context/MusicContext';
import Layout from './components/Layout/Layout';
import HomePage from './pages/HomePage';

// Only the home page ships in the first load; the rest (and Firestore with them) load on visit
const ConsolePage = lazy(() => import('./pages/ConsolePage'));
const PlayPage = lazy(() => import('./pages/PlayPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const StatsPage = lazy(() => import('./pages/StatsPage'));

// One anonymous "view" per page (path only — query strings can hold file names); the referrer on the first one
function PageViews() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    track('view', { path: pathname, ...(first.current && document.referrer ? { ref: document.referrer } : {}) });
    first.current = false;
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <PageViews />
      <AuthProvider>
        <MusicProvider>
          <AnimatePresence mode="wait">
            <Suspense fallback={null}>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/console/:consoleId" element={<ConsolePage />} />
                <Route path="/console/:consoleId/:gameId" element={<ConsolePage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/stats" element={<StatsPage />} />
              </Route>
              {/* PlayPage renders fullscreen without Layout */}
              <Route path="/play/:consoleId/:gameId" element={<PlayPage />} />
            </Routes>
            </Suspense>
          </AnimatePresence>
        </MusicProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
