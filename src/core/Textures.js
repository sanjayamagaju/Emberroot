/** Procedurally painted textures. Everything is generated at load, nothing is downloaded. */
import * as THREE from 'three';
import { fbm, noise3, clamp, smoothstep, Random } from '../utils/math.js';

function dataTexture(data, size, { srgb = false, repeat = true, anisotropy = 4 } = {}) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Build albedo + normal map from one height function sampled over [0,1)². */
function surface(size, height, shade, strength) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x / size, y / size);
  const map = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4);
  const H = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, c = shade(H(x, y), x / size, y / size);
    for (let k = 0; k < 3; k++) map[i + k] = clamp(c[k], 0, 1) * 255;
    map[i + 3] = 255;
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y - 1) - H(x, y + 1)) * strength;
    const l = 1 / Math.hypot(dx, dy, 1);
    normal[i] = (dx * l * 0.5 + 0.5) * 255; normal[i + 1] = (dy * l * 0.5 + 0.5) * 255;
    normal[i + 2] = (l * 0.5 + 0.5) * 255; normal[i + 3] = 255;
  }
  return { map: dataTexture(map, size, { srgb: true }), normalMap: dataTexture(normal, size) };
}

const ridge = (n) => 1 - Math.abs(n * 2 - 1);

export function stoneTexture() {
  return surface(512, (u, v) => {
    const grain = fbm(u * 24, v * 24, 1, 3, 24), body = fbm(u * 5, v * 5, 2, 4, 5);
    const crack = smoothstep(0.93, 0.995, ridge(fbm(u * 4, v * 4, 9, 3, 4)));
    const pits = smoothstep(0.68, 0.85, noise3(u * 40, v * 40, 5, 40));
    return body * 0.75 + grain * 0.3 - crack * 0.13 - pits * 0.08;
  }, (h, u, v) => {
    const g = 0.42 + h * 0.72, w = fbm(u * 3, v * 3, 14, 2, 3) * 0.1;
    return [g + w * 0.7, g + w * 0.3, g - w * 0.35];
  }, 5);
}
export function woodTexture() {
  return surface(256, (u, v) => {
    const warp = fbm(u * 3, v * 3, 4, 2, 3) * 1.6;
    return 0.6 * noise3(u * 3 + warp, v * 28, 1, 0) * smoothstep(0, 0.06, u) * smoothstep(1, 0.94, u) + 0.4 * fbm(u * 6, v * 40, 3, 2, 0);
  }, (h) => { const g = 0.52 + h * 0.62; return [g, g * 0.97, g * 0.92]; }, 3);
}
export function barkTexture() {
  return surface(256, (u, v) => ridge(fbm(u * 14, v * 3, 2, 3, 0)) * 0.7 + fbm(u * 20, v * 20, 6, 2, 20) * 0.3,
    (h) => { const g = 0.4 + h * 0.66; return [g, g * 0.96, g * 0.9]; }, 5);
}
export function groundTexture() {
  return surface(256, (u, v) => fbm(u * 8, v * 8, 3, 4, 8) * 0.6 + fbm(u * 48, v * 48, 5, 2, 48) * 0.4,
    (h) => { const g = 0.4 + h * 0.8; return [g, g, g * 0.86]; }, 4);
}
export function waterNormal() {
  return surface(256, (u, v) => fbm(u * 6, v * 6, 8, 4, 6), () => [1, 1, 1], 9).normalMap;
}

