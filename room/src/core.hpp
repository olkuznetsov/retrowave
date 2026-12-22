// RetroWave Room — math, signed distance fields, mesher. Units: millimetres, y up, +z towards the viewer.
#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <cfloat>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <functional>
#include <map>
#include <numeric>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>
using std::max; using std::min; using std::vector; using std::string;
constexpr float PI = 3.14159265f;

struct V { float x = 0, y = 0, z = 0; V() {} V(float a, float b, float c) : x(a), y(b), z(c) {} explicit V(float a) : x(a), y(a), z(a) {}
  float operator[](int i) const { return i == 0 ? x : i == 1 ? y : z; } };
inline V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline V operator-(V a) { return {-a.x, -a.y, -a.z}; }
inline V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float len(V a) { return std::sqrt(dot(a, a)); }
inline V norm(V a) { float l = len(a); return l > 1e-20f ? a * (1 / l) : V(0, 1, 0); }
inline V vmin(V a, V b) { return {min(a.x, b.x), min(a.y, b.y), min(a.z, b.z)}; }
inline V vmax(V a, V b) { return {max(a.x, b.x), max(a.y, b.y), max(a.z, b.z)}; }
inline V lerp(V a, V b, float t) { return a + (b - a) * t; }
inline float clampf(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
inline float sstep(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

// Half the machine by default (THREADS=n to change): a full-tilt bake next to other work once took the whole Mac down
template <class Fn> void parallel(int n, Fn f, int grain = 1) {
  static const int T = getenv("THREADS") ? max(1, atoi(getenv("THREADS"))) : max(1u, std::thread::hardware_concurrency() / 2); std::atomic<int> next{0}; vector<std::thread> th;
  for (int t = 0; t < T; t++) th.emplace_back([&] { for (;;) { int i = next.fetch_add(grain); if (i >= n) return; for (int k = i; k < min(n, i + grain); k++) f(k); } });
  for (auto &t : th) t.join();
}

// ---------- SDFs ----------
using F = std::function<float(V)>;
using F2 = std::function<float(float, float)>;
inline F box(float hx, float hy, float hz, float r = 0) { return [=](V p) { V q(std::fabs(p.x) - hx + r, std::fabs(p.y) - hy + r, std::fabs(p.z) - hz + r);
  return len(vmax(q, V(0))) + min(max(q.x, max(q.y, q.z)), 0.f) - r; }; }
inline F sph(float r) { return [=](V p) { return len(p) - r; }; }
inline F ell(float a, float b, float c) { return [=](V p) { float k0 = len(V(p.x / a, p.y / b, p.z / c)), k1 = len(V(p.x / (a * a), p.y / (b * b), p.z / (c * c))); return k1 < 1e-9f ? -min(a, min(b, c)) : k0 * (k0 - 1) / k1; }; }
inline F caps(V a, V b, float r1, float r2 = -1) { if (r2 < 0) r2 = r1; return [=](V p) { V pa = p - a, ba = b - a; float h = clampf(dot(pa, ba) / dot(ba, ba), 0, 1); return len(pa - ba * h) - (r1 + (r2 - r1) * h); }; }
inline F at(F f, float x, float y, float z) { V o(x, y, z); return [=](V p) { return f(p - o); }; }
inline F rx(F f, float d) { float c = std::cos(d * PI / 180), s = std::sin(d * PI / 180); return [=](V p) { return f(V(p.x, c * p.y + s * p.z, -s * p.y + c * p.z)); }; }
inline F ry(F f, float d) { float c = std::cos(d * PI / 180), s = std::sin(d * PI / 180); return [=](V p) { return f(V(c * p.x - s * p.z, p.y, s * p.x + c * p.z)); }; }
inline F rz(F f, float d) { float c = std::cos(d * PI / 180), s = std::sin(d * PI / 180); return [=](V p) { return f(V(c * p.x + s * p.y, -s * p.x + c * p.y, p.z)); }; }
inline F U(std::initializer_list<F> l) { vector<F> v(l); return [=](V p) { float d = 1e9; for (auto &f : v) d = min(d, f(p)); return d; }; }
inline F Uv(vector<F> v) { return [=](V p) { float d = 1e9; for (auto &f : v) d = min(d, f(p)); return d; }; }
inline F cut(F a, std::initializer_list<F> l) { vector<F> v(l); return [=](V p) { float d = a(p); for (auto &f : v) d = max(d, -f(p)); return d; }; }
inline F cutv(F a, vector<F> v) { return [=](V p) { float d = a(p); for (auto &f : v) d = max(d, -f(p)); return d; }; }
inline F isect(F a, F b) { return [=](V p) { return max(a(p), b(p)); }; }
inline float smin(float a, float b, float k) { float h = max(k - std::fabs(a - b), 0.f) / k; return min(a, b) - h * h * h * k / 6; }
inline F SU(float k, std::initializer_list<F> l) { vector<F> v(l); return [=](V p) { float d = v[0](p); for (size_t i = 1; i < v.size(); i++) d = smin(d, v[i](p), k); return d; }; }
inline F Scut(float k, F a, F b) { return [=](V p) { return -smin(-a(p), b(p), k); }; }
inline F Sisect(float k, F a, F b) { return [=](V p) { return -smin(-a(p), -b(p), k); }; }
inline F grow(F f, float r) { return [=](V p) { return f(p) - r; }; }
inline F shell(F f, float t) { return [=](V p) { return std::fabs(f(p)) - t; }; }
inline F mirx(F f) { return [=](V p) { return f(V(std::fabs(p.x), p.y, p.z)); }; }
// finite repetition along an axis
inline F rep(F f, int ax, float s, int n) { return [=](V p) { float &c = ax == 0 ? p.x : ax == 1 ? p.y : p.z; float o = c + s * (n - 1) / 2; float k = clampf(std::round(o / s), 0, n - 1); c = o - k * s; return f(p); }; }
inline F2 rr(float hx, float hy, float r) { return [=](float x, float y) { float a = std::fabs(x) - hx + r, b = std::fabs(y) - hy + r; return std::hypot(max(a, 0.f), max(b, 0.f)) + min(max(a, b), 0.f) - r; }; }
inline F2 rr4(float hx, float hy, float tr, float br, float bl, float tl) { return [=](float x, float y) { float r = x > 0 ? (y > 0 ? tr : br) : (y > 0 ? tl : bl); float a = std::fabs(x) - hx + r, b = std::fabs(y) - hy + r; return std::hypot(max(a, 0.f), max(b, 0.f)) + min(max(a, b), 0.f) - r; }; }
inline F2 circ(float r) { return [=](float x, float y) { return std::hypot(x, y) - r; }; }
inline F2 at2(F2 f, float x, float y) { return [=](float a, float b) { return f(a - x, b - y); }; }
inline F2 U2(std::initializer_list<F2> l) { vector<F2> v(l); return [=](float x, float y) { float d = 1e9; for (auto &f : v) d = min(d, f(x, y)); return d; }; }
// extrude a 2D shape: along z (shape in xy), y (shape in xz), x (shape in zy); r rounds the edges
inline float ex(float d, float w, float r) { d += r; w += r; return min(max(d, w), 0.f) + std::hypot(max(d, 0.f), max(w, 0.f)) - r; }
inline F exz(F2 f, float h, float r = 0) { return [=](V p) { return ex(f(p.x, p.y), std::fabs(p.z) - h, r); }; }
inline F exy(F2 f, float h, float r = 0) { return [=](V p) { return ex(f(p.x, p.z), std::fabs(p.y) - h, r); }; }
inline F exx(F2 f, float h, float r = 0) { return [=](V p) { return ex(f(p.z, p.y), std::fabs(p.x) - h, r); }; }
inline F rev(F2 f) { return [=](V p) { return f(std::hypot(p.x, p.z), p.y); }; }
inline F cyl(float r, float h, float rd = 0) { return exy(circ(r), h, rd); }
inline F cylz(float r, float h, float rd = 0) { return exz(circ(r), h, rd); }
inline F tor(float R, float r) { return [=](V p) { return std::hypot(std::hypot(p.x, p.z) - R, p.y) - r; }; }

inline V grad(const F &f, V p, float e) { return norm(V(f({p.x + e, p.y, p.z}) - f({p.x - e, p.y, p.z}), f({p.x, p.y + e, p.z}) - f({p.x, p.y - e, p.z}), f({p.x, p.y, p.z + e}) - f({p.x, p.y, p.z - e}))); }

// ---------- meshes ----------
struct Mesh { vector<V> p, n; vector<std::array<float, 2>> uv; vector<std::array<int, 3>> t; };

// Quadric edge collapse (iterative thresholds, after Garland-Heckbert): flat areas melt away, fillets stay.
struct Quad { double m[10] = {0}; void add(const Quad &o) { for (int i = 0; i < 10; i++) m[i] += o.m[i]; }
  static Quad plane(double a, double b, double c, double d) { Quad q; double v[10] = {a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d}; for (int i = 0; i < 10; i++) q.m[i] = v[i]; return q; }
  double err(V p) const { double x = p.x, y = p.y, z = p.z; return m[0] * x * x + 2 * m[1] * x * y + 2 * m[2] * x * z + 2 * m[3] * x + m[4] * y * y + 2 * m[5] * y * z + 2 * m[6] * y + m[7] * z * z + 2 * m[8] * z + m[9]; } };
inline void simplify(vector<V> &P, vector<std::array<int, 3>> &T, float tol, float maxEdge) {
  int n = P.size(); vector<Quad> Q(n); vector<char> dead(T.size(), 0); vector<vector<int>> adj(n);
  for (int i = 0; i < (int)T.size(); i++) { auto &t = T[i]; V N = norm(cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]])); Quad q = Quad::plane(N.x, N.y, N.z, -dot(N, P[t[0]])); for (int v : t) { Q[v].add(q); adj[v].push_back(i); } }
  double T2 = double(tol) * tol; vector<int> stamp(n, 0);
  for (int pass = 1; pass <= 40; pass++) {
    double thr = T2 * std::pow(min(1.0, pass / 22.0), 3); int done = 0;
    for (int i = 0; i < (int)T.size(); i++) { if (dead[i]) continue;
      for (int e = 0; e < 3; e++) { int a = T[i][e], b = T[i][(e + 1) % 3]; if (stamp[a] == pass || stamp[b] == pass || adj[a].size() + adj[b].size() > 56) continue; // (no giant fans: they are slivers, and quadratic to update)
        Quad q = Q[a]; q.add(Q[b]); V mid = (P[a] + P[b]) * .5f; V best = mid; double be = q.err(mid); double ea = q.err(P[a]), eb = q.err(P[b]); if (ea <= be) { be = ea; best = P[a]; } if (eb < be) { be = eb; best = P[b]; }
        if (be > thr) continue;
        bool ok = true; int shared = 0;
        for (int s = 0; s < 2 && ok; s++) { int v = s ? b : a, o = s ? a : b; for (int ti : adj[v]) { if (dead[ti]) continue; auto &t = T[ti]; if (t[0] == o || t[1] == o || t[2] == o) { if (!s) shared++; continue; }
            int k = t[0] == v ? 0 : t[1] == v ? 1 : 2; V x = P[t[(k + 1) % 3]], y = P[t[(k + 2) % 3]]; V d1 = x - best, d2 = y - best; float l1 = len(d1), l2 = len(d2); if (l1 > maxEdge || l2 > maxEdge) { ok = false; break; }
            V nn = cross(d1, d2), no = cross(x - P[v], y - P[v]); float ln = len(nn), lo = len(no); if (ln < 1e-3f * l1 * l2 || dot(nn, no) < .35f * ln * lo) { ok = false; break; } } }
        if (!ok || shared != 2) continue;
        // link condition: exactly two common neighbours
        { std::map<int, int> nb; for (int s = 0; s < 2; s++) { int v = s ? b : a; for (int ti : adj[v]) if (!dead[ti]) for (int w : T[ti]) if (w != a && w != b) nb[w] |= 1 << s; } int c = 0; for (auto &k : nb) c += k.second == 3; if (c != 2) continue; }
        P[a] = best; Q[a] = q; stamp[a] = pass; for (int ti : adj[b]) { if (dead[ti]) continue; auto &t = T[ti]; if (t[0] == a || t[1] == a || t[2] == a) { dead[ti] = 1; continue; } for (int &w : t) if (w == b) w = a; adj[a].push_back(ti); }
        adj[b].clear(); { auto &A = adj[a]; A.erase(std::remove_if(A.begin(), A.end(), [&](int x) { return dead[x]; }), A.end()); } done++; break; } }
    if (pass > 24 && !done) break;
  }
  vector<int> re(n, -1); vector<V> p2; vector<std::array<int, 3>> t2;
  for (size_t i = 0; i < T.size(); i++) if (!dead[i]) { std::array<int, 3> o; for (int k = 0; k < 3; k++) { int &r = re[T[i][k]]; if (r < 0) { r = p2.size(); p2.push_back(P[T[i][k]]); } o[k] = r; } t2.push_back(o); }
  P.swap(p2); T.swap(t2);
}

