// Anonymous usage stats → retrowave-api /event (R8.1). No cookies; the Worker stores no IP or account.
// Skipped when the browser sends Do Not Track, and on localhost unless VITE_TRACK_LOCAL is set.
const API = import.meta.env?.VITE_SAVES_API || 'https://retrowave-api.askuznetsov6996.workers.dev';

export function track(type, data = {}) {
  try {
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !import.meta.env?.VITE_TRACK_LOCAL) return;
    const body = JSON.stringify({ type, ...data });
    // text/plain needs no CORS preflight, and a beacon survives the page closing
    if (!navigator.sendBeacon?.(`${API}/event`, new Blob([body], { type: 'text/plain' }))) {
      fetch(`${API}/event`, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {});
    }
  } catch {
    /* stats must never break the site */
  }
}