/** 2 x 2 atlas: broad leaves, frond, vine strand, grass. Cells match GeometryKit.LEAF. */
export function foliageAtlas() {
  const S = 1024, C = S / 2, rng = new Random(11);
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const cell = (cx, cy, draw) => {
    g.save(); g.translate(cx * C, S - cy * C); g.scale(1, -1);
    g.beginPath(); g.rect(6, 6, C - 12, C - 12); g.clip(); draw(); g.restore();
  };
  const leaf = (x, y, len, wid, ang, tone) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    const grad = g.createLinearGradient(0, 0, 0, len);
    const c = (t) => `rgb(${t * 238 | 0},${t * 250 | 0},${t * 200 | 0})`;
    grad.addColorStop(0, c(tone * 0.62)); grad.addColorStop(1, c(tone));
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(wid, len * 0.25, wid * 0.8, len * 0.75, 0, len);
    g.bezierCurveTo(-wid * 0.8, len * 0.75, -wid, len * 0.25, 0, 0); g.fill();
    g.fillStyle = 'rgba(30,50,10,0.13)'; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(wid, len * 0.25, wid * 0.8, len * 0.75, 0, len); g.fill();
    g.strokeStyle = 'rgba(255,255,220,0.35)'; g.lineWidth = Math.max(1, wid * 0.07);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, len * 0.94); g.stroke();
    g.restore();
  };
  cell(0, 0, () => { // broad leaf cluster, dark layer first
    for (let i = 0; i < 46; i++) {
      const k = i / 46, a = rng.range(0, 6.28), r = rng.range(0, 1) ** 0.6 * 165;
      leaf(C / 2 + Math.cos(a) * r * 0.75, C / 2 + Math.sin(a) * r * 0.75, rng.range(75, 120), rng.range(22, 34), a - Math.PI / 2 + rng.range(-0.7, 0.7), 0.5 + 0.5 * k);
    }
  });
  cell(1, 0, () => { // frond
    g.strokeStyle = 'rgb(170,175,110)'; g.lineWidth = 9; g.beginPath(); g.moveTo(C / 2, 4); g.lineTo(C / 2, C - 24); g.stroke();
    for (let i = 0; i < 21; i++) {
      const t = i / 21, y = 30 + t * (C - 90), l = 205 * Math.sin(Math.PI * (0.3 + 0.62 * t)) + 26;
      for (const s of [-1, 1]) leaf(C / 2, y, l, 11, s * -(1.15 - t * 0.7), rng.range(0.74, 1));
    }
  });
  cell(0, 1, () => { // vine strand
    g.strokeStyle = 'rgb(120,110,70)'; g.lineWidth = 7; g.beginPath(); g.moveTo(C / 2, C);
    for (let y = C; y > 20; y -= 16) g.lineTo(C / 2 + Math.sin(y * 0.03) * 26, y); g.stroke();
    for (let i = 0; i < 44; i++) {
      const y = C - 8 - i * 11, s = i % 2 ? 1 : -1;
      leaf(C / 2 + Math.sin(y * 0.03) * 26, y, rng.range(80, 135), rng.range(30, 42), s * -rng.range(1.7, 2.5), rng.range(0.62, 1));
    }
  });
  cell(1, 1, () => { // grass
    for (let i = 0; i < 40; i++) {
      const x = C / 2 + (rng.next() - 0.5) * 330;
      leaf(x, 6, rng.range(190, 470), rng.range(8, 14), -(x - C / 2) / 330 * 0.9 + rng.range(-0.12, 0.12), rng.range(0.6, 1));
    }
  });
  const src = g.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const a = (y * S + x) * 4, b = ((S - 1 - y) * S + x) * 4, al = src[a + 3];
    // give transparent texels leaf colour so mipmaps never bleed dark fringes
    out[b] = al > 40 ? src[a] : 165; out[b + 1] = al > 40 ? src[a + 1] : 178; out[b + 2] = al > 40 ? src[a + 2] : 128;
    out[b + 3] = al;
  }
  return dataTexture(out, S, { srgb: true, repeat: false });
}

/** Small tiling normal map: woven threads or pebbled leather. */
export function grainNormal(kind, n = 64) {
  const h = new Float32Array(n * n), cells = Array.from({ length: 40 }, (_, i) => [(i * 0.754877) % 1, (i * 0.56984) % 1]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n;
    if (kind === 'weave') {
      const a = Math.sin(u * Math.PI * 16), b = Math.sin(v * Math.PI * 16);
      h[y * n + x] = (Math.floor(u * 16) + Math.floor(v * 16)) % 2 ? Math.abs(a) * 0.9 : Math.abs(b) * 0.9;
    } else {
      let d1 = 9, d2 = 9;
      for (const [cx, cy] of cells) { const dx = Math.abs(u - cx), dy = Math.abs(v - cy), d = Math.hypot(Math.min(dx, 1 - dx), Math.min(dy, 1 - dy)); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
      h[y * n + x] = Math.min(1, (d2 - d1) * 14);
    }
  }
  const data = new Uint8Array(n * n * 4), at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = at(x - 1, y) - at(x + 1, y), dy = at(x, y - 1) - at(x, y + 1), l = Math.hypot(dx, dy, 1);
    data.set([(dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
