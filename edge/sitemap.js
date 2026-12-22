// /sitemap.xml built from catalog.json at request time, so new games are listed without a deploy.
// URLs use the workers.dev mirror — the canonical address (*.pages.dev doesn't resolve in Ukraine).
import { CONSOLES } from '../src/data/consoles.js';
import { loadCatalog } from './og.js';

export const CANONICAL_ORIGIN = 'https://retrowave.askuznetsov6996.workers.dev';

export async function sitemap() {
  const catalog = await loadCatalog();
  const lastmod = (catalog?.updatedAt || new Date().toISOString()).slice(0, 10);
  const urls = [`${CANONICAL_ORIGIN}/`, `${CANONICAL_ORIGIN}/room`];
  for (const c of CONSOLES) urls.push(`${CANONICAL_ORIGIN}/console/${c.id}`);
  for (const [consoleId, games] of Object.entries(catalog?.games || {})) {
    for (const g of games) urls.push(`${CANONICAL_ORIGIN}/console/${consoleId}/${g.id}`);
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    urls.map(u => `  <url><loc>${u}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')
  }\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
