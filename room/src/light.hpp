// RetroWave Room — BVH, lightmap atlas, and a path tracer that bakes light TRANSPORT, not light:
// every light source gets its own layer (as if it shone pure white, alone). At run time the renderer multiplies
// each layer by that light's current colour — so the four quarters of the TV light the room with whatever the
// game is showing, bounces and soft shadows included, for the price of a few texture reads.
#pragma once
#include "core.hpp"
#include <zlib.h>

constexpr int NL = 9; // 0-3 TV quarters (TL TR BL BR), 4 neon A, 5 neon B, 6 lamp, 7 window, 8 lava lamp
struct Mat { string name; V alb; float rough, spec; int pat; V emit{1, 1, 1}; }; // emit: colour inside its light layer (layer 8 mixes several fixed lamps)
struct Vert { V p, n; float u, v, lu, lv; uint8_t mat, obj; };
struct Scene {
  vector<Vert> v; vector<std::array<int, 3>> t; vector<int> light; // per triangle: light layer or -1
  vector<float> dens; vector<int> part;                            // per triangle: lightmap density, source part
  vector<Mat> mats;
};
struct Rng { uint64_t s; Rng(uint64_t x) : s(x * 0x9E3779B97F4A7C15ull + 1) {} float operator()() { s ^= s >> 12; s ^= s << 25; s ^= s >> 27; return ((s * 0x2545F4914F6CDD1Dull) >> 40) * (1.f / 16777216.f); } };

