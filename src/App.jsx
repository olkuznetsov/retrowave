import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { AuthProvider } from './context/AuthContext';
import { MusicProvider } from './context/MusicContext';
import Layout from './components/Layout/Layout';
import HomePage from './pages/HomePage';

// Only the home page ships in the first load; the rest (and Firestore with them) load on visit
const ConsolePage = lazy(() => import('./pages/ConsolePage'));
const PlayPage = lazy(() => import('./pages/PlayPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <MusicProvider>
          <AnimatePresence mode="wait">
            <Suspense fallback={null}>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/console/:consoleId" element={<ConsolePage />} />
                <Route path="/profile" element={<ProfilePage />} />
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
