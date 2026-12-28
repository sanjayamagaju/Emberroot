/**
 * Sculpts the playable runners. Each is a set of SkinnedMeshes sharing one skeleton, named
 * `<head|body>__<material>`: the head is separate so first-person view can hide it, and the
 * `cloth` and `accent` materials are tinted at runtime by the chosen outfit.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { at, boxUV, chamferBox, loft, prep, tint } from '../src/utils/GeometryKit.js';
import { clamp, fbm, lerp, smoothstep } from '../src/utils/math.js';
import { NAMES, boneId, makeBones, makeRig } from './rig.mjs';

const { abs, exp, sin, cos, PI, max, min, hypot } = Math;
const HEAD_Y = 1.606;

const BUILDS = {
  ira: { female: true, shoulder: 0.178, chest: [0.142, 0.1], waist: [0.116, 0.086], hip: [0.158, 0.116], limb: 0.95, skin: 0xb97c55, lip: 0x8a3a34, hair: 0x2b1a13, hairHi: 0x523324, eye: 0x4b6b45, face: { w: 0.97, taper: 0.36, brow: 0.5, nose: 0.86, chin: 0.8, lips: 1.15 }, top: 'tunic', hairStyle: 'braid', pack: 'satchel', pants: 0x4d4238, boot: 0x5a3822 },
  torin: { female: false, shoulder: 0.208, chest: [0.172, 0.122], waist: [0.142, 0.106], hip: [0.156, 0.114], limb: 1.12, skin: 0xc98f68, lip: 0xa86853, hair: 0x4a2c1a, hairHi: 0x7a4c2c, eye: 0x4d6f86, face: { w: 1.05, taper: 0.22, brow: 1.2, nose: 1.1, chin: 1.25, lips: 0.8 }, top: 'vest', hairStyle: 'swept', beard: 0.0075, pack: 'roll', pants: 0x3d4247, boot: 0x3f2a1c },
  zuri: { female: true, shoulder: 0.182, chest: [0.144, 0.102], waist: [0.118, 0.088], hip: [0.158, 0.118], limb: 1.0, skin: 0x5f3a26, lip: 0x7a3030, hair: 0x15100e, hairHi: 0x33241d, eye: 0x3a2317, face: { w: 1.0, taper: 0.32, brow: 0.55, nose: 1.0, chin: 0.85, lips: 1.5 }, top: 'wrap', hairStyle: 'curls', pack: 'pouch', pants: 0x6b5a45, boot: 0x4a3020 },
  bram: { female: false, shoulder: 0.2, chest: [0.164, 0.124], waist: [0.152, 0.122], hip: [0.158, 0.12], limb: 1.05, skin: 0xd3a27f, lip: 0xad7360, hair: 0x9c968c, hairHi: 0xd0cabd, eye: 0x5b6a70, face: { w: 1.03, taper: 0.24, brow: 1.1, nose: 1.25, chin: 1.0, lips: 0.7 }, top: 'coat', hairStyle: 'hat', beard: 0.012, pack: 'frame', pants: 0x5d5344, boot: 0x4a3222 },
};

/** Normals averaged by position, so seams between rings and colours stay invisible. */
function smooth(g) {
  const G = g.index ? g.toNonIndexed() : g, p = G.attributes.position, sum = new Map(), key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), keys = [];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c);
    for (let k = 0; k < 3; k++) { const q = keys[i + k] = key(i + k); if (!sum.has(q)) sum.set(q, new THREE.Vector3()); sum.get(q).add(b); }
  }
  const n = new Float32Array(p.count * 3);
  keys.forEach((k, i) => { a.copy(sum.get(k)).normalize().toArray(n, i * 3); });
  G.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return G;
}
function sculpt(g, fn) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(p.getX(i), p.getY(i), p.getZ(i)));
  return g;
}
const paint = (g, fn) => {
  const p = g.attributes.position, c = new THREE.Color(), arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { fn(c, p.getX(i), p.getY(i), p.getZ(i)); c.toArray(arr, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return g;
};
/** weights: bone name, or (x,y,z) => [[bone, weight], ...] */
function skin(g, weights) {
  const G = boxUV(g, 9), p = G.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const w = typeof weights === 'string' ? [[weights, 1]] : weights(p.getX(i), p.getY(i), p.getZ(i)).filter((q) => q[1] > 0.001).slice(0, 4);
    const total = w.reduce((s, q) => s + q[1], 0);
    w.forEach(([b, v], k) => { si[i * 4 + k] = boneId(b); sw[i * 4 + k] = v / total; });
  }
  G.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); G.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return G;
}
/** Blend down a chain of bones by height: [[bone, joint height above it], ...]. */
const chain = (list, r = 0.045) => (x, y) => {
  let i = 0; while (i < list.length - 1 && y < list[i + 1][1]) i++;
  const out = [];
  const up = i > 0 ? smoothstep(list[i][1] - r, list[i][1] + r, y) : 0, down = i < list.length - 1 ? 1 - smoothstep(list[i + 1][1] - r, list[i + 1][1] + r, y) : 0;
  out.push([list[i][0], max(0.001, 1 - up - down)]);
  if (up) out.push([list[i - 1][0], up]); if (down) out.push([list[i + 1][0], down]);
  return out;
};
const rings = (rows, hex) => rows.map(([x, y, z, rx, rz, c]) => ({ p: [x, y, z], rx, rz, color: c ?? hex }));
const folds = (amp, fy = 22) => (x, y, z) => { // creases: noise stretched around the body
  const l = hypot(x, z) || 1, d = (fbm(x * 9 + 4, y * fy, z * 9 + 7, 2) - 0.5) * 2 * amp; return [x + (x / l) * d, y, z + (z / l) * d];
};
const gauss = (d, s) => exp(-((d / s) ** 2));