struct Hit { float t = 1e30f; int tri = -1; float u = 0, v = 0; bool back = false; };
struct BVH {
  struct Node { V lo; int left; V hi; int n; }; // n>0 leaf (left = first), n==0 inner
  struct T4 { V a, e1, e2; int id; }; vector<Node> nodes; vector<T4> tr;
  void build(const Scene &s) {
    int n = s.t.size(); vector<V> lo(n), hi(n), c(n); vector<int> ix(n); std::iota(ix.begin(), ix.end(), 0);
    for (int i = 0; i < n; i++) { V a = s.v[s.t[i][0]].p, b = s.v[s.t[i][1]].p, d = s.v[s.t[i][2]].p; lo[i] = vmin(a, vmin(b, d)); hi[i] = vmax(a, vmax(b, d)); c[i] = (lo[i] + hi[i]) * .5f; }
    nodes.reserve(2 * n); nodes.push_back({}); std::function<void(int, int, int)> rec = [&](int ni, int a, int b) {
      V L(1e30f), H(-1e30f), cl(1e30f), ch(-1e30f); for (int i = a; i < b; i++) { L = vmin(L, lo[ix[i]]); H = vmax(H, hi[ix[i]]); cl = vmin(cl, c[ix[i]]); ch = vmax(ch, c[ix[i]]); }
      nodes[ni].lo = L; nodes[ni].hi = H; auto area = [](V l, V h) { V d = h - l; return d.x * d.y + d.y * d.z + d.z * d.x; };
      int bestA = -1, bestB = 0; float bc = (b - a) * area(L, H); const int NB = 16;
      if (b - a > 2) for (int ax = 0; ax < 3; ax++) { float c0 = cl[ax], w = ch[ax] - c0; if (w < 1e-4f) continue; V bl[NB], bh[NB]; int bn[NB] = {0}; for (int i = 0; i < NB; i++) { bl[i] = V(1e30f); bh[i] = V(-1e30f); }
          for (int i = a; i < b; i++) { int k = min(NB - 1, int((c[ix[i]][ax] - c0) / w * NB)); bn[k]++; bl[k] = vmin(bl[k], lo[ix[i]]); bh[k] = vmax(bh[k], hi[ix[i]]); }
          float ra[NB]; int rn[NB]; V l(1e30f), h(-1e30f); int m = 0; for (int i = NB - 1; i > 0; i--) { l = vmin(l, bl[i]); h = vmax(h, bh[i]); m += bn[i]; ra[i] = m ? area(l, h) : 0; rn[i] = m; }
          l = V(1e30f); h = V(-1e30f); m = 0; for (int i = 0; i < NB - 1; i++) { l = vmin(l, bl[i]); h = vmax(h, bh[i]); m += bn[i]; if (!m || !rn[i + 1]) continue; float co = area(L, H) * 1.2f + m * area(l, h) + rn[i + 1] * ra[i + 1]; if (co < bc) { bc = co; bestA = ax; bestB = i; } } }
      if (bestA < 0 && b - a <= 8) { nodes[ni].left = a; nodes[ni].n = b - a; return; }
      int mid; if (bestA < 0) mid = (a + b) / 2; else { float c0 = cl[bestA], w = ch[bestA] - c0; mid = std::partition(ix.begin() + a, ix.begin() + b, [&](int i) { return min(NB - 1, int((c[i][bestA] - c0) / w * NB)) <= bestB; }) - ix.begin(); }
      int l = nodes.size(); nodes.push_back({}); nodes.push_back({}); nodes[ni].left = l; nodes[ni].n = 0; rec(l, a, mid); rec(l + 1, mid, b); };
    rec(0, 0, n); for (int i : ix) { V a = s.v[s.t[i][0]].p; tr.push_back({a, s.v[s.t[i][1]].p - a, s.v[s.t[i][2]].p - a, i}); }
  }
  static bool slab(const Node &n, V o, V id, float t, float &tn) { float a = (n.lo.x - o.x) * id.x, b = (n.hi.x - o.x) * id.x, t0 = min(a, b), t1 = max(a, b); a = (n.lo.y - o.y) * id.y; b = (n.hi.y - o.y) * id.y; t0 = max(t0, min(a, b)); t1 = min(t1, max(a, b)); a = (n.lo.z - o.z) * id.z; b = (n.hi.z - o.z) * id.z; t0 = max(t0, min(a, b)); t1 = min(t1, max(a, b)); tn = t0; return t1 >= max(t0, 0.f) && t0 < t; }
  template <bool ANY> bool go(V o, V d, Hit &h) const {
    V id(1 / (std::fabs(d.x) < 1e-9f ? 1e-9f : d.x), 1 / (std::fabs(d.y) < 1e-9f ? 1e-9f : d.y), 1 / (std::fabs(d.z) < 1e-9f ? 1e-9f : d.z)); int st[64], sp = 0; float tn; if (!slab(nodes[0], o, id, h.t, tn)) return false; int ni = 0; bool any = false;
    for (;;) { const Node &n = nodes[ni]; if (n.n) { for (int i = n.left; i < n.left + n.n; i++) { const T4 &t = tr[i]; V p = cross(d, t.e2); float det = dot(t.e1, p); if (std::fabs(det) < 1e-12f) continue; float inv = 1 / det; V s = o - t.a; float u = dot(s, p) * inv; if (u < 0 || u > 1) continue; V q = cross(s, t.e1); float v = dot(d, q) * inv; if (v < 0 || u + v > 1) continue; float tt = dot(t.e2, q) * inv; if (tt > 0 && tt < h.t) { h.t = tt; h.tri = t.id; h.u = u; h.v = v; h.back = det < 0; any = true; if (ANY) return true; } } }
      else { float ta, tb; bool a = slab(nodes[n.left], o, id, h.t, ta), b = slab(nodes[n.left + 1], o, id, h.t, tb); if (a && b) { if (ta < tb) { st[sp++] = n.left + 1; ni = n.left; } else { st[sp++] = n.left; ni = n.left + 1; } continue; } if (a) { ni = n.left; continue; } if (b) { ni = n.left + 1; continue; } }
      if (!sp) return any; ni = st[--sp]; } }
};

