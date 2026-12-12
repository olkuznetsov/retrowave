// Pages Function: the SPA's index.html with this game's / console's link-preview tags (see edge/og.js).
// Only /console/* and /play/* run it — the rest of the site stays plain static files.
import { withLinkPreview } from '../../edge/og.js';

export const onRequest = (context) => {
  const { request, env } = context;
  if (request.method !== 'GET' && request.method !== 'HEAD') return context.next();
  return withLinkPreview(request, () => env.ASSETS.fetch(new URL('/', request.url)));
};
