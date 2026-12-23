import { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigationType } from 'react-router-dom';
import { track } from './lib/track';
import { AuthProvider } from './context/AuthContext';
import { MusicProvider } from './context/MusicContext';
import Layout from './components/Layout/Layout';
import HomePage from './pages/HomePage';

// Only the home page ships in the first load; the rest (and Firestore with them) load on visit
const ConsolePage = lazy(() => import('./pages/ConsolePage'));
const PlayPage = lazy(() => import('./pages/PlayPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const RoomPage = lazy(() => import('./pages/RoomPage'));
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

// A new page starts at its top (Back returns to where you were). Picking a game in a console's list is not a new page
function TopOfPage() {
  const page = useLocation().pathname.split('/').slice(0, 3).join('/'); const how = useNavigationType(); const last = useRef(page);
  useEffect(() => { if (page === last.current) return; last.current = page; if (how !== 'POP') window.scrollTo(0, 0); }, [page, how]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <PageViews />
      <TopOfPage />
      <AuthProvider>
        <MusicProvider>
            <Suspense fallback={null}>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/console/:consoleId" element={<ConsolePage />} />
                <Route path="/console/:consoleId/:gameId" element={<ConsolePage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/stats" element={<StatsPage />} />
              </Route>
              <Route path="/room" element={<RoomPage />} />
              {/* PlayPage renders fullscreen without Layout */}
              <Route path="/play/:consoleId/:gameId" element={<PlayPage />} />
            </Routes>
            </Suspense>
        </MusicProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