struct RGBs { V c[NL]; };
struct Tracer {
  const Scene &s; BVH b; struct LT { V a, e1, e2, n; float cdf; V col; }; vector<LT> lt[NL]; float area[NL] = {0}; vector<V> gn;
  Tracer(const Scene &sc) : s(sc) { b.build(s); gn.resize(s.t.size()); for (size_t i = 0; i < s.t.size(); i++) { V a = s.v[s.t[i][0]].p, e1 = s.v[s.t[i][1]].p - a, e2 = s.v[s.t[i][2]].p - a, c = cross(e1, e2); gn[i] = norm(c); int l = s.light[i]; if (l >= 0) { V em = s.mats[s.v[s.t[i][0]].mat].emit; float w = len(c) / 2 * max(em.x, max(em.y, em.z)); area[l] += w; lt[l].push_back({a, e1, e2, gn[i], area[l], em * (1 / max(em.x, max(em.y, em.z)))}); } } }
  V direct(V p, V n, int l, float r0, float r1, float r2, float cap = 8) const { // E/pi for a white emitter
    if (lt[l].empty()) return V(0); float x = r0 * area[l]; int lo = 0, hi = lt[l].size() - 1; while (lo < hi) { int m = (lo + hi) / 2; if (lt[l][m].cdf < x) lo = m + 1; else hi = m; } const LT &t = lt[l][lo]; float su = std::sqrt(r1); V q = t.a + t.e1 * (1 - su) + t.e2 * (r2 * su); V d = q - p; float d2 = dot(d, d), di = std::sqrt(d2); d = d * (1 / di); float cs = dot(d, n), cl = -dot(d, t.n); if (cs <= 0 || cl <= 0) return V(0);
    Hit h; h.t = di - .8f; if (b.go<true>(p, d, h)) return V(0); return t.col * min(cs * cl * area[l] / (PI * max(d2, 60.f)), cap); }
  // Resampled importance sampling (Talbot 2005): look at 8 random spots on the light without tracing anything, keep one in
  // proportion to what it would contribute, and only shoot at that. Long neon tubes next to a wall need it.
  V directRIS(V p, V n, int l, Rng &R, float r0, float cap = 8) const {
    if (lt[l].empty()) return V(0); const int M = 8; float ws = 0, pw = 0; V dir(0), col(0); float dist = 0;
    for (int i = 0; i < M; i++) { float x = std::fmod(r0 + float(i) / M, 1.f) * area[l]; int lo = 0, hi = lt[l].size() - 1; while (lo < hi) { int m = (lo + hi) / 2; if (lt[l][m].cdf < x) lo = m + 1; else hi = m; } const LT &t = lt[l][lo]; float su = std::sqrt(R()), r2 = R(); V q = t.a + t.e1 * (1 - su) + t.e2 * (r2 * su); V d = q - p; float d2 = dot(d, d), di = std::sqrt(d2); d = d * (1 / di); float cs = dot(d, n), cl = -dot(d, t.n); if (cs <= 0 || cl <= 0) continue; float w = min(cs * cl * area[l] / (PI * max(d2, 60.f)), cap * M); ws += w; if (R() * ws < w) { pw = w; dir = d; dist = di; col = t.col; } }
    if (pw <= 0) return V(0); Hit h; h.t = dist - .8f; if (b.go<true>(p, dir, h)) return V(0); return col * min(ws / M, cap); }
  static V hemi(V n, float a, float b) { float r = std::sqrt(a), f = 2 * PI * b; V t = std::fabs(n.x) > .5f ? norm(cross(n, V(0, 1, 0))) : norm(cross(n, V(1, 0, 0))), bt = cross(n, t); return norm(t * (r * std::cos(f)) + bt * (r * std::sin(f)) + n * std::sqrt(max(0.f, 1 - a))); }
  // follow a ray; add what it brings back, per light. first=true counts directly visible emitters (camera, probes)
  void path(V o, V d, Rng &r, RGBs &out, V thr, int depth, bool first, bool *back = nullptr, float *hitT = nullptr) const {
    for (int k = 0; k < depth; k++) { Hit h; if (!b.go<false>(o, d, h)) return; if (k == 0) { if (back) *back = h.back; if (hitT) *hitT = h.t; } V n = gn[h.tri]; if (h.back) { if (k == 0 && back) return; n = -n; }
      int l = s.light[h.tri]; if (l >= 0 && first && k == 0 && !h.back) { out.c[l] = out.c[l] + thr * s.mats[s.v[s.t[h.tri][0]].mat].emit; }
      auto &t = s.t[h.tri]; const Mat &m = s.mats[s.v[t[0]].mat]; thr = thr * m.alb; V p = o + d * h.t + n * .25f;
      const int S = 3; for (int i = 0; i < S; i++) { int q = min(NL - 1, int(r() * NL)); V e = q == 4 || q == 5 || q == 8 ? directRIS(p, n, q, r, r(), .9f) : direct(p, n, q, r(), r(), r(), .9f); out.c[q] = out.c[q] + thr * e * (float(NL) / S); }
      float pr = max(thr.x, max(thr.y, thr.z)); if (k > 1) { float q = min(.9f, pr * 1.5f); if (r() > q) return; thr = thr * (1 / q); }
      d = hemi(n, r(), r()); o = p; } }
};

