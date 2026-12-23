// RetroWave Room — the renderer. Plain WebGL2, no libraries.
// Frame: TV signal → 9 light colours → probes under that light → room (HDR, MSAA) → dust → bloom → tone map.
import * as S from './shaders';
import { paintArt } from './art';
import { createStarKite } from './starkite';
import { VERSION } from './version';

const BASE = '/room3d/'; // not /room/ — that's the page's own address
const TVG = 6.5; // radiance of a white TV picture
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function matMul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function viewProj(eye, target, fov, asp) {
  const f = V.norm(V.sub(target, eye)); const r = V.norm(V.cross(f, [0, 1, 0])); const u = V.cross(r, f);
  const view = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -V.dot(r, eye), -V.dot(u, eye), V.dot(f, eye), 1];
  const t = 1 / Math.tan(fov / 2); const n = 0.05; const fa = 14;
  const proj = [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0];
  return { vp: matMul(proj, view), f, r, u };
}

// A file of the room. For a few seconds after a deploy the new code can be out before the new files (the server then
// answers with the site's HTML), so try again; the version keeps files of different bakes from mixing in the cache
async function asset(name) {
  for (let i = 0; ; i++) {
    const res = await fetch(`${BASE}${name}?v=${VERSION}`, i ? { cache: 'reload' } : undefined).catch(() => null);
    if (res?.ok && !res.headers.get('content-type')?.includes('text/html')) return res;
    if (i === 5) throw new Error(`${name}: ${res ? `HTTP ${res.status}` : 'no connection'}`);
    await new Promise((ok) => { setTimeout(ok, 800 * (i + 1)); });
  }
}