// Naive surface nets over a sparse block grid, then Newton-projection onto the true surface and exact SDF normals.
inline Mesh meshSDF(const F &f, V lo, V hi, float h, float tol, float maxEdge = 1e9) {
  lo = lo - V(2 * h); hi = hi + V(2 * h); V s = hi - lo; const int B = 8; int nx = int(s.x / h / B) + 1, ny = int(s.y / h / B) + 1, nz = int(s.z / h / B) + 1; int X = nx * B + 1, Y = ny * B + 1, Z = nz * B + 1;
  vector<float> g((size_t)X * Y * Z, 1.f); auto id = [&](int x, int y, int z) { return ((size_t)z * Y + y) * X + x; }; float rad = B * h * .866f * 1.35f + h;
  vector<char> live(nx * ny * nz, 0);
  for (int bz = 0; bz < nz; bz++) for (int by = 0; by < ny; by++) for (int bx = 0; bx < nx; bx++) { float d = f(lo + V((bx + .5f) * B, (by + .5f) * B, (bz + .5f) * B) * h); live[(bz * ny + by) * nx + bx] = std::fabs(d) < rad;
        if (d < 0 && std::fabs(d) >= rad) for (int z = bz * B; z <= bz * B + B; z++) for (int y = by * B; y <= by * B + B; y++) for (int x = bx * B; x <= bx * B + B; x++) g[id(x, y, z)] = -1; }
  for (int b = 0; b < nx * ny * nz; b++) if (live[b]) { int bx = b % nx, by = b / nx % ny, bz = b / nx / ny; for (int z = bz * B; z <= bz * B + B; z++) for (int y = by * B; y <= by * B + B; y++) for (int x = bx * B; x <= bx * B + B; x++) { float d = f(lo + V(x, y, z) * h); g[id(x, y, z)] = d == 0 ? 1e-6f : d; } }
  Mesh m; std::unordered_map<size_t, int> vi;
  for (int z = 0; z < Z - 1; z++) for (int y = 0; y < Y - 1; y++) for (int x = 0; x < X - 1; x++) { float c[8]; int mask = 0; for (int i = 0; i < 8; i++) { c[i] = g[id(x + (i & 1), y + (i >> 1 & 1), z + (i >> 2))]; mask |= (c[i] < 0) << i; } if (!mask || mask == 255) continue;
        V a(0); int k = 0; static const int E[12][2] = {{0, 1}, {2, 3}, {4, 5}, {6, 7}, {0, 2}, {1, 3}, {4, 6}, {5, 7}, {0, 4}, {1, 5}, {2, 6}, {3, 7}};
        for (auto &e : E) { int i = e[0], j = e[1]; if ((c[i] < 0) == (c[j] < 0)) continue; float t = c[i] / (c[i] - c[j]); a = a + lerp(V(i & 1, i >> 1 & 1, i >> 2), V(j & 1, j >> 1 & 1, j >> 2), t); k++; }
        vi[id(x, y, z)] = m.p.size(); m.p.push_back(lo + (V(x, y, z) + a * (1.f / k)) * h); }
  auto quad = [&](size_t a, size_t b, size_t c, size_t d, bool fl) { auto A = vi.find(a), B2 = vi.find(b), C = vi.find(c), D = vi.find(d); if (A == vi.end() || B2 == vi.end() || C == vi.end() || D == vi.end()) return; int q[4] = {A->second, B2->second, C->second, D->second}; if (fl) std::swap(q[1], q[3]); m.t.push_back({q[0], q[1], q[2]}); m.t.push_back({q[0], q[2], q[3]}); };
  for (int z = 1; z < Z - 1; z++) for (int y = 1; y < Y - 1; y++) for (int x = 1; x < X - 1; x++) { bool a = g[id(x, y, z)] < 0;
        if (a != (g[id(x + 1, y, z)] < 0)) quad(id(x, y - 1, z - 1), id(x, y, z - 1), id(x, y, z), id(x, y - 1, z), !a);
        if (a != (g[id(x, y + 1, z)] < 0)) quad(id(x - 1, y, z - 1), id(x - 1, y, z), id(x, y, z), id(x, y, z - 1), !a);
        if (a != (g[id(x, y, z + 1)] < 0)) quad(id(x - 1, y - 1, z), id(x, y - 1, z), id(x, y, z), id(x - 1, y, z), !a); }
  float e = h * .2f; for (V &p : m.p) for (int k = 0; k < 3; k++) { float d = f(p); V nn = grad(f, p, e); p = p - nn * clampf(d * .8f, -h * .5f, h * .5f); }
  simplify(m.p, m.t, tol, maxEdge); m.n.resize(m.p.size());
  // Normals: SDF gradient, but if it disagrees with the faces around (creases sharper than a cell), trust the faces
  vector<V> fn(m.p.size(), V(0)); for (auto &t : m.t) { V N = cross(m.p[t[1]] - m.p[t[0]], m.p[t[2]] - m.p[t[0]]); for (int v : t) fn[v] = fn[v] + N; }
  for (size_t i = 0; i < m.p.size(); i++) { V a = grad(f, m.p[i], h * .35f), b = norm(fn[i]); m.n[i] = dot(a, b) < .5f ? b : a; }
  return m;
}
