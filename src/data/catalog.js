// The playable catalog: catalog.json on R2, loaded once before the app renders (src/main.jsx).
// Edit it with `npm run upload` (scripts/catalog-upload.mjs); verify with `npm run check:catalog`.
//   { "updatedAt": "...", "featured": ["<console>/<id>", …],
//     "games": { "<console id>": [{ id, title, rom, size, cover, og, year, genre, description, author?, license?, source? }] } }
// rom/cover are bucket keys ("roms/ps1/x.chd") — made absolute here.

const R2 = import.meta.env?.VITE_R2_PUBLIC_URL || 'https://pub-44598954bf774754af38263b7890873b.r2.dev';

/** console id → games. Filled in place by loadCatalog(), so imports made before it see the data. */
export const GAMES = {};
/** "Try these" on the home page: [{ consoleId, gameId }] in order (catalog.json `featured`, "console/id"). */
export const FEATURED = [];
let loadError = null;

const absolute = (path) => (!path ? null : /^https?:\/\//.test(path) ? path : `${R2}/${path}`);

export async function loadCatalog() {
  try {
    const res = await fetch(`${R2}/catalog.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`catalog.json: HTTP ${res.status}`);
    const { games, featured } = await res.json();
    for (const key of featured || []) {
      const [consoleId, gameId] = key.split('/');
      FEATURED.push({ consoleId, gameId });
    }
    for (const [consoleId, list] of Object.entries(games || {})) {
      GAMES[consoleId] = list.map(g => ({ ...g, rom: absolute(g.rom), cover: absolute(g.cover) }));
    }
  } catch (err) {
    console.error('Could not load the game catalog:', err);
    loadError = err;
  }
}

export const catalogFailed = () => Boolean(loadError);
