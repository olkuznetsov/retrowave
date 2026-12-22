// STAR KITE — the game inside the arcade cabinet. An original little shooter: you fly a kite at star height; it throws
// stars, and its long tail is a whip — anything it brushes at speed gets cut. 176x132, sixteen colours, no assets.
const W = 176; const H = 132;
const PAL = { '.': null, 0: '#0b0a1f', 1: '#1c1a4a', 2: '#3b2f86', 3: '#7a3fb5', 4: '#d9468f', 5: '#ff7a5c', 6: '#ffb84d', 7: '#fff1a6', 8: '#ffffff', 9: '#9fe8ff', a: '#3fb7e8', b: '#1f6fb5', c: '#2fd6a3', d: '#8a86b8', e: '#4a4680' };
const SPR = {
  kite: ['....5....', '...565...', '..56765..', '.5677765.', '567787765', '.4677764.', '..46764..', '...464...', '....4....'],
  moth: [['3.......3', '43.....34', '443.d.344', '.443d344.', '..34843..', '...3d3...', '....d....'], ['.........', '...3d3...', '.4438344.', '44438d344', '.33.d.33.', '....d....', '....d....']],
  jelly: [['..aaaa..', '.a9999a.', 'a998899a', 'a999999a', 'aaaaaaaa', '.b.b.b..', '..b.b.b.', '.b.b.b..'], ['..aaaa..', '.a9999a.', 'a998899a', 'a999999a', 'aaaaaaaa', '..b.b.b.', '.b.b.b..', '..b.b.b.']],
  comet: ['.77.', '7887', '7887', '6776', '.66.', '.5..', '..5.', '.4..'],
  owl: [['..22........22..', '.2332......2332.', '.23332222223332.', '2333333333333332', '2337773333777332', '2377077337707732', '2337773663777332', '2333333663333332', '2333333333333332', '.23233233233232.', '.22323323323322.', '..223233323322..', '...2222222222...', '....66....66....']],
  star: ['.7.', '787', '.7.'], shot: ['.4.', '484', '.4.'], ribbon: ['4.4', '.8.', '4.4', '4.4'], heart: ['.4.4.', '44844', '44444', '.444.', '..4..'],
};
const F = { A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [7, 5, 5, 5, 7], P: [7, 5, 7, 4, 4], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2], 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [6, 1, 2, 4, 7], 3: [6, 1, 2, 1, 6], 4: [5, 5, 7, 1, 1], 5: [7, 4, 6, 1, 6], 6: [3, 4, 7, 5, 7], 7: [7, 1, 2, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 6], '!': [2, 2, 2, 0, 2], '-': [0, 0, 7, 0, 0], ' ': [0, 0, 0, 0, 0] };

