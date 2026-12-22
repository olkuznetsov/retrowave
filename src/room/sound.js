// Room sounds, synthesised with WebAudio — no files: rain on the window, a CRT waking up, a light switch, a purring cat.
let ctx = null; let rain = null; let noiseBuf = null;
const ac = () => { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; };
function noise(sec = 4) { const c = ac(); if (!noiseBuf) { noiseBuf = c.createBuffer(1, c.sampleRate * sec, c.sampleRate); const d = noiseBuf.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * 0.97 + w * 0.03; d[i] = w * 0.35 + b * 3; } } const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s; }
const env = (g, pts) => { const t = ctx.currentTime; g.gain.setValueAtTime(0.0001, t); for (const [dt, v] of pts) g.gain.linearRampToValueAtTime(Math.max(v, 0.0001), t + dt); };
const filt = (type, f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };

export function setRain(on) {
  if (!on) { rain?.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6); const r = rain; rain = null; setTimeout(() => r?.s.stop(), 900); return; }
  if (rain) return; const c = ac(); const s = noise(); const gain = c.createGain(); gain.gain.value = 0; const lp = filt('lowpass', 1500); const hp = filt('highpass', 260); s.connect(lp).connect(hp).connect(gain).connect(c.destination); s.start(); gain.gain.linearRampToValueAtTime(0.045, c.currentTime + 3); rain = { s, gain };
}
export const duckRain = (on) => rain?.gain.gain.linearRampToValueAtTime(on ? 0.008 : 0.045, ctx.currentTime + 1);
export function click() { const c = ac(); const s = noise(); const g = c.createGain(); s.connect(filt('bandpass', 2400, 2)).connect(g).connect(c.destination); env(g, [[0.002, 0.5], [0.018, 0.02], [0.05, 0]]); s.start(); s.stop(c.currentTime + 0.08); }
export function tvOn() {
  const c = ac(); const t = c.currentTime; const o = c.createOscillator(); const og = c.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18); o.connect(og).connect(c.destination); env(og, [[0.006, 0.5], [0.22, 0]]); o.start(); o.stop(t + 0.3);
  const s = noise(); const g = c.createGain(); s.connect(filt('highpass', 900)).connect(g).connect(c.destination); env(g, [[0.12, 0.0001], [0.2, 0.09], [0.55, 0.05], [0.85, 0]]); s.start(); s.stop(t + 1);
}
export function beep(f = 440, len = 0.08, type = 'square', to = f, vol = 1) { const c = ac(); const o = c.createOscillator(); const g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, c.currentTime); o.frequency.exponentialRampToValueAtTime(Math.max(30, to), c.currentTime + len); o.connect(filt('lowpass', 3200)).connect(g).connect(c.destination); env(g, [[0.004, 0.09 * vol], [len, 0]]); o.start(); o.stop(c.currentTime + len + 0.05); }
export function purr(sec = 5) {
  const c = ac(); const t = c.currentTime; const s = noise(); const am = c.createGain(); am.gain.value = 0.5; const l = c.createOscillator(); l.type = 'sawtooth'; l.frequency.value = 25; const ld = c.createGain(); ld.gain.value = 0.5; l.connect(ld).connect(am.gain); const g = c.createGain(); s.connect(filt('lowpass', 240, 1.2)).connect(am).connect(g).connect(c.destination);
  g.gain.setValueAtTime(0.0001, t); for (let i = 0; i < sec / 1.5; i++) { g.gain.linearRampToValueAtTime(0.75, t + i * 1.5 + 0.35); g.gain.linearRampToValueAtTime(0.42, t + i * 1.5 + 0.8); g.gain.linearRampToValueAtTime(0.6, t + i * 1.5 + 1.2); } g.gain.linearRampToValueAtTime(0, t + sec + 0.4); s.start(); l.start(); s.stop(t + sec + 0.6); l.stop(t + sec + 0.6);
}