// --- head ---------------------------------------------------------------------
/** Surface of the face for a direction. x right, y up, front is -z; metres from the head centre. */
function facePoint(dx, dy, dz, F, female) {
  const f = smoothstep(0.05, 0.55, -dz);
  let x = dx * 0.0745 * F.w, y = dy * 0.119, z = dz * 0.097;
  if (dy < 0) { const t = -dy; x *= 1 - F.taper * t ** 1.5; if (dz > 0) z *= 1 - 0.62 * smoothstep(0.1, 0.95, t); else z *= 1 - 0.1 * t; } else x *= 1 + 0.05 * sin(PI * dy);
  const g = (cx, cy, sx, sy) => gauss(abs(x) - cx, sx) * gauss(y - cy, sy) * f;
  z -= 0.0048 * F.brow * g(0.026, 0.031, 0.024, 0.009);
  z += 0.0135 * g(0.0315, 0.0095, 0.0155, 0.0115);
  z -= 0.0045 * g(0.044, -0.019, 0.017, 0.016);
  z += 0.004 * g(0.05, -0.055, 0.016, 0.02);
  const t = clamp((0.022 - y) / 0.054, 0, 1), under = smoothstep(-0.0405, -0.031, y);
  z -= (0.003 + 0.019 * F.nose * t ** 1.35) * gauss(x, 0.0055 + 0.0065 * t) * under * smoothstep(0.036, 0.012, y) ** 0 * f * (y < 0.03 ? 1 : gauss(y - 0.03, 0.01));
  z -= 0.0065 * F.nose * g(0.0115, -0.0285, 0.0058, 0.0062);
  z -= 0.0074 * F.lips * g(0, -0.051, 0.019, 0.0085); z += 0.0036 * gauss(x, 0.022) * gauss(y + 0.0515, 0.0021) * f; z += 0.0034 * g(0, -0.0665, 0.017, 0.0055);
  z -= 0.0085 * F.chin * g(0, -0.0905, female ? 0.015 : 0.021, 0.014);
  return [x, y, z];
}
/** Sphere grid with vertices concentrated on the face. */
function faceGrid(map, U = 60, V = 54) {
  const pos = [], idx = [];
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
    const u = (i / U) * 2 - 1, a = u * PI - 0.62 * sin(u * PI), e = ((j / V) - 0.5) * PI, ee = e - 0.18 * sin(2 * e); // a = 0 faces front
    pos.push(...map(cos(ee) * sin(a), sin(ee), -cos(ee) * cos(a), a));
  }
  const w = U + 1;
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const q = j * w + i; idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal, m = Math.floor(V / 2) * w + Math.floor(U / 2); // front vertex must face -z
  if (n.getZ(m) > 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); }
  return g;
}
/** Shell over the head where mask(a, y, x) > 0, thickening to `volume`: scalp hair and beards. */
function shell(B, mask, volume) {
  const keep = [];
  const g = faceGrid((dx, dy, dz, a) => {
    const [x, y, z] = facePoint(dx, dy, dz, B.face, B.female), m = mask(abs(a), y, x), v = m > 0 ? volume(a, y, dx, dy, dz) * smoothstep(0, 1, m) : -0.004;
    keep.push(m); return [x + dx * v, y + dy * v, z + dz * v];
  }, 72, 60);
  const src = g.index.array, out = [];
  for (let i = 0; i < src.length; i += 3) if (max(keep[src[i]], keep[src[i + 1]], keep[src[i + 2]]) > 0) out.push(src[i], src[i + 1], src[i + 2]);
  g.setIndex(out); return g;
}
const curve = (keys) => (a) => { let i = 0; while (i < keys.length - 2 && a > keys[i + 1][0]) i++; const [p, q] = [keys[i], keys[i + 1]]; return lerp(p[1], q[1], smoothstep(p[0], q[0], a)); };

