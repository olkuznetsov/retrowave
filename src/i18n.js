// Interface language: English or Ukrainian. Picked once per page load — the player's choice (navbar EN/УКР,
// kept in localStorage), else the browser's language. Keys are the English strings themselves; Ukrainian lives
// in src/i18n/uk.js (tests/i18n.test.mjs checks that every t('…') in the code has a translation).
import UK from './i18n/uk.js';

const STORAGE_KEY = 'retrowave:lang';

function detect() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'uk' || saved === 'en') return saved;
  } catch { /* private mode */ }
  const langs = typeof navigator === 'undefined' ? [] : navigator.languages || [navigator.language];
  return langs.some(l => /^uk\b/i.test(l || '')) ? 'uk' : 'en';
}

export const lang = detect();
if (typeof document !== 'undefined') document.documentElement.lang = lang;

export function setLang(next) {
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode */ }
  location.reload();
}

/** t('Play Now') · t('Saved {n} games', { n: 3 }) */
export function t(text, vars) {
  const s = lang === 'uk' ? (UK[text] ?? text) : text;
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '')) : s;
}

const NOUNS = {
  game: { en: ['game', 'games'], uk: ['гра', 'гри', 'ігор'] },
  system: { en: ['system', 'systems'], uk: ['система', 'системи', 'систем'] },
  error: { en: ['error', 'errors'], uk: ['помилка', 'помилки', 'помилок'] },
};

// Ukrainian: 1 гра, 2–4 гри, 5+ ігор (but 11–14 ігор)
function ukForm(n) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (b === 1 && a !== 11) return 0;
  if (b >= 2 && b <= 4 && (a < 12 || a > 14)) return 1;
  return 2;
}

/** count(7, 'game') → "7 games" / "7 ігор" */
export function count(n, noun) {
  const forms = NOUNS[noun][lang];
  return `${n} ${lang === 'uk' ? forms[ukForm(n)] : forms[n === 1 ? 0 : 1]}`;
}

/** A catalog game's description in the interface language (catalog entries may carry descriptionUk) */
export const describe = (game) => (lang === 'uk' && game?.descriptionUk) || game?.description || '';
