// workers.dev mirror: static assets, except /console/* and /play/* (run_worker_first in wrangler.mirror.jsonc),
// which get the SPA's index.html with per-game link-preview tags — same as the Pages Functions (edge/og.js).
import { withLinkPreview } from './og.js';

export default {
  fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return env.ASSETS.fetch(request);
    return withLinkPreview(request, () => env.ASSETS.fetch(new URL('/', request.url)));
  },
};