function buildHead(B, add) {
  const F = B.face, up = (g) => g.translate(0, HEAD_Y, 0), H = (m, g, w = 'head') => add('head', m, smooth(g), w);
  const skinC = new THREE.Color(B.skin), lip = new THREE.Color(B.lip), hairC = new THREE.Color(B.hair), hi = new THREE.Color(B.hairHi), shade = new THREE.Color(B.skin).multiplyScalar(0.62), flush = new THREE.Color(B.skin).lerp(new THREE.Color(0xc4533e), 0.3);
  const face = faceGrid((x, y, z) => facePoint(x, y, z, F, B.female));
  paint(face, (c, x, y, z) => {
    const f = z < 0 ? 1 : 0, k = (cx, cy, sx, sy) => gauss(abs(x) - cx, sx) * gauss(y - cy, sy) * f;
    c.copy(skinC).multiplyScalar(0.95 + 0.1 * fbm(x * 60, y * 60, z * 60, 2));
    c.lerp(flush, 0.5 * k(0.043, -0.02, 0.016, 0.014) + 0.4 * k(0, -0.027, 0.012, 0.01)); c.lerp(shade, 0.5 * k(0.0315, 0.012, 0.015, 0.01) + 0.4 * smoothstep(-0.085, -0.115, y));
    c.lerp(lip, clamp(1.35 * k(0, -0.051, 0.0175, 0.0068), 0, 0.95)); c.lerp(shade, 0.85 * gauss(x, 0.02) * gauss(y + 0.0515, 0.0016) * f);
    if (!B.female) c.lerp(hairC, 0.16 * smoothstep(-0.03, -0.055, y) * f);
  });
  H('skin', up(face));
  for (const s of [-1, 1]) {
    const ex = s * 0.0312, ey = HEAD_Y + 0.0095, ez = -0.0672;
    const ball = new THREE.SphereGeometry(0.0128, 18, 14).rotateX(-PI / 2); // pole forward
    paint(ball, (c, x, y, z) => { const r = hypot(x, y); if (z > -0.004 || r > 0.0072) c.set(0xd9d0c4); else if (r > 0.0062) c.set(0x17120f); else if (r > 0.0031) c.set(B.eye); else c.set(0x080706); });
    H('eye', ball.translate(ex, ey, ez));
    H('skin', at(tint(new THREE.SphereGeometry(0.0141, 16, 8, 0, PI * 2, 0, PI * 0.33), shade.clone().lerp(skinC, 0.6).getHex()), ex, ey, ez, -0.24, 0, s * -0.1));
    H('skin', at(tint(new THREE.SphereGeometry(0.0138, 16, 6, 0, PI * 2, 0, PI * 0.24), skinC.getHex()), ex, ey, ez, PI + 0.42));
    H('hair', lashes(ex, ey, ez, B.female ? 0.0011 : 0.0006));
    // brow follows the ridge
    const th = B.female ? 0.0026 : 0.0042, brow = [0, 1, 2, 3, 4].map((i) => { const t = i / 4, x = 0.0135 + t * 0.033, y = 0.0275 + 0.0055 * (1 - (1 - t * 0.9) ** 2), d = new THREE.Vector3(x / 0.0745, y / 0.119, 0); d.z = -Math.sqrt(max(0.05, 1 - d.x ** 2 - d.y ** 2)); const q = facePoint(d.x, d.y, d.z, F, B.female); return { p: [s * x, HEAD_Y + y, q[2] - 0.0012], rx: th * (1 - 0.65 * t), rz: th * 0.9, color: B.hair }; });
    H('hair', loft(brow, 6));
    const ear = sculpt(new THREE.SphereGeometry(1, 14, 12), (x, y, z) => { const dent = gauss(hypot(y - 0.1, z), 0.55) * (x > 0 ? 0.65 : 0); return [s * (x * 0.0085 - dent * 0.0085), y * 0.031 * (y < 0 ? 1 - 0.12 * -y : 1), z * 0.0175 * (y < 0 ? 0.78 : 1)]; });
    H('skin', smoothFlip(at(tint(ear, flush.getHex()), s * 0.0745 * F.w, HEAD_Y - 0.004, 0.008, -0.18, s * -0.3), s));
    if (B.female) H('metal', at(tint(new THREE.TorusGeometry(0.011, 0.0017, 5, 14), 0xe5b04a), s * 0.077, HEAD_Y - 0.045, 0.004, 0, PI / 2));
  }
  // neck, with the two tendons that catch light at the front
  const nr = B.female ? 0.047 : 0.057;
  const neck = loft(rings([[0, 1.4, 0.02, nr * 1.45, nr * 1.2], [0, 1.44, 0.015, nr * 1.1, nr * 1.05], [0, 1.485, 0.008, nr, nr], [0, 1.53, 0.004, nr * 0.98, nr * 1.05], [0, 1.575, 0.008, nr * 0.92, nr * 1.05]], B.skin), 20);
  sculpt(neck, (x, y, z) => [x, y, z - 0.004 * gauss(abs(x) - 0.018 - (y - 1.44) * 0.25, 0.009) * (z < 0 ? 1 : 0)]);
  add('body', 'skin', smooth(neck), chain([['head', 9], ['neck', 1.54], ['chest', 1.45]], 0.03));

  // --- hair ---
  const line = curve([[0, 0.068], [0.55, 0.066], [0.95, 0.046], [1.2, 0.004], [1.42, 0.0], [1.6, 0.03], [1.95, 0.016], [2.25, -0.045], [PI, -0.07]]);
  const strand = (a, y) => 0.0022 * sin(a * 46 + 14 * fbm(a * 3 + 9, y * 22, 2, 2)) * smoothstep(0.02, 0.05, y + 0.09);
  const streak = (g) => paint(g, (c, x, y, z) => c.copy(hairC).lerp(hi, clamp(fbm(Math.atan2(x, -z) * 11, y * 9, 3, 3) * 1.7 - 0.6, 0, 1)));
  const scalp = (vol) => up(streak(shell(B, (a, y) => (y - line(a)) / 0.017, vol)));
  if (B.hairStyle === 'braid') {
    H('hair', scalp((a, y, dx, dy) => 0.0105 + 0.004 * max(0, dy) + strand(a, y)));
    const S = 26, path = (t) => [0, lerp(1.6, 1.03, t), lerp(0.108, 0.19, sin(min(1, t * 1.5) * PI / 2))];
    for (let k = 0; k < 3; k++) { // three interwoven strands
      const row = [];
      for (let i = 0; i <= S; i++) { const t = i / S, [, y, z] = path(t), ph = t * PI * 8.5 + (k * 2 * PI) / 3, r = 0.021 * (1 - 0.45 * t) * (0.7 + 0.3 * sin(min(1, t * 6) * PI / 2)); row.push([sin(ph) * r * 0.95, y, z + sin(2 * ph) * r * 0.42, r * 0.8, r * 0.72, k % 2 ? B.hair : B.hairHi]); }
      H('hair', loft(rings(row), 8), chain([['head', 9], ['braid1', 1.6], ['braid2', 1.42], ['braid3', 1.24]], 0.07));
    }
    H('metal', loft(rings([[0, 1.05, 0.19, 0.017, 0.015], [0, 1.015, 0.19, 0.018, 0.016]], 0xe5b04a), 10), 'braid3');
    H('hair', loft(rings([[0, 1.02, 0.19, 0.012, 0.011], [0, 0.98, 0.192, 0.019, 0.014], [0, 0.92, 0.196, 0.003, 0.003]], B.hair), 8), 'braid3');
    for (const s of [-1, 1]) H('hair', loft(rings([[s * 0.052, HEAD_Y + 0.07, -0.062, 0.006, 0.005], [s * 0.071, HEAD_Y + 0.035, -0.05, 0.009, 0.005], [s * 0.0765, HEAD_Y - 0.005, -0.038, 0.008, 0.004], [s * 0.075, HEAD_Y - 0.045, -0.036, 0.0045, 0.003], [s * 0.07, HEAD_Y - 0.075, -0.042, 0.001, 0.001]], B.hair), 6)); // loose locks
  } else if (B.hairStyle === 'swept') {
    H('hair', scalp((a, y, dx, dy, dz) => 0.006 + 0.021 * smoothstep(0.35, 0.95, dy) * (1 + 0.5 * max(0, -dz)) + strand(a, y)));
    for (let i = 0; i < 26; i++) { // clumps combed back from the hairline
      const u = ((i / 25) * 2 - 1) * 0.78, r = 0.0085 + 0.004 * sin(i * 7.1), x = u * 0.058, lift = 0.012 + 0.01 * (0.5 + 0.5 * sin(i * 3.7)) * (1 - abs(u) * 0.5), y0 = HEAD_Y + 0.071 - abs(u) * 0.014;
      H('hair', loft(rings([[x * 0.95, y0 + 0.01, -0.07 + abs(u) * 0.02, r * 0.4, r * 0.4], [x * 1.0 + 0.004, y0 + 0.028 + lift * 0.7, -0.05, r, r * 0.7], [x * 1.05 + 0.01, HEAD_Y + 0.121 + lift * 0.5 - abs(u) * 0.028, -0.008, r, r * 0.6], [x * 1.03 + 0.01, HEAD_Y + 0.108 - abs(u) * 0.028, 0.05, r * 0.3, r * 0.2]], i % 3 ? B.hair : B.hairHi), 7));
    }
  } else if (B.hairStyle === 'curls') {
    H('hair', scalp((a, y, dx, dy) => 0.011 + 0.008 * max(0, dy) + 0.003 * sin(a * 21) * sin(y * 240)));
    for (let i = 0; i < 150; i++) { // spiral-distributed coils over the scalp
      const v = 1 - ((i + 0.5) / 150) * 1.42, q = Math.sqrt(max(0, 1 - v * v)), a = i * 2.39996, dx = sin(a) * q, dz = -cos(a) * q, p = facePoint(dx, v, dz, F, true);
      const az = abs(Math.atan2(dx, -dz)); if (p[1] < line(az) + 0.012) continue;
      const o = 0.017 + 0.012 * max(0, v), r = 0.0125 + 0.004 * sin(i * 5.3);
      H('hair', at(tint(new THREE.TorusGeometry(r * 0.72, r * 0.46, 5, 9), i % 4 ? B.hair : B.hairHi), p[0] + dx * o, HEAD_Y + p[1] + v * o, p[2] + dz * o, i * 1.3, i * 2.1, 0));
    }
    const band = loft(rings([-0.012, 0.012].map((d) => [0, 0, d, 1, 1]), 0xffffff), 40, { capStart: false, capEnd: false });
    void band;
    add('head', 'accent', smooth(headband(B, 0.058, 0.026, 0.013)), 'head');
  } else { // hat over short grey sides
    H('hair', scalp((a, y) => 0.0055 + strand(a, y) * 0.7));
    const hat = loft([[0.068, 0.142, 0.158], [0.071, 0.146, 0.162], [0.074, 0.092, 0.112], [0.076, 0.0885, 0.108], [0.1, 0.088, 0.107], [0.135, 0.083, 0.1], [0.165, 0.076, 0.09], [0.176, 0.06, 0.072], [0.17, 0.03, 0.045]].map(([y, rx, rz]) => ({ p: [0, y, 0.006], rx, rz, color: 0x6a4c30 })), 36);
    sculpt(hat, (x, y, z) => { const r = hypot(x, z), brim = smoothstep(0.1, 0.15, r); return [x * (1 - 0.1 * smoothstep(0.13, 0.18, y) * gauss(z + 0.05, 0.04)), y + brim * (0.026 * (x / 0.146) ** 2 - 0.013 * (z / 0.16) ** 2) - 0.016 * gauss(x, 0.02) * smoothstep(0.15, 0.17, y), z]; });
    H('leather', up(hat).applyMatrix4(new THREE.Matrix4()));
    add('head', 'accent', smooth(up(loft([0.078, 0.101].map((y) => ({ p: [0, y, 0.006], rx: 0.0905, rz: 0.11, color: 0xffffff })), 36, { capStart: false, capEnd: false }))), 'head');
  }
  if (B.beard) {
    const top = curve([[0, -0.034], [0.3, -0.036], [0.62, -0.05], [1.05, -0.022], [1.3, 0.004], [1.5, 0.01], [PI, 0.2]]);
    H('hair', up(streak(shell(B, (a, y, x) => { const mouth = hypot(x / 0.021, (y + 0.0525) / 0.0095); return min((top(a) - y) / 0.012, (mouth - 1) * 1.6, (1.52 - a) * 6); }, (a, y) => B.beard * (0.75 + 0.9 * smoothstep(-0.05, -0.11, y)) + strand(a * 1.6, y) * 0.9))));
  }
}
/** Lash line: hugs the eyeball along the upper lid's edge. */
function lashes(ex, ey, ez, r) {
  const row = [];
  for (let i = 0; i <= 8; i++) { const t = (i / 8) * 2 - 1, a = t * 1.05, y = 0.0046 - 0.0056 * t * t, q = Math.sqrt(max(0, 0.0143 ** 2 - y * y)); row.push({ p: [ex + sin(a) * q, ey + y, ez - cos(a) * q], rx: r * (1.1 - 0.6 * abs(t)), rz: r * (1.1 - 0.6 * abs(t)), color: 0x120c0a }); }
  return loft(row, 5);
}
const smoothFlip = (g, s) => { if (s < 0 || true) { const G = g.index ? g.toNonIndexed() : g; G.computeVertexNormals(); const p = G.attributes.position, n = G.attributes.normal; let dot = 0; const c = new THREE.Vector3(); G.computeBoundingBox(); G.boundingBox.getCenter(c); for (let i = 0; i < p.count; i++) dot += (p.getX(i) - c.x) * n.getX(i) + (p.getY(i) - c.y) * n.getY(i) + (p.getZ(i) - c.z) * n.getZ(i); if (dot < 0) for (const k of Object.keys(G.attributes)) { const at0 = G.attributes[k], z = at0.itemSize, r = at0.array; for (let i = 0; i < at0.count; i += 3) for (let j = 0; j < z; j++) { const t = r[(i + 1) * z + j]; r[(i + 1) * z + j] = r[(i + 2) * z + j]; r[(i + 2) * z + j] = t; } } return G; } return g; };
/** Cloth band wrapped round the head at height y. */
function headband(B, y, h, off) {
  const pos = [], idx = [], N = 48;
  for (let j = 0; j < 4; j++) for (let i = 0; i <= N; i++) {
    const a = (i / N) * PI * 2, yy = y + (j / 3 - 0.5) * h + 0.012 * -cos(a) * -1 * 0.6, dy = clamp(yy / 0.119, -1, 1), q = Math.sqrt(1 - dy * dy), dx = sin(a) * q, dz = -cos(a) * q, p = facePoint(dx, dy, dz, B.face, B.female), o = off + (j === 0 || j === 3 ? -0.003 : 0);
    pos.push(p[0] + dx * o, HEAD_Y + yy, p[2] + dz * o);
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) { const q = j * (N + 1) + i; idx.push(q, q + N + 1, q + 1, q + 1, q + N + 1, q + N + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return smoothFlip(tint(g, 0xffffff), 1);
}

// --- body ---------------------------------------------------------------------
const spineWeights = chain([['chest', 9], ['spine', 1.18], ['hips', 1.03]], 0.06);
/** Skirts follow whichever thigh is under them. */
const skirtWeights = (top, bottom) => (x, y, z) => {
  const down = clamp((top - y) / (top - bottom), 0, 1), side = smoothstep(-0.05, 0.05, x), w = (z < 0 ? 0.98 : 0.86) * down ** (z < 0 ? 0.32 : 0.6);
  return y > top ? spineWeights(x, y) : [['hips', 1 - w], ['legL', w * (1 - side)], ['legR', w * side]];
};
function buildBody(B, rig, add) {
  const [cx, cz] = B.chest, [wx, wz] = B.waist, [hx, hz] = B.hip, sh = B.shoulder, W = 0xffffff, L = B.limb;
  const Bd = (m, g, w) => add('body', m, smooth(g), w);
  const bust = (x, y, z) => [x, y, z - (B.female ? 0.021 * gauss(abs(x) - 0.066, 0.04) * gauss(y - 1.265, 0.052) : 0.009 * gauss(abs(x) - 0.075, 0.055) * gauss(y - 1.3, 0.05)) * (z < 0 ? 1 : 0)];
  /** Torso shell; `o` = how far the garment sits off the body. */
  const torso = (o, y0, y1, hex = W, seg = 28) => {
    const S = section(o);
    const n = Math.round((y1 - y0) / 0.022), row = [];
    for (let i = 0; i <= n; i++) { const y = lerp(y0, y1, i / n), [rx, rz, z] = S(y); row.push([0, y, z, rx, rz, hex]); }
    return sculpt(loft(rings(row), seg), bust);
  };
  const TT = [[0.86, hx * 0.99, hz, 0.006], [0.93, hx, hz, 0.006], [0.99, lerp(hx, wx, 0.55), lerp(hz, wz, 0.6), 0.003], [1.055, wx, wz, 0.002], [1.12, lerp(wx, cx, 0.4), lerp(wz, cz, 0.5), 0.004], [1.2, lerp(wx, cx, 0.85), cz * 0.98, 0.007], [1.28, cx, cz, 0.01], [1.345, cx * 1.02, cz * 0.95, 0.012], [1.395, cx * 0.95, cz * 0.8, 0.014], [1.425, cx * 0.8, cz * 0.69, 0.015], [1.45, cx * 0.54, cz * 0.57, 0.016]];
  /** Body cross-section at a height, `o` metres off the skin: [half width, half depth, centre z]. */
  function section(o) {
    return (y) => { let i = 0; while (i < TT.length - 2 && y > TT[i + 1][0]) i++; const u = clamp((y - TT[i][0]) / (TT[i + 1][0] - TT[i][0]), 0, 1), v = [1, 2, 3].map((k) => lerp(TT[i][k], TT[i + 1][k], u)); return [v[0] + o, v[1] + o, v[2]]; };
  }
  /** Garment shell left open at the front: gap(y) is half the opening in metres. Edges turn inward. */
  const open = (S, y0, y1, gap, hex = W, wave = 0) => {
    const N = 40, M = Math.max(2, Math.round(abs(y1 - y0) / 0.022)), pos = [], idx = [];
    for (let j = 0; j <= M; j++) {
      const y = lerp(y0, y1, j / M), [rx, rz, zc] = S(y), g = Math.asin(clamp(gap(y) / rx, 0, 0.95));
      for (let i = 0; i <= N; i++) {
        const a = lerp(g, 2 * PI - g, clamp((i - 1) / (N - 2), 0, 1)), w = (i === 0 || i === N ? 0.88 : 1) * (1 + wave * ((y0 - y) / (y0 - y1)) * sin(a * 9));
        pos.push(sin(a) * rx * w, y, zc - cos(a) * rz * w);
      }
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = j * (N + 1) + i; idx.push(q, q + N + 1, q + 1, q + 1, q + N + 1, q + N + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    return smoothFlip(tint(g, hex), 1);
  };
  const cut = (g, drop) => { const G = g.index ? g.toNonIndexed() : g, p = G.attributes.position, keep = []; for (let i = 0; i < p.count; i += 3) { const c = [0, 1, 2].map((k) => (p.getComponent(i, k) + p.getComponent(i + 1, k) + p.getComponent(i + 2, k)) / 3); if (!drop(...c)) keep.push(i, i + 1, i + 2); } const out = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(G.attributes)) { const arr = new Float32Array(keep.length * a.itemSize); keep.forEach((v, j) => { for (let q = 0; q < a.itemSize; q++) arr[j * a.itemSize + q] = a.getComponent(v, q); }); out.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize)); } return out; };
  const skirt = (y0, flare, o, mat, hex = W, slit = 0) => {
    const row = []; const n = 9; for (let i = 0; i <= n; i++) { const t = i / n, y = lerp(1.0, y0, t); row.push([0, y, 0.004, lerp(lerp(wx, hx, 0.5), hx + flare, t ** 0.7) + o, lerp(lerp(wz, hz, 0.5), hz + flare, t ** 0.7) + o, i === n ? new THREE.Color(hex).multiplyScalar(0.72).getHex() : hex]); }
    const R = (y) => { const t = (1.0 - y) / (1.0 - y0); return [lerp(lerp(wx, hx, 0.5), hx + flare, t ** 0.7) + o, lerp(lerp(wz, hz, 0.5), hz + flare, t ** 0.7) + o, 0.004]; };
    const g = slit ? open(R, 1.0, y0, (y) => slit + (1.0 - y) * 0.13, hex, 0.04) : sculpt(loft(rings(row), 36, { capStart: false, capEnd: false }), (x, y, z) => { const a = Math.atan2(x, z), k = (1.0 - y) / (1.0 - y0), w = 1 + 0.045 * k * sin(a * 9 + 1.3 * sin(a * 2)); return [x * w, y, z * w]; });
    const back = g.index ? g.toNonIndexed() : g.clone(), inner = back.clone(); // inner face so the hem is never see-through
    for (const a of Object.values(inner.attributes)) for (let i = 0; i < a.count; i += 3) for (let q = 0; q < a.itemSize; q++) { const s = a.array[(i + 1) * a.itemSize + q]; a.array[(i + 1) * a.itemSize + q] = a.array[(i + 2) * a.itemSize + q]; a.array[(i + 2) * a.itemSize + q] = s; }
    sculpt(inner, (x, y, z) => [x * 0.985, y, z * 0.985]);
    add('body', mat, smooth(back), skirtWeights(0.98, y0)); add('body', mat, smooth(inner), skirtWeights(0.98, y0));
  };
  const belt = (y, h, o, hex) => { Bd('leather', torso(o, y - h / 2, y + h / 2, hex), spineWeights); const [, , bz] = [0, 0, lerp(wz, hz, 0.35)]; Bd('metal', at(new THREE.TorusGeometry(0.019, 0.0042, 6, 4), 0, y, -(bz + o + 0.006), 0, 0, PI / 4), 'hips'); };

  if (B.top === 'tunic') {
    Bd('cloth', sculpt(torso(0.009, 0.97, 1.45), folds(0.0038)), spineWeights); skirt(0.72, 0.036, 0.016, 'cloth'); belt(1.015, 0.046, 0.017, 0x6b4227);
    Bd('accent', loft(rings([[0, 1.426, 0.006, 0.08, 0.078], [0, 1.44, 0.006, 0.094, 0.092], [0, 1.459, 0.006, 0.09, 0.087], [0, 1.476, 0.004, 0.073, 0.07], [0, 1.481, 0.004, 0.058, 0.058]], W), 24), 'chest');
    Bd('accent', sculpt(loft(rings([[0.04, 1.465, 0.075, 0.034, 0.02], [0.055, 1.4, 0.14, 0.045, 0.011], [0.075, 1.29, 0.21, 0.056, 0.008], [0.085, 1.2, 0.29, 0.062, 0.007], [0.098, 1.11, 0.38, 0.068, 0.006], [0.1, 1.04, 0.45, 0.07, 0.005], [0.102, 1.01, 0.48, 0.071, 0.005]], W), 12), (x, y, z) => [x, y + 0.006 * sin(x * 90), z]), chain([['chest', 9], ['scarf1', 1.44], ['scarf2', 1.25], ['scarf3', 1.11]], 0.05));
  } else if (B.top === 'vest') {
    Bd('accent', sculpt(torso(0.007, 0.95, 1.45), folds(0.0045)), spineWeights);
    Bd('cloth', sculpt(sculpt(open(section(0.019), 0.97, 1.438, (y) => 0.02 + max(0, y - 1.2) * 0.2), bust), folds(0.002)), spineWeights); belt(0.985, 0.05, 0.021, 0x4a2f1c);
    Bd('accent', loft(rings([[0, 1.435, 0.012, 0.085, 0.08], [0, 1.475, 0.012, 0.074, 0.072], [0, 1.47, 0.012, 0.066, 0.064]], 0xe6e6e6), 20, { capStart: false, capEnd: false }), 'chest');
  } else if (B.top === 'wrap') {
    Bd('cloth', sculpt(torso(0.006, 0.96, 1.4), folds(0.003, 34)), spineWeights); skirt(0.8, 0.026, 0.016, 'cloth'); belt(1.02, 0.038, 0.013, 0x5a3620);
    Bd('skin', torso(0.0, 1.36, 1.449, B.skin), spineWeights);
    for (const s of [-1, 1]) Bd('cloth', loft(rings([[s * 0.085, 1.375, -cz * 0.78, 0.024, 0.006], [s * 0.098, 1.425, -cz * 0.35, 0.022, 0.006], [s * 0.1, 1.437, 0.02, 0.021, 0.006], [s * 0.09, 1.38, cz * 0.84, 0.023, 0.006]], W), 10), 'chest');
    Bd('accent', sculpt(torso(0.013, 1.07, 1.13), folds(0.003, 60)), spineWeights);
    for (let i = 0; i < 15; i++) { const a = (i / 14 - 0.5) * 2.4; Bd('metal', at(tint(new THREE.SphereGeometry(0.0062, 7, 6), i % 3 ? 0xe5b04a : 0x2fa79a), sin(a) * 0.082, 1.44 - cos(a) * 0.03, 0.012 - cos(a) * 0.078), 'chest'); }
  } else {
    Bd('accent', sculpt(torso(0.006, 0.95, 1.45), folds(0.004)), spineWeights);
    Bd('cloth', sculpt(sculpt(open(section(0.024), 0.97, 1.442, (y) => 0.012 + max(0, y - 1.18) * 0.2), bust), folds(0.004)), spineWeights); skirt(0.6, 0.05, 0.026, 'cloth', W, 0.012); belt(1.0, 0.05, 0.03, 0x50341f);
    Bd('cloth', mergeGeometries([open((y) => [lerp(0.104, 0.09, (y - 1.42) / 0.06), lerp(0.1, 0.088, (y - 1.42) / 0.06), 0.016], 1.42, 1.482, () => 0.042, 0xe2e2e2), open((y) => [lerp(0.128, 0.091, (y - 1.43) / 0.052), lerp(0.122, 0.089, (y - 1.43) / 0.052), 0.018], 1.43, 1.482, () => 0.046, 0xe2e2e2)]), 'chest');
  }
  // --- packs ---
  const strap = (s, r, y0, y1) => Bd('leather', loft(rings([[s * (cx * 0.93 + 0.012), y1 - 0.03, cz * 0.35, 0.004, 0.012], [s * (cx + 0.016), y0 - 0.02, -cz * 0.12, 0.004, 0.013], [s * (cx * 0.86 + 0.012), y0, -cz * 0.66 - 0.008, 0.009, 0.01], [s * 0.1, 1.31, -cz - 0.02, 0.015, 0.005], [s * 0.098, 1.36, -cz * 0.93 - 0.016, 0.015, 0.004], [s * 0.098, 1.4, -cz * 0.72 - 0.012, 0.015, 0.004], [s * 0.1, 1.452, 0.01, 0.015, 0.004], [s * 0.096, 1.4, cz * 0.8 + 0.02, 0.015, 0.004], [s * 0.08, y1, cz + 0.03, 0.015, 0.004]], 0x5c3b23), 8), 'chest');
  const bag = (w, h, d, y, hex, o = {}) => { const g = sculpt(new THREE.BoxGeometry(w, h, d, 8, 8, 6), (x, yy, z) => { const nx = x / (w / 2), ny = yy / (h / 2), nz = z / (d / 2), l = (abs(nx) ** 4 + abs(ny) ** 4 + abs(nz) ** 4) ** 0.25 || 1, k = max(abs(nx), abs(ny), abs(nz)) / l, sag = 1 + 0.06 * -ny; return [x * k * sag, yy * k, z * k * sag + 0.003 * sin(x * 50)]; }); Bd(o.mat ?? 'leather', at(tint(g, hex), o.x ?? 0, y, cz + 0.018 + d / 2, 0.06), 'chest'); };
  const roll = (y, z, len, r, hex) => { Bd('fabric', at(tint(new THREE.CylinderGeometry(r, r, len, 18, 3), hex), 0, y, z, 0, 0, PI / 2), 'chest'); for (const s of [-1, 1]) Bd('leather', at(tint(new THREE.TorusGeometry(r + 0.002, 0.0055, 5, 18), 0x4f331f), s * len * 0.28, y, z, 0, PI / 2), 'chest'); };
  if (B.pack === 'satchel') { bag(0.2, 0.22, 0.095, 1.235, 0x7a4c2b); bag(0.206, 0.1, 0.104, 1.3, 0x8c5a34); roll(1.1, cz + 0.066, 0.27, 0.042, 0xcdbd9a); for (const s of [-1, 1]) { strap(s, 0, 1.24, 1.2); Bd('metal', at(chamferBox(0.022, 0.026, 0.006, 0.002), s * 0.05, 1.262, cz + 0.127), 'chest'); } }
  if (B.pack === 'roll') { roll(1.36, cz + 0.07, 0.34, 0.05, 0x7d7a5c); { const S = section(0.028), pos = [], idx = [], N = 48; // one strap across the chest
      for (let j = 0; j < 4; j++) for (let i = 0; i <= N; i++) { const a = (i / N) * PI * 2, y = 1.215 + sin(a) * 0.185 + [-0.025, -0.023, 0.023, 0.025][j], [rx, rz, zc] = S(y), k = j === 0 || j === 3 ? 0.94 : 1; pos.push(sin(a) * rx * k, y, zc - cos(a) * rz * k); }
      for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) { const q = j * (N + 1) + i; idx.push(q, q + N + 1, q + 1, q + 1, q + N + 1, q + N + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); Bd('leather', sculpt(smoothFlip(tint(g, 0x5c3b23), 1), bust), spineWeights); } bag(0.13, 0.13, 0.06, 1.12, 0x5f3d25); }
  if (B.pack === 'pouch') { bag(0.17, 0.17, 0.075, 1.2, 0x6a4327); for (const s of [-1, 1]) strap(s, 0, 1.23, 1.18); Bd('leather', at(tint(sculpt(new THREE.SphereGeometry(0.045, 14, 10), (x, y, z) => [x * 0.7, y, z]), 0x5b3921), hx + 0.022, 0.93, 0.01), 'hips'); }
  if (B.pack === 'frame') { bag(0.27, 0.34, 0.13, 1.24, 0x6f6a45, { mat: 'fabric' }); bag(0.275, 0.11, 0.142, 1.375, 0x5b3a22); bag(0.12, 0.13, 0.05, 1.16, 0x7a7550, { mat: 'fabric' }); roll(1.47, cz + 0.085, 0.34, 0.05, 0xb7a679); for (const s of [-1, 1]) strap(s, 0, 1.2, 1.15); }

  // --- limbs ---
  for (const [S, s] of [['L', -1], ['R', 1]]) {
    const ax = rig[`arm${S}`][1], fx = rig[`fore${S}`][1], wxr = rig[`hand${S}`][1], aw = chain([['chest', 9], [`arm${S}`, 1.415], [`fore${S}`, 1.13], [`hand${S}`, 0.885]], 0.035);
    const X = (y) => (y > 1.13 ? lerp(fx, ax, clamp((y - 1.13) / 0.27, 0, 1)) : lerp(wxr, fx, clamp((y - 0.89) / 0.24, 0, 1)));
    // muscle profile: deltoid, biceps, elbow, forearm belly, wrist
    const A = curve2([[0.875, 0.0225, 0.028], [0.93, 0.026, 0.031], [1.0, 0.0345, 0.0375], [1.07, 0.041, 0.042], [1.12, 0.0385, 0.0405], [1.17, 0.041, 0.0435], [1.25, 0.0445, 0.049], [1.31, 0.0455, 0.05], [1.36, 0.0485, 0.053], [1.4, 0.0465, 0.051], [1.425, 0.036, 0.042], [1.438, 0.012, 0.016]]);
    const arm = (y0, y1, o, hex, seg = 16) => { const n = Math.round((y1 - y0) / 0.018), row = []; for (let i = 0; i <= n; i++) { const y = lerp(y0, y1, i / n), [rx, rz] = A(y); row.push([X(y), y, 0.006 + (y < 1.13 ? (1.13 - y) * -0.035 : 0), rx * L + o, rz * L + o, hex]); } return loft(rings(row), seg); };
    const sleeve = B.top === 'coat' ? 0.93 : B.top === 'vest' ? 1.09 : B.top === 'tunic' ? 1.24 : 9;
    if (sleeve < 9) { Bd(B.top === 'vest' ? 'accent' : 'cloth', sculpt(arm(sleeve, 1.44, 0.0085, W), (x, y, z) => { const [q, , w] = folds(0.0042, 30)(x - X(y), y, z); return [q + X(y), y, w]; }), aw); Bd(B.top === 'vest' ? 'accent' : 'cloth', arm(sleeve - 0.006, sleeve + 0.026, 0.0135, 0xd6d6d6), aw); }
    Bd('skin', arm(0.876, min(1.438, sleeve + 0.02), 0, B.skin), aw);
    if (B.top !== 'coat') { Bd('leather', arm(0.905, B.top === 'vest' ? 0.99 : 1.04, 0.0045, 0x6b4529), aw); for (const y of [0.92, 0.965, B.top === 'vest' ? 0.98 : 1.01]) Bd('leather', arm(y, y + 0.009, 0.0072, 0x46301e), aw); }
    hand(B, s, wxr, L, Bd, `hand${S}`);

    const lx = rig[`shin${S}`][1], lw = chain([['hips', 9], [`leg${S}`, 0.93], [`shin${S}`, 0.5], [`foot${S}`, 0.095]], 0.055), Lg = curve2([[0.09, 0.037, 0.044, 0.004], [0.15, 0.036, 0.043, 0.006], [0.22, 0.044, 0.051, 0.012], [0.32, 0.055, 0.062, 0.016], [0.4, 0.054, 0.059, 0.01], [0.47, 0.052, 0.057, -0.002], [0.53, 0.055, 0.061, -0.005], [0.62, 0.065, 0.074, -0.004], [0.74, 0.073, 0.088, 0], [0.85, 0.075, 0.099, 0.004], [0.93, 0.07, 0.099, 0.006], [0.98, 0.058, 0.086, 0.005]]);
    const leg = (y0, y1, o, hex) => { const n = Math.round((y1 - y0) / 0.02), row = []; for (let i = 0; i <= n; i++) { const y = lerp(y0, y1, i / n), [rx, rz, z] = Lg(y), k = lerp(1, L, 0.6) * (B.top === 'vest' ? 1 : 1 - 0.2 * smoothstep(0.76, 0.88, y)); row.push([y > 0.5 ? lerp(lx, s * 0.083, (y - 0.5) / 0.48) : lx, y, z, rx * k + o, rz * k + o, hex]); } return loft(rings(row), 18); };
    const crease = (x, y, z) => { const c = y > 0.5 ? lerp(lx, s * 0.083, (y - 0.5) / 0.48) : lx, amp = 0.0025 + 0.0045 * (gauss(y - 0.5, 0.07) + gauss(y - 0.88, 0.05)), [q, , w] = folds(amp, 32)(x - c, y, z); return [q + c, y, w]; };
    Bd('fabric', sculpt(leg(0.3, 0.98, 0.006, B.pants), crease), lw);
    // boot: shaft, cuff, laced vamp, sole
    const boot = new THREE.Color(B.boot), darker = boot.clone().multiplyScalar(0.55).getHex();
    Bd('leather', sculpt(leg(0.075, 0.345, 0.0085, B.boot), (x, y, z) => { const [q, , w] = folds(0.003 * gauss(y - 0.13, 0.05) + 0.0008, 50)(x - lx, y, z); return [q + lx, y, w]; }), lw); Bd('leather', leg(0.315, 0.355, 0.015, darker), lw);
    for (const y of [0.17, 0.275]) { Bd('leather', leg(y, y + 0.014, 0.0125, darker), lw); Bd('metal', at(chamferBox(0.006, 0.018, 0.016, 0.0015), lx + s * 0.062, y + 0.007, 0.004), `shin${S}`); }
    const fw = (x, y, z) => { const t = smoothstep(-0.075, -0.12, z) || (z < -0.12 ? 1 : 0), k = z < -0.0975 ? min(1, (-0.0975 - z) / 0.03 + 0.5) : max(0, 0.5 - (z + 0.0975) / 0.03 * 0.5); void t; return [[`toe${S}`, clamp(k, 0, 1)], [`foot${S}`, 1 - clamp(k, 0, 1)]]; };
    const F = [[0.07, 0.022, 0.026, 0.045], [0.06, 0.034, 0.038, 0.05], [0.03, 0.039, 0.05, 0.06], [-0.005, 0.039, 0.052, 0.062], [-0.04, 0.041, 0.043, 0.054], [-0.08, 0.046, 0.034, 0.045], [-0.115, 0.047, 0.028, 0.039], [-0.15, 0.041, 0.023, 0.034], [-0.175, 0.028, 0.017, 0.029], [-0.185, 0.008, 0.007, 0.025]];
    const foot = (y0, o, hex, squash = 1) => loft(F.map(([z, w, h, y]) => ({ p: [lx + s * (z < -0.08 ? (z + 0.08) * -0.03 : 0), squash < 1 ? y0 : y, z - (z < -0.17 ? o : z > 0.06 ? -o : 0)], rx: w + o, rz: squash < 1 ? 0.012 : h, color: hex })), 16);
    Bd('leather', sculpt(foot(0, 0, B.boot), (x, y, z) => [x, max(y, 0.014), z]), fw);
    Bd('leather', sculpt(foot(0.012, 0.005, 0x241a13, 0.5), (x, y, z) => [x, clamp(y, z > 0.02 ? 0 : 0.002, 0.022), z]), fw);
    for (let i = 0; i < 5; i++) Bd('fabric', at(tint(new THREE.CapsuleGeometry(0.0022, 0.03, 2, 5), 0xb8a27a), lx, 0.114 - i * 0.0098 + (i ? 0 : 0.004), -0.022 - i * 0.0135, 0, 0, PI / 2 + (i % 2 ? 0.25 : -0.25)), `foot${S}`);
  }
}
function curve2(keys) { return (y) => { let i = 0; while (i < keys.length - 2 && y > keys[i + 1][0]) i++; const u = clamp((y - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), 0, 1), k = u * u * (3 - 2 * u); return keys[i].slice(1).map((v, j) => lerp(v, keys[i + 1][j + 1], k)); }; }

/** Loosely curled hand: palm, four two-knuckle fingers and a thumb. Palm faces the thigh. */
function hand(B, s, x0, L, Bd, bone) {
  const k = lerp(1, L, 0.7), knuckle = new THREE.Color(B.skin).multiplyScalar(0.86).getHex(), P = (x, y, z) => [x0 + s * x * k, 0.885 - y * k, z * k];
  const palm = [[0, 0, 0, 0.0235, 0.029], [0.001, 0.02, -0.001, 0.021, 0.034], [0.001, 0.045, -0.002, 0.0185, 0.0385], [0, 0.07, -0.002, 0.0155, 0.039], [-0.002, 0.084, -0.002, 0.012, 0.036]];
  Bd('skin', loft(palm.map(([x, y, z, rx, rz]) => ({ p: P(x, y, z), rx: rx * k * 0.92, rz: rz * k, color: B.skin })), 16), bone);
  [[-0.0285, 0.94], [-0.0095, 1.03], [0.0095, 0.98], [0.027, 0.8]].forEach(([z, f], i) => {
    const r = 0.0083 - (i === 3 ? 0.0012 : 0), q = [[0.0, 0.074, r], [0.001, 0.092, r * 1.06], [-0.004, 0.108 * (0.97 + 0.03 * f), r * 0.95], [-0.018, 0.12 * f, r * 0.98], [-0.031, 0.121 * f, r * 0.85], [-0.043, 0.111 * f, r * 0.82], [-0.047, 0.1 * f, r * 0.55]];
    Bd('skin', loft(q.map(([x, y, rr], j) => ({ p: P(x, y, z), rx: rr * k, rz: rr * k, color: j === 3 || j === 1 ? knuckle : B.skin })), 9), bone);
  });
  Bd('skin', loft([[0.0, 0.018, -0.02, 0.0125], [-0.009, 0.04, -0.041, 0.0115], [-0.018, 0.062, -0.047, 0.0095], [-0.027, 0.08, -0.044, 0.0088], [-0.032, 0.09, -0.041, 0.005]].map(([x, y, z, r]) => ({ p: P(x, y, z), rx: r * k, rz: r * k, color: B.skin })), 9), bone);
}

export const CHARACTER_IDS = Object.keys(BUILDS);
export function buildRunner(id) {
  const B = BUILDS[id], rig = makeRig(B.shoulder), bones = makeBones(rig), groups = new Map();
  const add = (part, material, g, weights) => {
    const G = prep(g.index ? g.toNonIndexed() : g, material === 'metal' ? 0xd9a441 : 0xffffff), key = `${part}__${material}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(skin(G, weights));
  };
  buildHead(B, add); buildBody(B, rig, add);
  const scene = new THREE.Group(); scene.name = `Runner_${id}`; scene.add(bones[0]); scene.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const [name, list] of groups) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true }); material.name = name.split('__')[1];
    const mesh = new THREE.SkinnedMesh(mergeVertices(mergeGeometries(list), 1e-4), material); mesh.name = name;
    scene.add(mesh); mesh.updateMatrixWorld(true); mesh.bind(skeleton, new THREE.Matrix4());
  }
  return scene;
}
/** Bones only: carries the animation clips every runner shares. */
export function buildClipRig() { const g = new THREE.Group(); g.name = 'ClipRig'; g.add(makeBones(makeRig())[0]); return g; }
void NAMES;
