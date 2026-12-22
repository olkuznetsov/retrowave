// Everything printed in the room — posters, the arcade marquee — painted here with Canvas 2D. Original artwork.
// Atlas (fractions): poster1 0-.25, poster2 .25-.5, poster3 .5-.75 (height 0-.667); marquee .75-1 x 0-.125; "insert coin" .75-1 x .25-.375
export async function paintArt(size) {
  await Promise.all(['700 40px Orbitron', '700 40px "Exo 2"'].map((f) => document.fonts.load(f).catch(() => null)));
  const c = document.createElement('canvas'); c.width = size; c.height = size * 0.75; const g = c.getContext('2d'); const S = size / 2048; g.scale(S, S * 1); // logical 2048 x 1536
  const grad = (y0, y1, ...st) => { const a = g.createLinearGradient(0, y0, 0, y1); st.forEach(([o, k]) => a.addColorStop(o, k)); return a; };
  const poster = (i, fn) => { g.save(); g.translate(i * 512, 0); g.beginPath(); g.rect(0, 0, 512, 1024); g.clip(); g.scale(1, 1024 / 690); fn(512, 690); g.restore(); };
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const text = (t, x, y, px, col, font = 'Orbitron', w = 700, sp = 0) => { g.font = `${w} ${px}px "${font}", sans-serif`; g.textAlign = 'center'; g.fillStyle = col; g.letterSpacing = `${sp}px`; g.fillText(t, x + sp / 2, y); g.letterSpacing = '0px'; };
  // 1: a coast road at sunset
  poster(0, (w, h) => {
    g.fillStyle = grad(0, h * 0.62, [0, '#2b1055'], [0.45, '#b1326f'], [0.8, '#ff7a55'], [1, '#ffd38a']); g.fillRect(0, 0, w, h);
    g.save(); g.beginPath(); g.arc(w * 0.5, h * 0.44, 128, 0, 7); g.clip(); g.fillStyle = grad(h * 0.44 - 128, h * 0.44 + 128, [0, '#fff1a8'], [0.5, '#ffb35c'], [1, '#ff4f79']); g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#c9446f'; for (let i = 0; i < 6; i++) g.fillRect(0, h * 0.46 + i * 19, w, 2 + i * 1.7); g.restore();
    g.fillStyle = '#1d1147'; g.fillRect(0, h * 0.6, w, h); g.fillStyle = grad(h * 0.6, h, [0, '#ff8d6b'], [0.12, '#7a2a73'], [1, '#150b33']); g.fillRect(0, h * 0.6, w, h * 0.4);
    g.fillStyle = '#ffd9a0'; for (let i = 0; i < 26; i++) { const y = h * 0.605 + i * i * 0.28; g.globalAlpha = 0.6 - i * 0.02; const ww = 90 - i * 1.5 + rnd() * 40; g.fillRect(w / 2 - ww / 2 + (rnd() - 0.5) * 20, y, ww, 1.6 + i * 0.09); } g.globalAlpha = 1;
    g.fillStyle = '#0d0724'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.8); g.quadraticCurveTo(w * 0.5, h * 0.72, w, h * 0.88); g.lineTo(w, h); g.fill();
    const palm = (x, y, s, lean) => { g.strokeStyle = '#0d0724'; g.lineCap = 'round'; g.lineWidth = 9 * s; const tx = x + lean * s; const ty = y - 300 * s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + lean * s * 0.1, y - 170 * s, tx, ty); g.stroke(); for (let k = 0; k < 9; k++) { const a = -Math.PI * (0.02 + k * 0.12); const L = (95 + rnd() * 25) * s; const ex = tx + Math.cos(a) * L; const ey = ty + Math.sin(a) * L * 0.55 + 42 * s; g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * L * 0.6, ty + Math.sin(a) * L * 0.8 - 16 * s, ex, ey); g.quadraticCurveTo(tx + Math.cos(a) * L * 0.5, ty + Math.sin(a) * L * 0.45, tx, ty); g.fill(); } };
    palm(84, h * 0.86, 1.15, 60); palm(438, h * 0.89, 0.92, -46);
    text('SUNSET', w / 2, 92, 74, '#fff3d6', 'Orbitron', 700, 10); text('COAST', w / 2, 152, 54, '#ffd38a', 'Orbitron', 700, 28); text('ДАЛІ — ТІЛЬКИ МОРЕ', w / 2, h - 32, 25, '#ff9d7a', 'Exo 2', 700, 7);
  });
  // 2: a lone astronaut and a cartridge-shaped moon
  poster(1, (w, h) => {
    g.fillStyle = grad(0, h, [0, '#123058'], [0.6, '#1f6a8f'], [1, '#3fb8b4']); g.fillRect(0, 0, w, h); for (let i = 0; i < 170; i++) { g.globalAlpha = 0.3 + rnd() * 0.7; g.fillStyle = rnd() > 0.8 ? '#ffd7a1' : '#dff4ff'; const r = rnd() * 1.8 + 0.4; g.fillRect(rnd() * w, rnd() * h * 0.75, r, r); } g.globalAlpha = 1;
    g.save(); g.translate(w * 0.56, h * 0.34); g.rotate(0.22); g.fillStyle = '#e9e2cf'; g.beginPath(); g.roundRect(-112, -122, 224, 244, 16); g.fill(); g.fillStyle = '#cfc6ae'; for (let i = 0; i < 7; i++) g.fillRect(-92, -108 + i * 9, 184, 4); g.fillStyle = '#e2683c'; g.beginPath(); g.roundRect(-84, -34, 168, 124, 8); g.fill(); g.fillStyle = '#f6c65b'; g.beginPath(); g.arc(0, 28, 40, 0, 7); g.fill(); g.fillStyle = '#e2683c'; g.fillRect(-60, 34, 120, 6); g.fillRect(-60, 46, 120, 8); g.fillStyle = 'rgba(80,60,40,.18)'; [[-70, -90, 14], [66, 104, 11], [88, -60, 8]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }); g.fillStyle = 'rgba(4,14,30,.32)'; g.beginPath(); g.roundRect(20, -122, 92, 244, 16); g.fill(); g.restore();
    g.fillStyle = '#123a52'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.82); g.bezierCurveTo(w * 0.3, h * 0.74, w * 0.6, h * 0.9, w, h * 0.78); g.lineTo(w, h); g.fill();
    g.save(); g.translate(w * 0.3, h * 0.785); g.fillStyle = '#f3efe2'; g.beginPath(); g.arc(0, -62, 24, 0, 7); g.fill(); g.beginPath(); g.roundRect(-21, -42, 42, 48, 13); g.fill(); g.fillRect(-18, 0, 14, 30); g.fillRect(4, 0, 14, 30); g.fillStyle = '#e2683c'; g.fillRect(-21, -22, 42, 6); g.fillStyle = '#122b3e'; g.beginPath(); g.ellipse(5, -62, 15, 13, 0, 0, 7); g.fill(); g.fillStyle = '#8fe3ea'; g.beginPath(); g.ellipse(9, -67, 5, 3, -0.4, 0, 7); g.fill(); g.restore();
    text('ONE MORE', w / 2, h - 74, 50, '#f3efe2', 'Orbitron', 700, 5); text('LEVEL', w / 2, h - 26, 46, '#f6c65b', 'Orbitron', 700, 22);
  });
  // 3: seventies stripes and a joystick
  poster(2, (w, h) => {
    g.fillStyle = '#efe0c2'; g.fillRect(0, 0, w, h); const cols = ['#d9482b', '#ea8a2f', '#f0bd4b', '#2d8c86', '#1c3f56']; g.lineWidth = 27; cols.forEach((k, i) => { g.strokeStyle = k; g.beginPath(); const r = 215 - i * 28; g.moveTo(w / 2 - r, h); g.lineTo(w / 2 - r, h * 0.5); g.arc(w / 2, h * 0.5, r, Math.PI, 0); g.lineTo(w / 2 + r, h); g.stroke(); });
    g.fillStyle = '#1b1512'; g.beginPath(); g.roundRect(w / 2 - 105, h * 0.74, 210, 74, 14); g.fill(); g.fillRect(w / 2 - 11, h * 0.5, 22, h * 0.25); g.beginPath(); g.ellipse(w / 2, h * 0.745, 46, 13, 0, 0, 7); g.fill(); g.fillStyle = '#d9482b'; g.beginPath(); g.arc(w / 2, h * 0.485, 46, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(w / 2 - 15, h * 0.465, 13, 9, -0.6, 0, 7); g.fill(); g.fillStyle = '#d9482b'; g.beginPath(); g.arc(w / 2 + 70, h * 0.8, 15, 0, 7); g.fill();
    text('PLAY', w / 2, 92, 82, '#1b1512', 'Orbitron', 700, 18); text('1985 · 2026', w / 2, h - 28, 30, '#1b1512', 'Exo 2', 700, 9); g.globalAlpha = 0.06; for (let i = 0; i < 2600; i++) { g.fillStyle = rnd() > 0.5 ? '#000' : '#fff'; g.fillRect(rnd() * w, rnd() * h, 2, 2); } g.globalAlpha = 1;
  });
  // arcade marquee: "STAR KITE"
  g.save(); g.translate(1536, 0); g.beginPath(); g.rect(0, 0, 512, 192); g.clip(); g.fillStyle = grad(0, 192, [0, '#1a0b4a'], [0.55, '#7b1e8c'], [1, '#ff5a7d']); g.fillRect(0, 0, 512, 192); g.fillStyle = '#fff'; for (let i = 0; i < 60; i++) g.fillRect(rnd() * 512, rnd() * 130, 2, 2); g.strokeStyle = 'rgba(120,240,255,.55)'; g.lineWidth = 2; for (let i = -9; i < 10; i++) { g.beginPath(); g.moveTo(256 + i * 16, 138); g.lineTo(256 + i * 74, 192); g.stroke(); } [138, 146, 158, 175].forEach((y) => { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }); g.shadowColor = '#29f0ff'; g.shadowBlur = 24 * S; g.scale(1, 1.5); text('STAR KITE', 256, 79, 66, '#fff7c9', 'Orbitron', 700, 3); g.restore();
  g.save(); g.translate(1536, 384); g.clearRect(0, 0, 512, 192); g.scale(1, 1.7); text('INSERT COIN', 256, 76, 58, '#fff', 'Orbitron', 700, 2); g.restore();
  return c;
}
