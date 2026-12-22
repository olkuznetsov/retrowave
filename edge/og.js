// Link previews per game/console. Crawlers (Telegram, Threads, X…) don't run JavaScript, so the SPA's index.html
// gets its <title> and Open Graph tags rewritten at the edge for /console/<console>[/<game>] and /play/<console>/<game>.
// Used by the Pages Functions (functions/console, functions/play, functions/room) and the workers.dev mirror (edge/mirror-worker.js).
import { getConsole } from '../src/data/consoles.js';

const CANONICAL = 'https://retrowave.askuznetsov6996.workers.dev'; // see edge/sitemap.js

const R2 = 'https://pub-44598954bf774754af38263b7890873b.r2.dev';
const ROUTE = /^\/(console|play)\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?\/?$/;

let cached = { at: 0, catalog: null };
export async function loadCatalog() {
  if (cached.catalog && Date.now() - cached.at < 60_000) return cached.catalog;
  try {
    const res = await fetch(`${R2}/catalog.json`, { cf: { cacheTtl: 60 } });
    if (res.ok) cached = { at: Date.now(), catalog: await res.json() };
  } catch { /* keep the last one */ }
  return cached.catalog;
}

const abs = (path) => (!path ? null : /^https?:\/\//.test(path) ? path : `${R2}/${path}`);

export async function metaFor(url) {
  if (/^\/room\/?$/.test(url.pathname)) {
    return {
      title: 'The 3D room — play retro games on a CRT TV · RetroWave',
      ogTitle: 'RetroWave: the room',
      description: 'A night room with retro consoles, a CRT TV and a cat asleep on it. Pick a console: the game runs on the TV and its light fills the room. In your browser, nothing to install.',
      image: `${url.origin}/room3d/og.jpg`,
      imageWide: true,
      imageAlt: 'A dark room lit by a neon sign, a CRT TV and an arcade machine',
      url: `${url.origin}/room`,
      canonical: `${CANONICAL}/room`,
    };
  }
  const m = ROUTE.exec(url.pathname);
  if (!m) return null;
  const [, , consoleId, gameId] = m;
  const consoleData = getConsole(consoleId);
  if (!consoleData) return null;
  const games = (await loadCatalog())?.games?.[consoleId] || [];
  const game = gameId ? games.find(g => g.id === gameId) : null;
  const pageUrl = `${url.origin}${url.pathname}`;
  // Search engines: one address per page (the player itself is not indexed — robots.txt)
  const canonical = `${CANONICAL}${url.pathname.replace(/^\/play\//, '/console/').replace(/\/$/, '')}`;

  if (game) {
    const facts = [consoleData.name, game.year, game.genre].filter(Boolean).join(' · ');
    return {
      title: `${game.title} — play in your browser · RetroWave`,
      ogTitle: game.title,
      description: `${facts}. ${game.description || ''} Play it free in your browser on RetroWave — saves sync across devices.`.replace(/\s+/g, ' ').trim(),
      image: abs(game.og) || abs(game.cover),
      imageWide: Boolean(game.og),
      imageAlt: `${game.title} — ${consoleData.name}`,
      url: pageUrl,
      canonical,
    };
  }
  const count = games.length;
  return {
    title: `${consoleData.name} games in your browser · RetroWave`,
    ogTitle: `${consoleData.name} — RetroWave`,
    description: count
      ? `${count} ${consoleData.shortName} game${count === 1 ? '' : 's'} to play free in your browser, or play your own ROMs. ${consoleData.description}`
      : `Play your own ${consoleData.shortName} games in your browser — nothing to install. ${consoleData.description}`,
    image: null, // the site-wide card
    url: pageUrl,
    canonical,
  };
}

const setContent = (value) => ({ element(el) { el.setAttribute('content', value); } });

/** @param {Request} request @param {() => Promise<Response>} indexHtml the SPA's index.html */
export async function withLinkPreview(request, indexHtml) {
  const res = await indexHtml();
  const meta = await metaFor(new URL(request.url)).catch(() => null);
  if (!meta || !res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return res;

  let rewriter = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(meta.title); } })
    .on('meta[name="description"]', setContent(meta.description))
    .on('meta[property="og:title"]', setContent(meta.ogTitle))
    .on('meta[property="og:description"]', setContent(meta.description))
    .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', meta.canonical); } })
    .on('head', { element(el) { el.append(`<meta property="og:url" content="${meta.url.replace(/"/g, '&quot;')}" />`, { html: true }); } });
  if (meta.image) {
    rewriter = rewriter
      .on('meta[property="og:image"]', setContent(meta.image))
      .on('meta[property="og:image:alt"]', setContent(meta.imageAlt))
      .on('meta[name="twitter:card"]', setContent(meta.imageWide ? 'summary_large_image' : 'summary'));
    if (!meta.imageWide) {
      // A cover, not a 1200x630 card: drop the size hints of the default image
      rewriter = rewriter
        .on('meta[property="og:image:width"]', { element(el) { el.remove(); } })
        .on('meta[property="og:image:height"]', { element(el) { el.remove(); } });
    }
  }
  const out = rewriter.transform(res);
  const headers = new Headers(out.headers);
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return new Response(out.body, { status: out.status, headers });
}
