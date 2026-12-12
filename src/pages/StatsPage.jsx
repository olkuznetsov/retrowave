import { useEffect, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { getGame, getConsole } from '../data/consoles';
import styles from './StatsPage.module.css';

const API = import.meta.env.VITE_SAVES_API || 'https://retrowave-api.askuznetsov6996.workers.dev';

// Anonymous usage stats (R8.1) — for admins only (the API checks the Firebase uid against ADMIN_UIDS).
export default function StatsPage() {
  const { user, loading } = useAuth();
  const [days, setDays] = useState(30);
  const [state, setState] = useState({ status: 'idle' });

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API}/stats?days=${days}`, { headers: { Authorization: `Bearer ${await user.getIdToken()}` } });
        const data = await res.json();
        if (!cancelled) setState(res.ok ? { status: 'ok', data } : { status: 'denied', uid: data.uid, error: data.error });
      } catch (err) {
        if (!cancelled) setState({ status: 'error', error: err.message });
      }
    })();
    return () => { cancelled = true; };
  }, [user, days]);

  if (loading) return null;
  if (!user) return <div className={styles.page}><h1>Stats</h1><p>Sign in first.</p></div>;
  if (state.status === 'denied') {
    return (
      <div className={styles.page}>
        <h1>Stats</h1>
        <p>This account isn't an admin. Its id: <code>{state.uid}</code></p>
        <p className={styles.muted}>To allow it: <code>npx wrangler secret put ADMIN_UIDS --config api/wrangler.jsonc</code></p>
      </div>
    );
  }
  if (state.status === 'error') return <div className={styles.page}><h1>Stats</h1><p>Could not load: {state.error}</p></div>;
  if (state.status !== 'ok') return <div className={styles.page}><h1>Stats</h1><p className={styles.muted}>Loading…</p></div>;

  const d = state.data;
  const sum = (k) => d.perDay.reduce((a, r) => a + (r[k] || 0), 0);
  const maxViews = Math.max(1, ...d.perDay.map(r => r.views || 0));
  const gameName = (r) => {
    if (!r.game) return 'Unrecognised own file';
    return r.title || getGame(r.console, r.game)?.title || r.game;
  };

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h1>Stats</h1>
        <div className={styles.range}>
          {[7, 30, 90, 365].map(n => (
            <button key={n} type="button" className={n === days ? styles.active : ''} onClick={() => setDays(n)}>{n}d</button>
          ))}
        </div>
      </div>
      <p className={styles.muted}>Anonymous: no cookies, IPs or accounts. Visitors are unique per day. Since {d.since} (UTC).</p>

      <div className={styles.tiles}>
        <div><b>{sum('views')}</b><span>page views</span></div>
        <div><b>{sum('visitors')}</b><span>visitor-days</span></div>
        <div><b>{sum('plays')}</b><span>game starts</span></div>
        <div><b>{sum('errors')}</b><span>emulator errors</span></div>
      </div>

      <h2>Per day</h2>
      <div className={styles.chart}>
        {d.perDay.map(r => (
          <div key={r.day} className={styles.barCol} title={`${r.day}: ${r.views} views, ${r.visitors} visitors, ${r.plays} plays, ${r.errors || 0} errors`}>
            <div className={styles.bar} style={{ height: `${((r.views || 0) / maxViews) * 100}%` }} />
            <span>{r.day.slice(5)}</span>
          </div>
        ))}
        {!d.perDay.length && <p className={styles.muted}>No data yet.</p>}
      </div>

      <div className={styles.grid}>
        <Table title="Top games" rows={d.topGames} cols={[['Game', gameName], ['Console', r => getConsole(r.console)?.shortName || r.console], ['How', r => r.source], ['Starts', r => r.plays]]} />
        <Table title="Starts by source" rows={d.sources} cols={[['Source', r => r.source], ['Starts', r => r.plays]]} />
        <Table title="Countries" rows={d.countries} cols={[['Country', r => r.country || '?'], ['Visitor-days', r => r.visitors]]} />
        <Table title="Devices" rows={d.devices} cols={[['Device', r => r.device], ['Visitor-days', r => r.visitors]]} />
        <Table title="Referrers" rows={d.refs} cols={[['From', r => r.ref], ['Views', r => r.views]]} />
        <Table title="Pages" rows={d.pages} cols={[['Path', r => r.path || '?'], ['Views', r => r.views]]} />
      </div>

      <div className={styles.wide}>
        <Table title="Emulator errors (grouped)" rows={d.errors || []} cols={[
          ['Kind', r => r.kind], ['Message', r => r.message], ['Console', r => getConsole(r.console)?.shortName || r.console || '?'],
          ['Core', r => r.core], ['Browser', r => r.browser], ['Last', r => r.last], ['Count', r => r.count],
        ]} />
        <Table title="Latest errors" rows={d.recentErrors || []} cols={[
          ['When', r => new Date(r.ts).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })],
          ['Kind', r => r.kind], ['Message', r => r.message], ['Game', r => (r.game ? r.title || getGame(r.console, r.game)?.title || r.game : r.source === 'own' ? 'own file' : '—')],
          ['Browser', r => `${r.browser || '?'} · ${r.device || '?'}`], ['Country', r => r.country || '?'],
        ]} />
      </div>
    </div>
  );
}

function Table({ title, rows, cols }) {
  return (
    <section className={`glass-panel ${styles.card}`}>
      <h2>{title}</h2>
      {rows.length === 0 ? <p className={styles.muted}>—</p> : (
        <table>
          <thead><tr>{cols.map(([h]) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => <tr key={i}>{cols.map(([h, f]) => <td key={h}>{f(r)}</td>)}</tr>)}
          </tbody>
        </table>
      )}
    </section>
  );
}