// ---------- atlas ----------
struct Atlas { int N; int charts = 0; };
inline Atlas unwrap(Scene &s, int N) {
  int nt = s.t.size(); vector<V> fn(nt); vector<float> ar(nt); std::unordered_map<uint64_t, int> em; vector<std::array<int, 3>> nb(nt, {-1, -1, -1});
  for (int i = 0; i < nt; i++) { V a = s.v[s.t[i][0]].p; V c = cross(s.v[s.t[i][1]].p - a, s.v[s.t[i][2]].p - a); ar[i] = len(c) / 2; fn[i] = norm(c); for (int e = 0; e < 3; e++) { uint64_t x = s.t[i][e], y = s.t[i][(e + 1) % 3]; uint64_t k = min(x, y) << 32 | max(x, y); auto f = em.find(k); if (f == em.end()) em[k] = i * 3 + e; else { nb[i][e] = f->second / 3; nb[f->second / 3][f->second % 3] = i; } } }
  vector<int> ord(nt), ch(nt, -1); std::iota(ord.begin(), ord.end(), 0); std::sort(ord.begin(), ord.end(), [&](int a, int b) { return ar[a] > ar[b]; });
  struct Ch { vector<int> t; V u, v; float w, h, mu, mv, d; int x, y; }; vector<Ch> C;
  for (int seed : ord) { if (ch[seed] >= 0) continue; Ch c; int id = C.size(); vector<int> q{seed}; ch[seed] = id; V N0 = fn[seed]; V sum = N0 * ar[seed]; for (size_t i = 0; i < q.size(); i++) { for (int o : nb[q[i]]) if (o >= 0 && ch[o] < 0 && s.part[o] == s.part[seed] && dot(fn[o], N0) > .38f) { ch[o] = id; q.push_back(o); sum = sum + fn[o] * ar[o]; } }
    c.t = q; V n = norm(sum); V u = std::fabs(n.y) > .7f ? norm(cross(V(0, 0, 1), n)) : norm(cross(V(0, 1, 0), n)), v = cross(n, u); float best = 1e30f; for (int k = 0; k < (q.size() > 2 ? 12 : 1); k++) { float a = k * PI / 24; V U_ = u * std::cos(a) + v * std::sin(a), W = v * std::cos(a) - u * std::sin(a); float x0 = 1e30f, x1 = -1e30f, y0 = 1e30f, y1 = -1e30f; for (int t : q) for (int w : s.t[t]) { V p = s.v[w].p; float x = dot(p, U_), y = dot(p, W); x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y); } float A = (x1 - x0 + 1) * (y1 - y0 + 1); if (A < best * .98f) { best = A; c.u = U_; c.v = W; c.mu = x0; c.mv = y0; c.w = x1 - x0; c.h = y1 - y0; } }
    c.d = s.dens[seed]; C.push_back(c); }
  const int P = 2; vector<int> co(C.size()); std::iota(co.begin(), co.end(), 0); auto tryPack = [&](float sc) { auto W = [&](const Ch &c, float l) { return int(std::ceil(l * sc * c.d)) + 1 + P * 2; }; std::sort(co.begin(), co.end(), [&](int a, int b) { return C[a].h * C[a].d > C[b].h * C[b].d; }); vector<std::array<int, 3>> sky{{0, 0, N}};
    for (int ci : co) { Ch &c = C[ci]; int w = W(c, c.w), h = W(c, c.h); int bx = -1, by = 1 << 30, bi = 0; for (size_t i = 0; i < sky.size(); i++) { int x = sky[i][0]; if (x + w > N) break; int y = 0, left = w; for (size_t j = i; left > 0; j++) { y = max(y, sky[j][1]); left -= sky[j][2]; } if (y + h <= N && y < by) { by = y; bx = x; bi = i; } } if (bx < 0) return false; c.x = bx; c.y = by;
      sky.insert(sky.begin() + bi, {bx, by + h, w}); size_t j = bi + 1; int end = bx + w; while (j < sky.size() && sky[j][0] < end) { int e = sky[j][0] + sky[j][2]; if (e <= end) sky.erase(sky.begin() + j); else { sky[j][2] = e - end; sky[j][0] = end; break; } } for (size_t k = 0; k + 1 < sky.size();) if (sky[k][1] == sky[k + 1][1]) { sky[k][2] += sky[k + 1][2]; sky.erase(sky.begin() + k + 1); } else k++; }
    return true; };
  float lo = 0.0005f, hi = 3; for (int i = 0; i < 18; i++) { float m = std::sqrt(lo * hi); if (tryPack(m)) lo = m; else hi = m; } tryPack(lo);
  vector<Vert> nv; for (auto &c : C) { std::unordered_map<int, int> re; for (int t : c.t) for (int &w : s.t[t]) { auto f = re.find(w); if (f == re.end()) { Vert q = s.v[w]; q.lu = (c.x + P + .5f + (dot(q.p, c.u) - c.mu) * lo * c.d) / N; q.lv = (c.y + P + .5f + (dot(q.p, c.v) - c.mv) * lo * c.d) / N; re[w] = nv.size(); w = nv.size(); nv.push_back(q); } else w = f->second; } }
  s.v.swap(nv); printf("atlas %d: %zu charts, %.1f texels/m, %zu verts, %d tris\n", N, C.size(), lo * 1000, s.v.size(), nt); return {N, (int)C.size()};
}

