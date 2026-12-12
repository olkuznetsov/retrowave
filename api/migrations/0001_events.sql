-- Anonymous usage stats (R8.1). No cookies, IPs, accounts or file names are stored.
-- visitor = sha256(daily salt + IP + user agent), so it only counts uniques within one day.
CREATE TABLE events (
  ts      INTEGER NOT NULL,          -- ms since epoch
  day     TEXT    NOT NULL,          -- YYYY-MM-DD (UTC)
  type    TEXT    NOT NULL,          -- view | play
  path    TEXT,                      -- page path, no query string (view)
  console TEXT,                      -- play
  game    TEXT,                      -- play: catalog id or db-<crc>; null for unrecognised own files
  source  TEXT,                      -- play: catalog | recognised | own
  country TEXT,                      -- from Cloudflare (cf.country)
  device  TEXT,                      -- mobile | tablet | desktop
  ref     TEXT,                      -- referrer host, external only (view)
  visitor TEXT                       -- daily anonymous hash
);
CREATE INDEX events_day_type ON events (day, type);
