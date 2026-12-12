// How big a game's download is, said the way a player cares about it.
import { t } from '../i18n.js';
const CACHED_UP_TO = 50 * 1024 * 1024; // EJS_CacheLimit in src/emulator/main.js

export function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return t('{n} KB', { n: Math.max(1, Math.round(bytes / 1024)) });
  const mb = bytes / (1024 * 1024);
  return t('{n} MB', { n: mb < 10 ? mb.toFixed(1) : Math.round(mb) });
}

const onMobileData = () => {
  const c = navigator.connection;
  return Boolean(c && (c.saveData || c.type === 'cellular'));
};

/** { size: '452 MB', note: '…', big: bool } or null when the size isn't known */
export function downloadInfo(bytes) {
  if (!bytes) return null;
  const size = formatSize(bytes);
  if (bytes <= CACHED_UP_TO) {
    return { size, big: false, note: bytes < 5 * 1024 * 1024 ? t('starts in seconds') : t('saved in your browser after the first play') };
  }
  return {
    size,
    big: true,
    note: onMobileData()
      ? t("you're on mobile data — better wait for Wi-Fi")
      : t('Wi-Fi recommended — it downloads again each time you play'),
  };
}