inline void png(const char *fn, int w, int h, const vector<uint8_t> &rgb) {
  vector<uint8_t> raw; raw.reserve((size_t)h * (w * 3 + 1)); for (int y = 0; y < h; y++) { raw.push_back(0); raw.insert(raw.end(), rgb.begin() + (size_t)y * w * 3, rgb.begin() + (size_t)(y + 1) * w * 3); } uLongf cl = compressBound(raw.size()); vector<uint8_t> z(cl); compress2(z.data(), &cl, raw.data(), raw.size(), 3); FILE *f = fopen(fn, "wb"); fwrite("\x89PNG\r\n\x1a\n", 1, 8, f);
  auto chunk = [&](const char *ty, const uint8_t *d, uint32_t n) { uint8_t b[4] = {uint8_t(n >> 24), uint8_t(n >> 16), uint8_t(n >> 8), uint8_t(n)}; fwrite(b, 1, 4, f); fwrite(ty, 1, 4, f); if (n) fwrite(d, 1, n, f); uLong c = crc32(0, (const Bytef *)ty, 4); if (n) c = crc32(c, d, n); uint8_t e[4] = {uint8_t(c >> 24), uint8_t(c >> 16), uint8_t(c >> 8), uint8_t(c)}; fwrite(e, 1, 4, f); };
  uint8_t ih[13] = {uint8_t(w >> 24), uint8_t(w >> 16), uint8_t(w >> 8), uint8_t(w), uint8_t(h >> 24), uint8_t(h >> 16), uint8_t(h >> 8), uint8_t(h), 8, 2, 0, 0, 0}; chunk("IHDR", ih, 13); chunk("IDAT", z.data(), cl); chunk("IEND", nullptr, 0); fclose(f); }

// ---------- bake ----------
struct Texel { int tri = -1; float d = 1e9; };
// Keep only triangles some allowed camera position can see (the full scene still casts shadows and bounces light)
inline Scene visible(const Tracer &T) {
  const Scene &s = T.s; int nt = s.t.size(); vector<char> keep(nt, 0); vector<V> cams; Rng r(3); for (int i = 0; i < 420; i++) cams.push_back({-1950 + r() * 3700, 430 + r() * 1600, -1300 + r() * 3650}); for (int i = 0; i < 60; i++) cams.push_back({-1200 + r() * 2600, 560 + r() * 1000, -1330 + r() * 500});
  parallel(nt, [&](int i) { auto &t = s.t[i]; V a = s.v[t[0]].p, b = s.v[t[1]].p, c = s.v[t[2]].p, n = T.gn[i]; Rng q(i + 5); int big = len(cross(b - a, c - a)) > 4000 ? 3 : 1; for (int k = 0; k < (int)cams.size() * big; k++) { const V &e = cams[(k * 97 + i) % cams.size()]; float u = q(), v = q(); if (u + v > 1) { u = 1 - u; v = 1 - v; } V p = a + (b - a) * u + (c - a) * v; V d = p - e; float L = len(d); if (dot(d, n) >= 0) continue; Hit h; h.t = L - .6f; if (!T.b.go<true>(e, d * (1 / L), h)) { keep[i] = 1; return; } } }, 64);
  vector<char> vk(s.v.size(), 0); for (int i = 0; i < nt; i++) if (keep[i]) for (int v : s.t[i]) vk[v] = 1; Scene o; o.v = s.v; o.mats = s.mats; for (int i = 0; i < nt; i++) if (keep[i] || (vk[s.t[i][0]] && vk[s.t[i][1]] && vk[s.t[i][2]])) { o.t.push_back(s.t[i]); o.light.push_back(s.light[i]); o.dens.push_back(s.dens[i]); o.part.push_back(s.part[i]); } printf("visible: %zu of %d tris\n", o.t.size(), nt); return o; }