export function createStarKite(beep = () => {}) {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const g = canvas.getContext('2d', { willReadFrequently: false });
  const bake = (rows) => { const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length; const x = c.getContext('2d'); rows.forEach((r, y) => [...r].forEach((k, i) => { if (PAL[k]) { x.fillStyle = PAL[k]; x.fillRect(i, y, 1, 1); } })); return c; };
  const I = Object.fromEntries(Object.entries(SPR).map(([k, v]) => [k, Array.isArray(v[0]) ? v.map(bake) : [bake(v)]]));
  const flash = Object.fromEntries(Object.entries(SPR).map(([k, v]) => [k, (Array.isArray(v[0]) ? v : [v]).map((r) => bake(r.map((q) => q.replace(/[^.]/g, '8'))))]));
  const stars = Array.from({ length: 70 }, (_, i) => ({ x: Math.random() * W, y: Math.random() * H, z: 1 + (i % 3) }));
  const clouds = Array.from({ length: 5 }, (_, i) => ({ x: Math.random() * W, y: i * 32, w: 30 + Math.random() * 34 }));
  let hi = 0; try { hi = Number(localStorage.getItem('retrowave:starkite')) || 0; } catch { /* private mode */ }
  let s; const rnd = (a, b) => a + Math.random() * (b - a);
  function reset(demo) { s = { demo, t: 0, x: W / 2, y: H - 34, vx: 0, vy: 0, lives: 3, score: 0, shots: [], foes: [], bad: [], fx: [], drops: [], cool: 0, inv: 1.5, tail: [], len: 13, spawn: 1, wave: 0, combo: 0, comboT: 0, over: 0, boss: null, nextBoss: 45, shake: 0 }; for (let i = 0; i < 26; i++) s.tail.push({ x: s.x, y: s.y + i * 3, px: s.x, py: s.y + i * 3 }); }
  reset(true);
  const text = (str, x, y, col, k = 1) => { g.fillStyle = col; let cx = x; for (const ch of str) { const r = F[ch] || F[' ']; for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (r[j] & (4 >> i)) g.fillRect(cx + i * k, y + j * k, k, k); cx += 4 * k; } };
  const mid = (str, y, col, k = 1) => text(str, Math.round((W - str.length * 4 * k + k) / 2), y, col, k);
  const boom = (x, y, n, cols) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28); const v = rnd(12, 62); s.fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: rnd(0.25, 0.7), c: cols[i % cols.length] }); } };
  const kill = (f, whip) => { f.dead = true; s.comboT = 2; s.combo = Math.min(9, s.combo + 1); const pts = f.pts * (whip ? 2 : 1) * s.combo; s.score += pts; boom(f.x, f.y, f.k === 'owl' ? 90 : 14, whip ? ['#ffb84d', '#fff1a6', '#ff7a5c'] : ['#9fe8ff', '#ffffff', '#d9468f']); s.fx.push({ x: f.x, y: f.y, vx: 0, vy: -14, t: 0.7, txt: String(pts) }); if (!s.demo) beep(whip ? 620 : 420, 0.07, 'square', whip ? 1240 : 160); if (f.k === 'owl') { s.boss = null; s.nextBoss = s.t + 55; s.shake = 0.6; } if (Math.random() < (f.k === 'owl' ? 1 : 0.09)) s.drops.push({ x: f.x, y: f.y, k: Math.random() < 0.35 ? 'heart' : 'ribbon' }); };
  const hurt = () => { if (s.inv > 0 || s.over) return; s.lives--; s.inv = 2; s.shake = 0.35; s.combo = 0; boom(s.x, s.y, 26, ['#ff7a5c', '#d9468f', '#fff1a6']); if (!s.demo) beep(180, 0.3, 'sawtooth', 50); if (s.lives <= 0) { s.over = 0.01; if (!s.demo && s.score > hi) { hi = s.score; try { localStorage.setItem('retrowave:starkite', hi); } catch { /* */ } } } };

  /** input: { x, y: -1..1, fire, to: [0..1, 0..1] | null (pointer) } */
  function step(dt, input) {
    dt = Math.min(dt, 0.05); s.t += dt; let ix = input?.x || 0; let iy = input?.y || 0; let fire = input?.fire;
    if (s.demo) { const near = [...s.bad, ...s.foes].filter((f) => f.y < s.y + 8).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0]; const aim = s.foes.find((f) => f.y > 0 && f.y < s.y - 20); ix = aim ? Math.sign(aim.x - s.x) * (Math.abs(aim.x - s.x) > 4 ? 0.8 : 0) : Math.sin(s.t * 1.3); if (near && Math.hypot(near.x - s.x, near.y - s.y) < 24) ix = Math.sign(s.x - near.x || 1); if (s.x < 20) ix = 1; if (s.x > W - 20) ix = -1; iy = Math.sin(s.t * 0.9) * 0.4 + (H - 38 - s.y) * 0.03; fire = true; if (s.over > 2.5) reset(true); }
    if (!s.over) {
      if (input?.to && !s.demo) { ix = Math.max(-1, Math.min(1, (input.to[0] * W - s.x) / 10)); iy = Math.max(-1, Math.min(1, (input.to[1] * H - 12 - s.y) / 10)); fire = true; }
      const l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; } s.vx += (ix * 112 - s.vx) * Math.min(1, dt * 11); s.vy += (iy * 96 - s.vy) * Math.min(1, dt * 11); s.x = Math.max(6, Math.min(W - 6, s.x + s.vx * dt)); s.y = Math.max(14, Math.min(H - 12, s.y + s.vy * dt));
      s.cool -= dt; if (fire && s.cool <= 0) { s.cool = 0.17; s.shots.push({ x: s.x, y: s.y - 6 }); if (!s.demo) beep(880, 0.035, 'square', 660, 0.35); }
    } else s.over += dt;
    s.inv -= dt; s.shake = Math.max(0, s.shake - dt); s.comboT -= dt; if (s.comboT < 0) s.combo = 0;
    // the tail: a verlet rope in the wind
    s.tail[0].x = s.x; s.tail[0].y = s.y + 5; for (let i = 1; i < s.len; i++) { const p = s.tail[i]; const vx = (p.x - p.px) * 0.93; const vy = (p.y - p.py) * 0.93; p.px = p.x; p.py = p.y; p.x += vx + Math.sin(s.t * 5 + i * 0.6) * 0.05; p.y += vy + 46 * dt * dt * 6; }
    for (let k = 0; k < 4; k++) for (let i = 1; i < s.len; i++) { const a = s.tail[i - 1]; const b = s.tail[i]; const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1; const e = (d - 3) / d; if (i === 1) { b.x -= dx * e; b.y -= dy * e; } else { a.x += dx * e * 0.5; a.y += dy * e * 0.5; b.x -= dx * e * 0.5; b.y -= dy * e * 0.5; } }
    // who comes next
    const level = 1 + s.t / 22; s.spawn -= dt; if (!s.boss && s.t > s.nextBoss) { s.boss = { k: 'owl', x: W / 2, y: -14, hp: 34 + Math.floor(s.t / 6), pts: 500, r: 9, t: 0 }; s.foes.push(s.boss); if (!s.demo) beep(110, 0.8, 'sawtooth', 70); }
    if (s.spawn < 0) { s.spawn = Math.max(0.42, 1.75 - level * 0.19) * (s.boss ? 2.2 : 1); const r = Math.random(); if (r < 0.55) { const x = rnd(24, W - 24); const n = 2 + Math.floor(Math.min(3, level * 0.5)); for (let i = 0; i < n; i++) s.foes.push({ k: 'moth', x, y: -8 - i * 11, bx: x, t: i * 0.3, hp: 1, pts: 10, r: 5 }); } else if (r < 0.82) s.foes.push({ k: 'jelly', x: rnd(16, W - 16), y: -8, t: rnd(0, 6), hp: 3, pts: 30, r: 5, fire: 1.2 }); else s.foes.push({ k: 'comet', x: rnd(12, W - 12), y: -10, t: 0, hp: 1, pts: 20, r: 3, vx: rnd(-14, 14) }); }
    for (const f of s.foes) {
      f.t += dt; f.hit = (f.hit || 0) - dt; if (f.k === 'moth') { f.y += (24 + level * 3) * dt; f.x = f.bx + Math.sin(f.t * 2.6) * 20; } else if (f.k === 'jelly') { f.y += (10 + 9 * Math.max(0, Math.sin(f.t * 2.4))) * dt; f.x += Math.sin(f.t * 0.8) * 9 * dt; f.fire -= dt; if (f.fire < 0 && f.y > 4 && f.y < H * 0.62) { f.fire = Math.max(1.1, 2.6 - level * 0.15); const a = Math.atan2(s.y - f.y, s.x - f.x); s.bad.push({ x: f.x, y: f.y + 5, vx: Math.cos(a) * 46, vy: Math.sin(a) * 46 }); } } else if (f.k === 'comet') { f.y += (92 + level * 6) * dt; f.x += f.vx * dt; } else { f.y += (30 - f.y) * dt * 0.9; f.x = W / 2 + Math.sin(f.t * 0.75) * 52; f.fire = (f.fire ?? 1.4) - dt; if (f.fire < 0) { f.fire = f.hp < 14 ? 0.8 : 1.25; const o = rnd(0, 0.6); for (let i = 0; i < 7; i++) { const a = o + 0.35 + i * 0.4; s.bad.push({ x: f.x, y: f.y + 6, vx: Math.cos(a) * 42, vy: Math.sin(a) * 42 }); } } }
      if (!f.dead && !s.over) { if (Math.hypot(f.x - s.x, f.y - s.y) < f.r + 3.4) { hurt(); if (f.k !== 'owl') f.dead = true; } for (let i = 3; i < s.len && !f.dead; i++) { const p = s.tail[i]; const v = Math.hypot(p.x - p.px, p.y - p.py) / dt; if (v > 34 && Math.hypot(p.x - f.x, p.y - f.y) < f.r + 1.5 && f.hit < 0) { f.hp -= f.k === 'owl' ? 2 : 3; f.hit = 0.14; if (f.hp <= 0) kill(f, true); break; } } }
    }
    for (const b of s.shots) { b.y -= 165 * dt; for (const f of s.foes) if (!f.dead && Math.abs(f.x - b.x) < f.r + 1.5 && Math.abs(f.y - b.y) < f.r + 2) { b.dead = true; f.hp--; f.hit = 0.07; if (f.hp <= 0) kill(f, false); break; } }
    for (const b of s.bad) { b.x += b.vx * dt; b.y += b.vy * dt; if (Math.hypot(b.x - s.x, b.y - s.y) < 4) { b.dead = true; hurt(); } }
    for (const d of s.drops) { d.y += 24 * dt; if (Math.hypot(d.x - s.x, d.y - s.y) < 9 && !s.over) { d.dead = true; if (d.k === 'heart') s.lives = Math.min(5, s.lives + 1); else { const a = s.tail[s.len - 1]; for (let i = s.len; i < Math.min(26, s.len + 3); i++) Object.assign(s.tail[i], a); s.len = Math.min(26, s.len + 3); } s.score += 50; if (!s.demo) { beep(660, 0.08, 'triangle'); setTimeout(() => beep(990, 0.12, 'triangle'), 80); } } }
    for (const p of s.fx) { p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (!p.txt) { p.vx *= 0.96; p.vy *= 0.96; } }
    const on = (o) => !o.dead && o.y < H + 12 && o.y > -80 && o.x > -12 && o.x < W + 12; s.shots = s.shots.filter((o) => on(o) && o.y > -4); s.foes = s.foes.filter(on); s.bad = s.bad.filter(on); s.drops = s.drops.filter(on); s.fx = s.fx.filter((o) => o.t > 0);
    draw(dt);
  }
  function draw(dt) {
    const sky = ['#0b0a1f', '#120f33', '#1c1a4a', '#2a2266', '#3b2f86']; const bh = [44, 30, 24, 18, 16]; let y0 = 0; sky.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, y0, W, bh[i]); y0 += bh[i]; });
    if (s.shake > 0) g.translate(Math.round(rnd(-2, 2)), Math.round(rnd(-2, 2)));
    for (const p of stars) { p.y += p.z * 9 * dt; if (p.y > H) { p.y = 0; p.x = Math.random() * W; } g.fillStyle = p.z === 3 ? '#fff' : p.z === 2 ? '#9fe8ff' : '#4a4680'; g.fillRect(p.x | 0, p.y | 0, 1, p.z === 3 ? 2 : 1); }
    g.fillStyle = 'rgba(122,63,181,.28)'; for (const c of clouds) { c.y += 5 * dt; if (c.y > H + 8) { c.y = -10; c.x = Math.random() * W; } for (let i = 0; i < 3; i++) g.fillRect((c.x - c.w / 2 + i * 5) | 0, (c.y + i * 2) | 0, (c.w - i * 9) | 0, 2); }
    const put = (k, x, y, fr = 0, hit = false) => { const im = (hit ? flash : I)[k]; const i = im[fr % im.length]; g.drawImage(i, Math.round(x - i.width / 2), Math.round(y - i.height / 2)); };
    for (const d of s.drops) put(d.k, d.x, d.y + Math.sin(s.t * 6)); for (const f of s.foes) put(f.k, f.x, f.y, Math.floor(f.t * (f.k === 'moth' ? 9 : 4)), f.hit > 0);
    if (!s.over) { for (let i = 1; i < s.len; i++) { const p = s.tail[i]; const v = Math.hypot(p.x - p.px, p.y - p.py) / Math.max(dt, 0.001); g.fillStyle = v > 34 ? '#fff1a6' : i % 4 < 2 ? '#d9468f' : '#ffb84d'; g.fillRect(Math.round(p.x), Math.round(p.y), i % 4 === 0 ? 3 : 1, 1); if (i % 4 === 0) g.fillRect(Math.round(p.x) + 1, Math.round(p.y) - 1, 1, 3); } if (s.inv <= 0 || Math.floor(s.t * 14) % 2) put('kite', s.x, s.y); }
    for (const b of s.shots) put('star', b.x, b.y); for (const b of s.bad) put('shot', b.x, b.y);
    for (const p of s.fx) { if (p.txt) text(p.txt, Math.round(p.x - p.txt.length * 2), Math.round(p.y), '#fff1a6'); else { g.fillStyle = p.c; g.fillRect(p.x | 0, p.y | 0, p.t > 0.3 ? 2 : 1, p.t > 0.3 ? 2 : 1); } }
    g.setTransform(1, 0, 0, 1, 0, 0);
    text(String(s.score).padStart(6, '0'), 4, 4, '#fff'); const h = `HI ${String(Math.max(hi, s.demo ? 0 : s.score)).padStart(6, '0')}`; text(h, W - h.length * 4 - 3, 4, '#ffb84d'); for (let i = 0; i < s.lives; i++) g.drawImage(I.heart[0], 4 + i * 7, H - 9); if (s.combo > 1) text(`X${s.combo}`, W - 14, H - 9, '#ff7a5c'); if (s.boss) { g.fillStyle = '#4a4680'; g.fillRect(38, 12, 100, 2); g.fillStyle = '#d9468f'; g.fillRect(38, 12, Math.max(0, Math.min(100, s.boss.hp / 42 * 100)), 2); }
    if (s.demo) { mid('STAR KITE', 34, '#0b0a1f', 3); mid('STAR KITE', 33, '#fff1a6', 3); if (Math.floor(s.t * 1.6) % 2) mid('INSERT COIN', 78, '#ffffff', 1); mid('YOUR TAIL IS A WHIP', 92, '#9fe8ff'); } else if (s.over) { mid('GAME OVER', 48, '#ff7a5c', 2); mid(`SCORE ${s.score}`, 66, '#fff'); if (s.over > 1 && Math.floor(s.t * 2) % 2) mid('FIRE TO FLY AGAIN', 80, '#ffb84d'); } else if (s.t < 2.6) mid('WHIP THEM WITH YOUR TAIL', 60, '#9fe8ff');
  }
  return { canvas, step, start: () => reset(false), demo: () => reset(true), get over() { return !s.demo && s.over > 1; }, get state() { return s; } };
}
