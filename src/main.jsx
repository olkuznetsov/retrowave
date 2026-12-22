import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadCatalog } from './data/catalog';
import './styles/global.css';
import { lang } from './i18n';

// A page opened just before a deploy asks for code files that are gone (or not out yet): load the fresh page, once
window.addEventListener('vite:preloadError', (e) => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('retrowave:reloaded') || 0) < 20000) return;
    sessionStorage.setItem('retrowave:reloaded', String(Date.now()));
  } catch { return; }
  e.preventDefault();
  window.location.reload();
});

if (lang === 'uk') document.title = 'RetroWave — ретро-ігри просто в браузері';

// The game catalog (catalog.json on R2) and the app code load in parallel; render once both are here
const [, { default: App }] = await Promise.all([loadCatalog(), import('./App')]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
