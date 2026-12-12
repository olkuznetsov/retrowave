// Game of the day: the same for everyone on a given day (Kyiv time), and it walks through the whole
// catalog before any game comes back — a fixed shuffle of all games, one step per day.

const hash = (text) => {
  let h = 2166136261; // FNV-1a
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const keyOf = (pick) => `${pick.consoleData.id}/${pick.game.id}`;

/** Days since 1970-01-01 by the calendar in Kyiv */
export function kyivDay(now = new Date()) {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(now); // 2026-12-13
  return Math.floor(Date.parse(`${ymd}T00:00:00Z`) / 86400000);
}

export function gameOfTheDay(pool, now = new Date()) {
  if (!pool.length) return null;
  const order = [...pool].sort((a, b) => hash(keyOf(a)) - hash(keyOf(b)) || keyOf(a).localeCompare(keyOf(b)));
  return order[kyivDay(now) % order.length];
}

/** Any game but the one shown */
export function luckyPick(pool, except, random = Math.random) {
  const rest = pool.filter(p => !except || keyOf(p) !== keyOf(except));
  const from = rest.length ? rest : pool;
  return from[Math.floor(random() * from.length)];
}
