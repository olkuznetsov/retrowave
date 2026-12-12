// Anonymous usage stats from D1 (R8.1), in the terminal.
//   npm run stats            (last 30 days)     npm run stats -- 7
import { execFileSync } from 'node:child_process';

const days = Math.min(Math.max(Number(process.argv[2]) || 30, 1), 400);
const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
const sql = (query) => JSON.parse(execFileSync('npx', [
  'wrangler', 'd1', 'execute', 'retrowave-stats', '--remote', '--json', '--config', 'api/wrangler.jsonc',
  '--command', query.replaceAll('$SINCE', `'${since}'`),
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))[0].results;

const table = (title, rows) => {
  console.log(`\n${title}`);
  if (!rows.length) return console.log('  —');
  console.table(rows);
};

console.log(`RetroWave stats since ${since} (${days} days, UTC)`);
table('Per day', sql(`SELECT day, SUM(type = 'view') AS views, COUNT(DISTINCT CASE WHEN type = 'view' THEN visitor END) AS visitors,
  SUM(type = 'play') AS plays, SUM(type = 'error') AS errors FROM events WHERE day >= $SINCE GROUP BY day ORDER BY day`));
table('Plays by source', sql(`SELECT source, COUNT(*) AS plays FROM events WHERE type = 'play' AND day >= $SINCE GROUP BY source ORDER BY plays DESC`));
table('Top games', sql(`SELECT console, COALESCE(title, game) AS game, source, COUNT(*) AS plays FROM events WHERE type = 'play' AND day >= $SINCE
  GROUP BY console, 2, source ORDER BY plays DESC LIMIT 20`));
table('Countries (visitor-days)', sql(`SELECT country, COUNT(DISTINCT day || visitor) AS visitors FROM events WHERE day >= $SINCE
  GROUP BY country ORDER BY visitors DESC LIMIT 15`));
table('Devices (visitor-days)', sql(`SELECT device, COUNT(DISTINCT day || visitor) AS visitors FROM events WHERE day >= $SINCE GROUP BY device ORDER BY visitors DESC`));
table('Referrers', sql(`SELECT ref, COUNT(*) AS views FROM events WHERE type = 'view' AND ref IS NOT NULL AND day >= $SINCE
  GROUP BY ref ORDER BY views DESC LIMIT 15`));
table('Pages', sql(`SELECT path, COUNT(*) AS views FROM events WHERE type = 'view' AND day >= $SINCE GROUP BY path ORDER BY views DESC LIMIT 15`));
table('Emulator errors', sql(`SELECT kind, message, console, core, browser, COUNT(*) AS count, MAX(day) AS last FROM events
  WHERE type = 'error' AND day >= $SINCE GROUP BY kind, message, console, core, browser ORDER BY count DESC LIMIT 20`));
