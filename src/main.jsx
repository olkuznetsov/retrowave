import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadCatalog } from './data/catalog';
import './styles/global.css';
import { lang } from './i18n';

if (lang === 'uk') document.title = 'RetroWave — ретро-ігри просто в браузері';

// The game catalog (catalog.json on R2) and the app code load in parallel; render once both are here
const [, { default: App }] = await Promise.all([loadCatalog(), import('./App')]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