// shared-exponent colour: 9 lights x 4 bytes per texel instead of 108 (this has to run next to other work on 8 GB)
inline uint32_t pack(V c) { float m = max(c.x, max(c.y, c.z)); if (m < 1e-12f) return 0; int e; float f = std::frexp(m, &e) * 256 / m; return uint32_t(c.x * f) | uint32_t(c.y * f) << 8 | uint32_t(c.z * f) << 16 | uint32_t(e + 128) << 24; }
inline V unpack(uint32_t v) { if (!v) return V(0); float f = std::ldexp(1.f, int(v >> 24) - 136); return V(((v & 255) + .5f) * f, ((v >> 8 & 255) + .5f) * f, ((v >> 16 & 255) + .5f) * f); }
inline void bake(const Tracer &T, const Scene &s, int N, int spp, std::function<void(int, const vector<V> &)> sink) { vector<Texel> tx(N * N); for (int i = 0; i < (int)s.t.size(); i++) { float x[3], y[3]; for (int k = 0; k < 3; k++) { x[k] = s.v[s.t[i][k]].lu * N; y[k] = s.v[s.t[i][k]].lv * N; } int x0 = max(0.f, std::floor(min(x[0], min(x[1], x[2])) - 1.5f)), x1 = min(N - 1.f, max(x[0], max(x[1], x[2])) + 1.5f), y0 = max(0.f, std::floor(min(y[0], min(y[1], y[2])) - 1.5f)), y1 = min(N - 1.f, max(y[0], max(y[1], y[2])) + 1.5f);
    for (int b = y0; b <= y1; b++) for (int a = x0; a <= x1; a++) { float px = a + .5f, py = b + .5f; float ds = 0; bool in = true; float ar = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]); float best = 1e9; for (int e = 0; e < 3; e++) { int f = (e + 1) % 3; float ex_ = x[f] - x[e], ey = y[f] - y[e]; float cr = ex_ * (py - y[e]) - ey * (px - x[e]); if (cr * ar < 0) in = false; float l = ex_ * ex_ + ey * ey; float t = l > 0 ? clampf(((px - x[e]) * ex_ + (py - y[e]) * ey) / l, 0, 1) : 0; best = min(best, std::hypot(px - x[e] - ex_ * t, py - y[e] - ey * t)); } ds = in ? 0 : best; if (ds < 1.6f && ds < tx[b * N + a].d) { tx[b * N + a].d = ds; tx[b * N + a].tri = i; } } }
  vector<uint32_t> store((size_t)N * N * NL, 0); vector<char> ok(N * N, 0); vector<V> P(N * N), Nn(N * N); std::atomic<int> rows{0};
  parallel(N, [&](int y) { for (int x = 0; x < N; x++) { int id = y * N + x; int ti = tx[id].tri; if (ti < 0) continue; auto &t = s.t[ti]; const Vert &A = s.v[t[0]], &B = s.v[t[1]], &C = s.v[t[2]]; Rng r(id * 7919ull + 13); float ax = A.lu * N, ay = A.lv * N, bx = B.lu * N - ax, by = B.lv * N - ay, cx = C.lu * N - ax, cy = C.lv * N - ay, det = bx * cy - cx * by; if (std::fabs(det) < 1e-9f) continue;
        auto loc = [&](float px, float py, V &p, V &n) { px -= ax; py -= ay; float u = (px * cy - cx * py) / det, v = (bx * py - px * by) / det; u = max(u, 0.f); v = max(v, 0.f); if (u + v > 1) { float k = 1 / (u + v); u *= k; v *= k; } p = A.p + (B.p - A.p) * u + (C.p - A.p) * v; n = norm(A.n + (B.n - A.n) * u + (C.n - A.n) * v); }; V g = norm(cross(B.p - A.p, C.p - A.p)); loc(x + .5f, y + .5f, P[id], Nn[id]); RGBs acc; int bad = 0; float s0 = r(), s1 = r(), s2 = r(), s3 = r(), s4 = r();
        for (int k = 0; k < spp; k++) { V p, n; loc(x + r(), y + r(), p, n); p = p + g * .3f; auto q = [&](float o, double a) { float f = o + float(std::fmod(k * a, 1.0)); return f >= 1 ? f - 1 : f; };
          for (int l = 0; l < NL; l++) acc.c[l] = acc.c[l] + (l == 4 || l == 5 ? T.directRIS(p, n, l, r, q(s0, .6180339887)) : l == 8 ? (T.directRIS(p, n, l, r, q(s0, .6180339887)) + T.directRIS(p, n, l, r, q(s1, .6180339887))) * .5f : T.direct(p, n, l, q(s0, .6180339887), q(s1, .7548776662), q(s2, .5698402910))); V d = Tracer::hemi(n, q(s3, .7548776662), q(s4, .5698402910)); if (dot(d, g) <= 0) continue; bool back = false; float ht = 0; T.path(p, d, r, acc, V(1), 5, false, &back, &ht); bad += back; }
        for (auto &c : acc.c) c = c * (1.f / spp); for (int l = 0; l < NL; l++) store[(size_t)l * N * N + id] = pack(acc.c[l]); ok[id] = bad < spp * .3f ? 1 : 0; }
    int d = ++rows; if (d % (N / 8) == 0) { printf("  bake %d%%\n", d * 100 / N); fflush(stdout); } }, 4);
  vector<int> pt(N * N, -1); for (int i = 0; i < N * N; i++) if (tx[i].tri >= 0) pt[i] = s.part[tx[i].tri]; vector<Texel>().swap(tx);
  // edge-aware a-trous denoise in atlas space (same part, close in space, similar normal and brightness), one light at a time
  auto lum = [](const V &c) { return c.x * .3f + c.y * .6f + c.z * .1f; };
  for (int l = 0; l < NL; l++) { vector<V> out(N * N), o2(N * N); for (int i = 0; i < N * N; i++) out[i] = unpack(store[(size_t)l * N * N + i]);
    // fireflies: a texel may not outshine all its neighbours by much
    parallel(N, [&](int y) { for (int x = 0; x < N; x++) { int id = y * N + x; o2[id] = out[id]; if (!ok[id]) continue; float a = 0, b2 = 0; int n = 0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { int u = x + i, v = y + j; if ((!i && !j) || u < 0 || v < 0 || u >= N || v >= N || !ok[v * N + u] || pt[v * N + u] != pt[id]) continue; float q = lum(out[v * N + u]); n++; if (q > a) { b2 = a; a = q; } else b2 = max(b2, q); } float me = lum(out[id]); if (n > 3 && me > b2 * 1.25f + 1e-6f) o2[id] = out[id] * (b2 * 1.25f / me); } }, 8); out.swap(o2);
    for (int st = 1; st <= 4; st *= 2) { parallel(N, [&](int y) { for (int x = 0; x < N; x++) { int id = y * N + x; o2[id] = out[id]; if (!ok[id]) continue; V a(0); float w = 0, la = lum(out[id]); for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { int u = x + i * st, v = y + j * st; if (u < 0 || v < 0 || u >= N || v >= N) continue; int q = v * N + u; if (!ok[q] || pt[q] != pt[id]) continue; float nd = dot(Nn[id], Nn[q]); if (nd < .7f) continue; V dp = P[q] - P[id]; if (len(dp) > 160.f * st) continue; float nd2 = nd * nd, nd4 = nd2 * nd2; float lb = lum(out[q]); float ww = nd4 * nd4 * nd4 * std::exp(-(i * i + j * j) * .35f - std::fabs(dot(dp, Nn[id])) * .25f - std::fabs(la - lb) / (.22f / st * (la + lb) + 2e-5f)); a = a + out[q] * ww; w += ww; } if (w > 0) o2[id] = a * (1 / w); } }, 8); out.swap(o2); }
    vector<char> k1 = ok, k2 = ok; for (int it = 0; it < 6; it++) { parallel(N, [&](int y) { for (int x = 0; x < N; x++) { int id = y * N + x; o2[id] = out[id]; k2[id] = k1[id]; if (k1[id]) continue; V a(0); int n = 0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { int u = x + i, v = y + j; if (u < 0 || v < 0 || u >= N || v >= N || !k1[v * N + u]) continue; a = a + out[v * N + u]; n++; } if (n) { o2[id] = a * (1.f / n); k2[id] = 1; } } }, 8); out.swap(o2); k1.swap(k2); }
    sink(l, out); }
}