async function gunzipFetch(name, onBytes) {
  const res = await asset(name);
  const count = new TransformStream({ transform(c, ctl) { onBytes?.(c.length); ctl.enqueue(c); } });
  const raw = new Uint8Array(await new Response(res.body.pipeThrough(count)).arrayBuffer());
  // some servers unpack .bin themselves, some don't — look at the gzip magic
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** Undo room/src/main.cpp's packing: delta-coded byte planes, high-watermark indices */
function decodeMesh(raw, nv, ni) {
  let o = 0;
  const ch = [];
  for (let c = 0; c < 9; c++) { const a = new Uint16Array(nv); let p = 0; for (let i = 0; i < nv; i++) { p = (p + ((raw[o + i] << 8) | raw[o + nv + i])) & 0xffff; a[i] = p; } ch.push(a); o += nv * 2; }
  const vb = new ArrayBuffer(nv * 20); const u16 = new Uint16Array(vb); const u8 = new Uint8Array(vb);
  for (let i = 0; i < nv; i++) { const k = i * 10; for (let c = 0; c < 9; c++) u16[k + c] = ch[c][i]; u8[i * 20 + 18] = raw[o + i]; u8[i * 20 + 19] = raw[o + nv + i]; }
  o += nv * 2;
  const ix = new Uint32Array(ni); let hw = 0;
  for (let i = 0; i < ni; i++) { const d = raw[o + i] | (raw[o + ni + i] << 8) | (raw[o + 2 * ni + i] << 16); ix[i] = hw - d; if (d === 0) hw++; }
  return { vb, ix };
}

export async function createRoom(canvas, { onProgress, onHover, onPick, onLost, quality, beep } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', depth: false });
  if (!gl) throw new Error('webgl2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('hdr');
  gl.getExtension('OES_texture_float_linear');
  const small = quality === 'low' || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096 || /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent);

  let got = 0; const total = small ? 2.9e6 : 5.2e6; const tick = (n) => { got += n; onProgress?.(Math.min(0.97, got / total)); };
  const meta = await (await asset('room.json')).json();
  const img = async (name) => { const b = await (await asset(name)).blob(); tick(b.size); return createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); };
  const catMeta = await (await asset('cat.json')).json(); // the cat is a model of its own: it has fur, moves, and was baked separately
  const [raw, catRaw, ...imgs] = await Promise.all([
    gunzipFetch('room.bin', tick), gunzipFetch('cat.bin', tick),
    ...Array.from({ length: 9 }, (_, i) => img(`lm${i}${small ? '-s' : ''}.webp`)),
    ...Array.from({ length: 9 }, (_, i) => img(`pr${i}.webp`)),
    ...Array.from({ length: 9 }, (_, i) => img(`cat${i}.webp`)),
  ]);

  // ---------- GPU resources ----------
  const id = Object.fromEntries(meta.objs.map((x, i) => [x.n, i]));
  const defs = { TVG: TVG.toFixed(2), LCD0: id.gb, LCD1: id.gbc, LCD2: id.gba, PADID: id.pad, HEADRY: `radians(${catMeta.objs.find((x) => x.n === 'cathead').ry}.)`, MFUR: catMeta.mats.findIndex((m) => m.n === 'fur'), MWALD: meta.mats.findIndex((m) => m.n === 'walnutd'), MSTR2: meta.mats.findIndex((m) => m.n === 'strip2'), MLEDR: meta.mats.findIndex((m) => m.n === 'ledr') };
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src.replace(/\b(TVG|LCD0|LCD1|LCD2|PADID|HEADRY|MFUR|MWALD|MLEDR|MSTR2)\b/g, (m) => defs[m])); gl.compileShader(s); gl.attachShader(p, s); p[t] = s; }
    gl.linkProgram(p); return p;
  };
  const P = { tv: prog(S.QUAD_VS, S.TV_FS), lights: prog(S.QUAD_VS, S.LIGHTS_FS), probe: prog(S.QUAD_VS, S.PROBE_FS), depth: prog(S.ROOM_VS, S.DEPTH_FS), fold: prog(S.QUAD_VS, S.FOLD_FS), room: prog(S.ROOM_VS, S.ROOM_FS), dust: prog(S.DUST_VS, S.DUST_FS), down: prog(S.QUAD_VS, S.DOWN_FS), up: prog(S.QUAD_VS, S.UP_FS), fin: prog(S.QUAD_VS, S.FINAL_FS) };
  await new Promise((r) => { setTimeout(r, 0); });
  const U = {};
  for (const [k, p] of Object.entries(P)) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${k}: ${gl.getShaderInfoLog(p[gl.VERTEX_SHADER]) || ''} ${gl.getShaderInfoLog(p[gl.FRAGMENT_SHADER]) || ''} ${gl.getProgramInfoLog(p)}`);
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
    U[k] = u;
  }
  const tex = (target, unit) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); return t; };
  const params = (tg, min, mag, wrap) => { gl.texParameteri(tg, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(tg, gl.TEXTURE_MAG_FILTER, mag); gl.texParameteri(tg, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(tg, gl.TEXTURE_WRAP_T, wrap); };
  const bind = (unit, t, tg = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(tg, t); };
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const array = (list) => { const t = tex(gl.TEXTURE_2D_ARRAY, 0); const levels = list[0].width >= 2048 ? 2 : 1; gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, list[0].width, list[0].height, list.length); list.forEach((b, i) => { gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, b.width, b.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); }); if (levels > 1) gl.generateMipmap(gl.TEXTURE_2D_ARRAY); params(gl.TEXTURE_2D_ARRAY, levels > 1 ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); return t; };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const lmT = array(imgs.slice(0, 9)); const prT = array(imgs.slice(9, 18)); const catLm = array(imgs.slice(18));
  const fboTex = (w, h, fmt, levels = 1, min = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) => { const t = tex(gl.TEXTURE_2D, 0); gl.texStorage2D(gl.TEXTURE_2D, levels, fmt, w, h); params(gl.TEXTURE_2D, min, min === gl.NEAREST ? gl.NEAREST : gl.LINEAR, wrap); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h, levels }; };
  const tvF = fboTex(640, 480, gl.RGBA8, 10, gl.LINEAR_MIPMAP_LINEAR);
  const liF = [fboTex(9, 1, gl.RGBA16F, 1, gl.NEAREST), fboTex(9, 1, gl.RGBA16F, 1, gl.NEAREST)];
  const pbF = fboTex(256, 256, gl.RGBA16F, 7, gl.LINEAR_MIPMAP_LINEAR);
// (a second, half-size level: from the sofa a 2048 map would be read all over the place, twice as slow)
  const lmSize = small ? 1024 : meta.n; const foldMips = lmSize >= 2048; const foldF = fboTex(lmSize, lmSize, gl.R11F_G11F_B10F, foldMips ? 2 : 1, foldMips ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR); const catFold = fboTex(catMeta.n, catMeta.n, gl.R11F_G11F_B10F); let folded = null; let foldStrip = 8;
  const gameT = tex(gl.TEXTURE_2D, 0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); params(gl.TEXTURE_2D, gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
  const noise = tex(gl.TEXTURE_2D, 0); { const d = new Uint8Array(256 * 256); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; d[i] = s >>> 24; } gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT); }
  const art = tex(gl.TEXTURE_2D, 0); const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, await paintArt(small ? 1024 : 2048)); gl.generateMipmap(gl.TEXTURE_2D); params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);

  const kite = createStarKite(beep); const arcT = tex(gl.TEXTURE_2D, 0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, kite.canvas); params(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
  // keep(obj name, material name) picks triangles; returns something that can be drawn
  function mesh(bytes, info) {
    const { vb, ix } = decodeMesh(bytes, info.nv, info.ni); const tags = new Uint8Array(vb); const buf = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, vb, gl.STATIC_DRAW);
    return (keep) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const list = ix.filter((_, i) => { const v = ix[i - (i % 3)] * 20; return keep(info.objs[tags[v + 19]].n, info.mats[tags[v + 18]].n); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, list, gl.STATIC_DRAW);
      [[0, 3, 0], [1, 2, 6], [2, 2, 10], [3, 2, 14]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.UNSIGNED_SHORT, true, 20, o); });
      gl.enableVertexAttribArray(4); gl.vertexAttribIPointer(4, 2, gl.UNSIGNED_BYTE, 20, 18); return { vao, n: list.length };
    };
  }
  const isCat = (n) => n.startsWith('cat') || n === 'tail';
  const roomM = mesh(raw, meta)((o) => !isCat(o)); const catPick = mesh(catRaw, catMeta); const catM = catPick((o) => isCat(o) && o !== 'catlids'); /* lids are drawn on the eyes */ const coat = catPick((o, m) => m === 'fur'); const catBare = catPick((o, m) => isCat(o) && o !== 'catlids' && m !== 'white'); /* no whiskers: without antialiasing they break into dots */
  const empty = gl.createVertexArray();

  // constants
  const mm = (v) => V.mul(v, 0.001); const objs = meta.objs.map((x) => ({ ...x, pos: mm(x.pos), lo: mm(x.lo), hi: mm(x.hi) })); const byName = Object.fromEntries(objs.map((x) => [x.n, x])); const cid = Object.fromEntries(catMeta.objs.map((x, i) => [x.n, i]));
  for (const x of catMeta.objs.filter((o) => isCat(o.n))) byName[x.n] = { ...x, pos: mm(x.pos), lo: mm(x.lo), hi: mm(x.hi) };
  byName.window = { n: 'window', pos: [-2.5, 1.5, -0.7], lo: [-2.52, 0.85, -1.25], hi: [-2.4, 2.15, -0.15] };
  const scr = [byName.tv.pos[0], byName.tv.pos[1] + 0.335, byName.tv.pos[2] - 0.03];
  // per model: where it is, which light maps, which object ids
  const model = (m, info, lm, fold, cat) => ({ m, lm, fold, lo: mm(info.lo), ext: mm(V.sub(info.hi, info.lo)), scale: info.lm, pos: (() => { const op = new Float32Array(64 * 3); info.objs.forEach((x, i) => op.set(mm(x.pos), i * 3)); return op; })(), ids: cat ? [cid.cat, cid.tail, cid.cathead, cid.cateyes] : [-9, -9, -9, -9], cat });
  const roomO = model(roomM, meta, lmT, foldF, false); const catO = model(catM, catMeta, catLm, catFold, true);
  function bindModel(o, prog) { const u = U[prog]; gl.uniform3fv(u.lo, o.lo); gl.uniform3fv(u.ext, o.ext); ['catId', 'tailId', 'headId', 'eyesId'].forEach((k, i) => gl.uniform1i(u[k], o.ids[i])); if (prog === 'room') { gl.uniform1fv(u.lmScale, o.scale); gl.uniform3fv(u.objPos, o.pos); bind(0, o.lm, gl.TEXTURE_2D_ARRAY); bind(7, o.fold.t); } gl.bindVertexArray(o.m.vao); }
  gl.useProgram(P.room);
  { const a = new Float32Array(72 * 4); const b = new Float32Array(72 * 4); catMeta.mats.forEach((m, i) => { a.set([...m.a, m.r], i * 4); b.set([m.s, m.p, 0, 0], i * 4); }); gl.uniform4fv(U.room.mats, a); gl.uniform4fv(U.room.mats2, b); }
  gl.uniform3fv(U.room.probe0, mm(meta.probes[0])); gl.uniform3fv(U.room.probe1, mm(meta.probes[1])); gl.uniform3fv(U.room.scr, scr);
  gl.uniform3fv(U.room.catPos, byName.cat.pos); gl.uniform3fv(U.room.headPos, byName.cathead.pos);
  for (const [k, names] of Object.entries({ tv: ['game', 'noiseT'], lights: ['tv', 'prev'], probe: ['probes', 'lights'], room: ['lms', 'probe', 'tv', 'art', 'noiseT', 'lights', 'arcT', 'lampLight'], depth: ['lights'], fold: ['lms'], dust: ['lights'], down: ['t'], up: ['t'], fin: ['hdr', 'bloom'] })) { gl.useProgram(P[k]); names.forEach((n, i) => { if (U[k][n]) gl.uniform1i(U[k][n], i); }); }
  gl.useProgram(P.probe); gl.uniform1fv(U.probe.scale, meta.pr);
  gl.useProgram(P.depth); gl.uniform3fv(U.depth.catPos, byName.cat.pos); gl.uniform3fv(U.depth.headPos, byName.cathead.pos);

  // ---------- size-dependent targets ----------
  let W = 0; let H = 0; let ms = null; let res = null; let mips = []; const best = small ? 0.8 : 1; let full = best; let scale = full; const bestSamples = Math.min(small ? 2 : 4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)?.[0] || 0); let samples = bestSamples;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.6) * scale; const w = Math.max(2, Math.round(canvas.clientWidth * dpr)); const h = Math.max(2, Math.round(canvas.clientHeight * dpr)); if (w === W && h === H) return; W = w; H = h; canvas.width = w; canvas.height = h;
    if (ms) { gl.deleteFramebuffer(ms.f); gl.deleteRenderbuffer(ms.c); gl.deleteRenderbuffer(ms.d); [res, ...mips].forEach((x) => { gl.deleteFramebuffer(x.f); gl.deleteTexture(x.t); }); }
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); const rb = (fmt, at) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); return r; }; ms = { f, c: rb(gl.RGBA16F, gl.COLOR_ATTACHMENT0), d: rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT) };
    res = fboTex(w, h, gl.RGBA16F); mips = []; let a = w; let b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); mips.push(fboTex(a, b, gl.R11F_G11F_B10F)); }
  }
  const quad = (p, f, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); gl.useProgram(p); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  // ---------- state ----------
  const st = {
    time: 0, last: 0, power: 0, powerT: 0, snow: 0, mix: 0, mixT: 0, source: null, lamp: 0, lampT: 0, neon: 0, neonT: 0, hueA: 0.93, hueB: 0.075, fade: 0, fadeT: 1, purr: 0, purrT: 0, tail: 0, awakeEnd: 0, open: 0, yaw: 0, nod: 0.16, wide: 0, blink: 0, blinkAt: 3, ear: 0, earAt: 2, earSide: 1, gaze: [0, 0, 0], hover: -1, hoverK: 0, ev: 2.6,
    eye: [0.0, 1.32, 2.35], target: [0, 1.02, -1.6], fov: 48, eyeT: null, targetT: null, fovT: 48, k: 1.6, mx: 0, my: 0, px: 0, py: 0, par: 1, parT: 1, zoom: 0, zoomT: 0, li: 0, run: true, flick: 0,
  };
  const hue = (h, s = 1) => { const f = (n) => { const k = (n + h * 6) % 6; return 1 - s * Math.max(0, Math.min(1, Math.min(k, 4 - k))); }; return [f(5), f(3), f(1)]; };
  const stats = { ms: 0, frames: 0, next: 0, wait: 6, tried: false };

  function camera(dt) {
    const a = 1 - Math.exp(-dt * st.k); const asp = W / H; const portrait = clamp((1.25 - asp) / 0.8, 0, 1);
    st.eye = V.mix(st.eye, st.eyeT || st.eye, a); st.target = V.mix(st.target, st.targetT || st.target, a); st.fov += (st.fovT - st.fov) * a; st.par += (st.parT - st.par) * a; st.zoom += (st.zoomT - st.zoom) * (1 - Math.exp(-dt * 5));
    st.px += (st.mx - st.px) * (1 - Math.exp(-dt * 3)); st.py += (st.my - st.py) * (1 - Math.exp(-dt * 3));
    const d = V.sub(st.target, st.eye); const L = Math.hypot(...d); const r = V.norm(V.cross(d, [0, 1, 0])); const sway = st.direct ? [0, 0] : [Math.sin(st.time * 0.31) * 0.012, Math.sin(st.time * 0.23 + 1) * 0.009];
    let eye = V.add(st.eye, V.add(V.mul(r, (st.px * 0.11 + sway[0]) * L * 0.55 * st.par), [0, (-st.py * 0.075 + sway[1]) * L * 0.55 * st.par, 0])); eye = V.mix(eye, st.target, st.zoom * 0.45);
    eye[1] = Math.max(eye[1], 0.45); eye[2] = Math.min(eye[2], 2.42); // stay above the floor and in front of the back wall
    const look = V.add(st.target, V.mul(r, st.px * portrait * 1.05 * st.par)); // a phone sees half the room — dragging turns the head
    const vfov = st.fov * Math.PI / 180; const hNeed = 2 * Math.atan(Math.tan(vfov / 2) * 1.6 * (1 - 0.5 * portrait)); const fov = asp < 1.6 * (1 - 0.5 * portrait) ? 2 * Math.atan(Math.tan(hNeed / 2) / asp) : vfov;
    return { eye, fov: Math.min(fov, 1.62), asp, ...viewProj(eye, look, Math.min(fov, 1.62), asp) };
  }

  // ---------- the cat's mind ----------
  // Asleep until you come close; then it opens its eyes, turns its head and watches the cursor. Ears twitch in its sleep.
  function catPose(dt) {
    const p = screenPos('cathead'); const b = canvas.getBoundingClientRect(); const dx = p ? ((st.fx ?? 0) * 0.5 + 0.5) - p[0] / b.width : 0; const dy = p ? ((st.fy ?? 0) * 0.5 + 0.5) - p[1] / b.height : 0;
    const near = st.pointer && Math.hypot(dx * b.width / b.height, dy) < 0.13; if ((near || st.catHover) && !st.quiet) st.awakeEnd = st.time + 3.2; if (st.purrT > 0) st.awakeEnd = Math.max(st.awakeEnd, st.time + 1.5);
    const awake = st.time < st.awakeEnd ? 1 : 0; const go = (k, v, s) => { st[k] += (v - st[k]) * (1 - Math.exp(-dt * s)); };
    if (st.time > st.blinkAt) { st.blink = 0.16; st.blinkAt = st.time + 2.2 + Math.random() * 4; } st.blink = Math.max(0, st.blink - dt); if (st.time > st.earAt) { st.ear = 0.34; st.earSide = Math.random() < 0.5 ? 1 : -1; st.earAt = st.time + 4 + Math.random() * 7; } st.ear = Math.max(0, st.ear - dt);
    go('open', awake * (st.purrT > 0 ? 0.42 : 1) * (st.blink > 0 && st.open > 0.3 ? 0.05 : 1), st.blink > 0 ? 38 : awake ? 7 : 2.2);
    go('yaw', awake ? clamp(dx * 1.7, -0.55, 0.62) : 0.05, 4.5); go('nod', awake ? clamp(dy * 1.1, -0.28, 0.3) : 0.16, 4); go('wide', st.purrT > 0 ? 1 : near ? 0.65 : 0.2, 3);
    st.gaze = [clamp(dx * 1.5, -0.3, 0.3), clamp(-dy * 1.5, -0.24, 0.24), st.wide];
    return [st.yaw, st.nod, clamp(st.open, 0, 1), st.earSide * 0.2 * Math.sin(st.ear * 37) * (st.ear > 0 ? 1 : 0)];
  }

  let cam = null;
  function frame(now) {
    if (!st.run) return; requestAnimationFrame(frame);
    if (document.hidden) { st.last = now; return; }
    // Phones: the game itself lies on the TV's glass (see direct()), the room behind it is almost still — 15 pictures a second will do
    if (st.direct && now - st.flown > 3500 && now - (st.last || 0) < 60) return;
    if (st.skip && (st.odd = !st.odd)) return; // a very busy computer: the game keeps every frame, the room takes every other one
    const dt = Math.min(0.1, (now - (st.last || now)) / 1000); st.last = now; st.time += dt; draw(dt);
    // hold the frame rate: trade resolution, not smoothness — and win it back when there is room (each failed try waits longer)
    stats.ms += (dt * 1000 - stats.ms) * 0.05;
    if (st.locked || st.direct || ++stats.frames < 90) return;
    if (stats.ms > 26 && samples <= 2 && scale <= 0.451 && !st.skip) { st.skip = true; stats.frames = -600; return; }
    if (st.skip) { if (stats.ms < 35) st.skip = false; stats.frames = 0; return; }
    if (stats.ms > 21 && (samples > 2 || scale > 0.45)) {
      if (samples > 2) { samples = 2; W = 0; } else scale = Math.max(0.45, scale * 0.88);
      if (stats.tried) stats.wait = Math.min(120, stats.wait * 2); stats.tried = false; stats.next = st.time + stats.wait; stats.frames = 30; stats.ms = 17;
    } else if (stats.ms < 17.6 && scale < full && st.time > stats.next) { scale = Math.min(full, scale * 1.13); stats.tried = true; stats.next = st.time + 4; stats.frames = 30; }
  }
  function draw(dt) {
    resize(); const t = st.time; const ease = (k, v, s) => { st[k] += (v - st[k]) * (1 - Math.exp(-dt * s)); };
    // power must settle exactly: a wobble here is a white flash on the TV
    st.power = st.powerT > st.power ? Math.min(st.powerT, st.power + dt / 0.9) : Math.max(st.powerT, st.power - dt / 0.35); st.snow = Math.max(0, st.snow - dt * 1.6); ease('mix', st.mixT, 14); ease('lamp', st.lampT, 5); ease('fade', st.fadeT, 1.6); ease('purr', st.purrT, 2); ease('ev', st.evT ?? st.ev, 1.5); ease('tail', st.source ? 1 : 0, 1.4); ease('hoverK', st.hoverT ?? 0, 9); ease('neon', st.neonT, 8);
    if (st.purrT > 0 && t > st.purrEnd) st.purrT = 0;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.bindVertexArray(empty);
    if (st.source && (!st.direct || (st.copy = (st.copy || 0) - dt) <= 0)) { st.copy = 0.35; try { const c = st.source(); if (c && c.width > 1) { bind(0, gameT); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); } } catch { /* the player page is reloading */ } }
    st.arc = (st.arc || 0) + dt; if (st.arcade || (st.arc > 1 / 30 && !st.source && !st.lite) || !st.arcShown) { st.arcShown = true; kite.step(st.arc, st.arcade); st.arc = 0; bind(0, arcT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, kite.canvas); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.useProgram(P.tv); gl.uniform1f(U.tv.time, t); gl.uniform1f(U.tv.gameMix, st.mix); gl.uniform1f(U.tv.snow, st.snow); gl.uniform1f(U.tv.power, st.power); bind(0, gameT); bind(1, noise); quad(P.tv, tvF.f, 640, 480); bind(0, tvF.t); gl.generateMipmap(gl.TEXTURE_2D);
    // neon tubes: mains hum, and a stutter while they strike
    const strike = (n, o) => { const x = st.neon; if (x > 0.985) return 1 - 0.035 * Math.max(0, Math.sin(t * 13 + o) * Math.sin(t * 3.1 + o * 2)); if (x < 0.02) return 0; return Math.sin(t * 47 + o * 3) * Math.sin(t * 31 + o) > 0.35 - x ? x : x * 0.12; };
    const nA = V.mul(hue(st.hueA, 0.93), 5.2 * strike(0, 0)); const nB = V.mul(hue(st.hueB, 0.95), 4.6 * strike(1, 4));
    const lava = [1, 1, 1].map((x) => x * (0.985 + 0.015 * Math.sin(t * 0.7))); const lampC = V.mul([1, 0.60, 0.30], 5 * st.lamp); const moon = [0.42, 0.60, 1.35];
    const cur = liF[st.li]; const nxt = liF[1 - st.li]; st.li = 1 - st.li; gl.useProgram(P.lights); gl.uniform3fv(U.lights.lamps, [...nA, ...nB, ...lampC, ...moon, ...lava]); gl.uniform1f(U.lights.tvGain, TVG); gl.uniform1f(U.lights.ease, 1 - Math.exp(-dt * (st.direct ? 5 : 26))); bind(0, tvF.t); bind(1, cur.t); quad(P.lights, nxt.f, 9, 1);
    bind(0, prT, gl.TEXTURE_2D_ARRAY); bind(1, nxt.t); quad(P.probe, pbF.f, 256, 256); bind(0, pbF.t); gl.generateMipmap(gl.TEXTURE_2D);
    // lamps → one light map, 1/8 of it per frame while something is changing (the mains hum of the tubes is left out)
    const lampsNow = [...V.mul(hue(st.hueA, 0.93), 5.2 * (st.neon > 0.985 ? 0.985 : strike(0, 0))), ...V.mul(hue(st.hueB, 0.95), 4.6 * (st.neon > 0.985 ? 0.985 : strike(1, 4))), ...lampC, ...moon, 1, 1, 1];
    if (foldStrip >= 8 && (!folded || lampsNow.some((v, i) => Math.abs(v - folded[i]) > 0.004 + 0.012 * Math.abs(folded[i])))) { foldStrip = folded ? 0 : -1; folded = lampsNow; }
    if (foldStrip < 8) { gl.useProgram(P.fold); gl.uniform3fv(U.fold.lamps, folded); gl.uniform1fv(U.fold.scale, catMeta.lm); bind(0, catLm, gl.TEXTURE_2D_ARRAY); quad(P.fold, catFold.f, catFold.w, catFold.h); gl.uniform1fv(U.fold.scale, meta.lm); bind(0, lmT, gl.TEXTURE_2D_ARRAY); if (foldStrip < 0) { quad(P.fold, foldF.f, foldF.w, foldF.h); foldStrip = 8; } else { const y = Math.floor(foldF.h / 8); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y * foldStrip, foldF.w, y); quad(P.fold, foldF.f, foldF.w, foldF.h); gl.disable(gl.SCISSOR_TEST); foldStrip++; } if (foldMips) { bind(0, foldF.t); gl.generateMipmap(gl.TEXTURE_2D); } }
    // the room
    cam = camera(dt); gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f); gl.viewport(0, 0, W, H); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const pose = catPose(dt); const moving = (u) => { gl.uniformMatrix4fv(u.vp, false, cam.vp); gl.uniform1f(u.time, t); gl.uniform1f(u.purr, st.purr); gl.uniform1f(u.tailK, st.tail); gl.uniform4fv(u.pose, pose); gl.uniform1f(u.fur, 0); };
    bind(5, nxt.t); gl.useProgram(P.depth); moving(U.depth); gl.colorMask(false, false, false, false); for (const o of [roomO, catO]) { bindModel(o, 'depth'); gl.drawElements(gl.TRIANGLES, o.m.n, gl.UNSIGNED_INT, 0); } gl.colorMask(true, true, true, true); gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
    gl.useProgram(P.room); const u = U.room; moving(u); gl.uniform3fv(u.cam, cam.eye); gl.uniform1f(u.tvOn, st.power > 0 ? 1 : 0); gl.uniform1f(u.fadeIn, st.fade); gl.uniform1f(u.hoverK, st.hoverK); gl.uniform3fv(u.neonA, nA); gl.uniform3fv(u.neonB, nB); gl.uniform3fv(u.gaze, st.gaze);
    bind(1, pbF.t); bind(2, tvF.t); bind(3, art); bind(4, noise); bind(6, arcT);
    for (const o of [roomO, catO]) { bindModel(o, 'room'); gl.uniform1i(u.hoverId, o.cat ? -1 : st.hover); gl.drawElements(gl.TRIANGLES, o.m.n, gl.UNSIGNED_INT, 0); }
    // the coat: the same skin drawn again and again, each time a little further out, keeping only the hairs that reach that far
    { gl.depthMask(true); gl.bindVertexArray(coat.vao); const far = Math.hypot(...V.sub(byName.cat.pos, cam.eye)); const n = st.skip || st.lite ? 2 : far < 1.35 ? (small ? 9 : 15) : st.source || far > 2.6 ? 4 : 6; gl.enable(gl.CULL_FACE); for (let i = 1; i <= n; i++) { gl.uniform1f(u.fur, i / n); gl.drawElements(gl.TRIANGLES, coat.n, gl.UNSIGNED_INT, 0); } gl.disable(gl.CULL_FACE); gl.uniform1f(u.fur, 0); gl.depthMask(false); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(P.dust); gl.uniformMatrix4fv(U.dust.vp, false, cam.vp); gl.uniform1f(U.dust.time, t); gl.uniform1f(U.dust.px, H); gl.uniform3fv(U.dust.scr, scr); bind(0, nxt.t); gl.bindVertexArray(empty); if (!st.lite) gl.drawArrays(gl.POINTS, 0, small ? 90 : 220); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, res.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    let src = res; gl.useProgram(P.down); mips.forEach((m, i) => { gl.useProgram(P.down); gl.uniform2f(U.down.px, 1 / src.w, 1 / src.h); gl.uniform1f(U.down.first, i ? 0 : 1); bind(0, src.t); quad(P.down, m.f, m.w, m.h); src = m; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = mips.length - 1; i > 0; i--) { const s = mips[i]; const d = mips[i - 1]; gl.useProgram(P.up); gl.uniform2f(U.up.px, 1 / s.w, 1 / s.h); gl.uniform1f(U.up.k, 0.85); bind(0, s.t); quad(P.up, d.f, d.w, d.h); } gl.disable(gl.BLEND);
    gl.useProgram(P.fin); gl.uniform1f(U.fin.time, t); gl.uniform1f(U.fin.ev, st.ev); gl.uniform1f(U.fin.bloomK, 0.055); gl.uniform1f(U.fin.asp, W / H); bind(0, res.t); bind(1, mips[0].t); quad(P.fin, null, W, H);
  }

  // ---------- pointing at things ----------
  const PICK = ['nes', 'snes', 'genesis', 'ps1', 'gb', 'gbc', 'gba', 'arcade', 'tv', 'cat', 'cathead', 'tail', 'lamp', 'lava', 'neon', 'window'];
  function pick(cx, cy) {
    if (!cam) return null; const b = canvas.getBoundingClientRect(); const x = ((cx - b.left) / b.width * 2 - 1) * Math.tan(cam.fov / 2) * cam.asp; const y = (1 - (cy - b.top) / b.height * 2) * Math.tan(cam.fov / 2);
    const d = V.norm(V.add(cam.f, V.add(V.mul(cam.r, x), V.mul(cam.u, y)))); let best = null; let bt = 1e9;
    for (const n of PICK) { const o = byName[n]; const g = /^(gb|gbc|gba|nes|snes|genesis|ps1)$/.test(n) ? 0.012 : 0; let t0 = 0; let t1 = 1e9; for (let i = 0; i < 3; i++) { const a = (o.lo[i] - g - cam.eye[i]) / d[i]; const c = (o.hi[i] + g - cam.eye[i]) / d[i]; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); } if (t0 < t1 && t0 < bt) { bt = t0; best = n; } }
    return best === 'tail' || best === 'cathead' ? 'cat' : best;
  }
  function screenPos(name) { if (!cam) return null; const o = byName[name]; const p = [(o.lo[0] + o.hi[0]) / 2, o.hi[1], (o.lo[2] + o.hi[2]) / 2]; const m = cam.vp; const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; const b = canvas.getBoundingClientRect(); return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5) * b.width, (0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5) * b.height]; }
  let down = null; let held = 0; // touch: where the head was turned when the finger landed
  const ev = {
    pointermove: (e) => { const b = canvas.getBoundingClientRect(); st.fx = (e.clientX - b.left) / b.width * 2 - 1; st.fy = (e.clientY - b.top) / b.height * 2 - 1; st.pointer = true;
      // a finger drags the room itself, and the view stays where it was left; the arcade's game needs a still head
      if (e.pointerType === 'touch') { st.touch = true; if (down && !st.arcade && !st.direct) st.mx = clamp(held - (e.clientX - down[0]) / b.width * 2.2, -1.25, 1.25); return; }
      st.mx = (e.clientX - b.left) / b.width * 2 - 1; st.my = (e.clientY - b.top) / b.height * 2 - 1; const n = pick(e.clientX, e.clientY); setHover(n); onHover?.(n); },
    pointerdown: (e) => { down = [e.clientX, e.clientY]; held = st.mx; }, pointerup: (e) => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 9) onPick?.(pick(e.clientX, e.clientY)); down = null; },
    wheel: (e) => { e.preventDefault(); st.zoomT = clamp(st.zoomT - e.deltaY * 0.0012, 0, 1); }, pointerleave: (e) => { if (e.pointerType !== 'touch') st.mx = st.my = 0; st.pointer = false; setHover(null); onHover?.(null); },
  };
  canvas.addEventListener('webglcontextlost', () => { if (st.run) { st.run = false; onLost?.(); } });
  for (const [k, f] of Object.entries(ev)) canvas.addEventListener(k, f, { passive: k !== 'wheel' });
  function setHover(n) { st.catHover = n === 'cat'; if (n && n !== 'cat' && n !== 'tv' && n !== 'window' && n !== st.noHover && !st.quiet) { st.hover = id[n]; st.hoverT = 1; } else st.hoverT = 0; }

  const VIEWS = {
    intro: { eye: [0.55, 1.42, 2.4], target: [0, 1.05, -1.6], fov: 52, k: 9 }, sofa: { eye: [0, 1.24, 2.2], target: [0, 1.06, -1.6], fov: 47, k: 1.5 }, tv: { eye: [0, 0.93, -0.02], target: [0, 0.885, -1.5], fov: 34, k: 1.9, par: 0.35, ev: 2.2 },
    hand: { eye: [0, 0.70, -0.2], target: [0, 0.62, -1.5], fov: 34, k: 1.9, par: 0.3, ev: 2.3 }, side: { eye: [0, 0.90, -0.33], target: [0, 0.875, -1.5], fov: 34, k: 1.9, par: 0.3, ev: 2.2 }, play: { eye: [0, 0.99, 0.62], target: [0, 0.925, -1.5], fov: 34, k: 1.7, par: 0.5, ev: 2.4 }, cat: { eye: [-0.40, 1.40, -0.88], target: [-0.09, 1.265, -1.6], fov: 31, k: 1.9, par: 0.35, ev: 2.7 }, arcade: { eye: [1.255, 1.36, -0.345], target: [1.82, 1.19, -1.075], fov: 40, k: 2, par: 0.4, ev: 2.7 }, window: { eye: [-0.75, 1.45, -0.35], target: [-2.5, 1.5, -0.72], fov: 46, k: 1.6, par: 0.8, ev: 3.2 }, cinema: { eye: [-0.95, 0.98, 1.1], target: [0.12, 0.86, -1.5], fov: 40, k: 1.6, par: 0.6 },
  };
  function fly(name, over) { st.flown = performance.now(); let v = VIEWS[name]; if (!v) { const o = byName[name]; const c = V.mul(V.add(o.lo, o.hi), 0.5); const size = Math.max(o.hi[0] - o.lo[0], (o.hi[1] - o.lo[1]) * 1.25); const d = size * (name === 'arcade' ? 1.25 : 2.35) + 0.14; const side = clamp(-c[0] * 0.55, -0.5, 0.5); const dir = V.norm([side, name.startsWith('gb') ? 0.12 : name === 'arcade' ? 0.12 : 0.62, 1]); v = { eye: V.add(c, V.mul(dir, d)), target: V.add(c, [size * (W > H ? 0.42 : 0), W > H ? 0 : -size * 0.55, 0]), fov: 38, k: 2.3, par: 0.5, ev: name === 'arcade' ? 2.8 : name === 'lava' ? 2.4 : name.startsWith('gb') ? 3.4 : 4.4 }; } v = { ...v, ...over }; st.eyeT = v.eye; st.targetT = v.target; st.fovT = v.fov; st.k = v.k; st.parT = v.par ?? 1; st.evT = v.ev ?? 2.6; st.zoomT = 0; if (st.touch) st.mx = st.my = 0; if (v.cut) { st.eye = v.eye; st.target = v.target; st.fov = v.fov; st.par = st.parT; st.ev = st.evT; } }

  fly('intro', { cut: true });
  onProgress?.(1); requestAnimationFrame(frame);
  return {
    fly, pick, screenPos, stats, state: st, objects: byName, small,
    /** Phones: copying the game into the 3D picture every frame is too slow (and iPhone may take the graphics away). So the page
        lays the game over the glass itself — screenRect() says where — and the room only takes the colour of its light from it */
    direct(on) { st.direct = on; st.copy = 0; Object.assign(stats, { ms: 16.7, frames: 0 }); },
    screenRect() { if (!cam) return null; const b = canvas.getBoundingClientRect(); const m = cam.vp; const at = (x, y) => { const z = -1.507; const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * b.width, (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * b.height]; }; const p = at(-0.28, 1.075); const q = at(0.28, 0.655); return [p[0], p[1], q[0] - p[0], q[1] - p[1]]; },
    setSource(fn) { st.source = fn; st.mixT = fn ? 1 : 0; st.snow = 1; if (fn) st.powerT = 1; },
    static(k = 1) { st.snow = k; }, power(on) { st.powerT = on ? 1 : 0; if (on) st.snow = Math.max(st.snow, 0.8); }, lamp(on) { st.lampT = on ? 1 : 0; }, neon(on) { st.neonT = on ? 1 : 0; }, hues(a, b) { st.hueA = a; st.hueB = b; },
    purr(sec = 6) { st.purrT = 1; st.purrEnd = st.time + sec; },
    /** Star Kite: input = { x, y, fire, to } while someone is playing, null = attract mode */ arcade(input) { if (input && !st.arcade) kite.start(); if (!input && st.arcade) kite.demo(); st.arcade = input; }, kite,
    /** Lighter graphics: fewer pixels, no antialiasing, thin fur, no dust, the arcade stands still. The game itself is untouched */
    lite(on) { st.lite = on; catO.m = on ? catBare : catM; full = on ? 0.55 : best; scale = full; samples = on ? 0 : bestSamples; W = 0; st.skip = false; Object.assign(stats, { ms: 16, frames: -60, next: st.time + 6, wait: 6, tried: false }); },
    /** what not to highlight: the console already open; everything while a game runs */ quiet(all, one) { st.quiet = all; st.noHover = one; setHover(null); },
    /** tests: a fixed moment, drawn now */ still(o) { Object.assign(st, o); st.locked = true; for (let i = 0; i < 40; i++) draw(1 / 30); },
    /** GPU cost of a frame, ms: draws n frames and waits for them (tests) */
    bench(n = 12, o = {}) { st.locked = true; if (o.samples !== undefined) samples = o.samples; if (o.scale) scale = o.scale; W = 0; Object.assign(st, o.st); const px = new Uint8Array(4); const wait = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; draw(0.016); wait(); const from = performance.now(); for (let i = 0; i < n; i++) draw(0.016); wait(); return +((performance.now() - from) / n).toFixed(1); },
    dispose() { st.run = false; for (const [k, f] of Object.entries(ev)) canvas.removeEventListener(k, f); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
