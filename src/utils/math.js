export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential smoothing. */
export const damp = (a, b, rate, dt) => lerp(b, a, Math.exp(-rate * dt));
/** Shortest signed difference between two angles. */
export const angleDelta = (from, to) => {
  const d = (to - from) % (Math.PI * 2);
  return ((2 * d) % (Math.PI * 2)) - d;
};

/** Small seedable RNG (mulberry32). */
export class Random {
  constructor(seed = 1) { this.seed(seed); }
  seed(s) { this.state = s >>> 0; }
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  chance(p) { return this.next() < p; }
  pick(list) { return list[Math.floor(this.next() * list.length)]; }
  weighted(list, weightOf = (x) => x.weight) {
    let total = 0;
    for (const x of list) total += weightOf(x);
    let r = this.next() * total;
    for (const x of list) { r -= weightOf(x); if (r <= 0) return x; }
    return list[list.length - 1];
  }
}

function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Value noise in [0,1]. `wrap` makes it tile with that integer period. */
export function noise3(x, y, z, wrap = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const m = wrap ? (n) => ((n % wrap) + wrap) % wrap : (n) => n;
  const h = (i, j, k) => hash3(m(xi + i), m(yi + j), zi + k);
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
export function fbm(x, y, z, octaves = 4, wrap = 0) {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * f, y * f, z + i * 17, wrap ? wrap * f : 0);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}
