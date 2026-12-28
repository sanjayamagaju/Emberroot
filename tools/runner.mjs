/**
 * Player character "Ira": a relic runner in an ochre tunic with a teal scarf, satchel
 * and long braid. One SkinnedMesh, 22 bones, animation clips baked from pose functions.
 * The model faces -Z and stands 1.75 m tall.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { at, chamferBox, loft, prep, tint } from '../src/utils/GeometryKit.js';

const SKIN = 0xb9794f, HAIR = 0x3a2118, TUNIC = 0xd99a3a, TUNIC_D = 0xb87722, TEAL = 0x1f9c96, TEAL_D = 0x167873,
  PANTS = 0x5b4a3c, BOOT = 0x6e4426, BOOT_D = 0x4b2d19, LEATHER = 0x8a5630, WRAP = 0xe6d7b4, GOLD = 0xf0bd4e;

// name: [parent, x, y, z] in model space
const RIG = {
  hips: [null, 0, 0.93, 0], spine: ['hips', 0, 1.06, 0], chest: ['spine', 0, 1.23, 0], neck: ['chest', 0, 1.44, 0], head: ['neck', 0, 1.52, 0],
  braid1: ['head', 0, 1.62, 0.13], braid2: ['braid1', 0, 1.42, 0.2], braid3: ['braid2', 0, 1.24, 0.23],
  scarf1: ['chest', 0.06, 1.42, 0.14], scarf2: ['scarf1', 0.1, 1.24, 0.3], scarf3: ['scarf2', 0.12, 1.1, 0.46],
  armL: ['chest', -0.2, 1.38, 0], foreL: ['armL', -0.235, 1.12, 0], handL: ['foreL', -0.245, 0.88, 0],
  armR: ['chest', 0.2, 1.38, 0], foreR: ['armR', 0.235, 1.12, 0], handR: ['foreR', 0.245, 0.88, 0],
  legL: ['hips', -0.1, 0.9, 0], shinL: ['legL', -0.105, 0.5, 0], footL: ['shinL', -0.105, 0.1, 0.01],
  legR: ['hips', 0.1, 0.9, 0], shinR: ['legR', 0.105, 0.5, 0], footR: ['shinR', 0.105, 0.1, 0.01],
};
const NAMES = Object.keys(RIG);
const id = (n) => NAMES.indexOf(n);

/** rings: [x, y, z, rx, rz, color, [bone, weight, bone2]] */
function limb(rows, radial = 10) {
  const g = loft(rows.map(([x, y, z, rx, rz, hex]) => ({ p: [x, y, z], rx, rz, color: hex })), radial);
  const w = radial + 1, n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const ring = i < rows.length * w ? Math.floor(i / w) : i === rows.length * w ? 0 : rows.length - 1;
    const [b1, w1, b2] = rows[ring][6];
    si[i * 4] = id(b1); sw[i * 4] = w1;
    if (b2) { si[i * 4 + 1] = id(b2); sw[i * 4 + 1] = 1 - w1; }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g.toNonIndexed();
}
function solid(geom, bone, hex) {
  const g = hex === undefined ? prep(geom) : tint(prep(geom), hex), n = g.attributes.position.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = id(bone); sw[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
const ball = (r, x, y, z, s = 1, w = 14, h = 10) => at(new THREE.SphereGeometry(r, w, h), x, y, z, 0, 0, 0, s);

function body() {
  const p = [];
  // torso and tunic skirt
  p.push(limb([
    [0, 0.72, 0, 0.225, 0.19, TUNIC_D, ['hips', 1]], [0, 0.78, 0, 0.215, 0.178, TUNIC_D, ['hips', 1]], [0, 0.78, 0, 0.214, 0.177, TUNIC, ['hips', 1]],
    [0, 0.93, 0, 0.172, 0.135, TUNIC, ['hips', 1]], [0, 1.02, 0, 0.148, 0.112, TUNIC, ['hips', 0.5, 'spine']], [0, 1.12, 0, 0.158, 0.114, TUNIC, ['spine', 0.7, 'chest']],
    [0, 1.25, 0, 0.187, 0.128, TUNIC, ['chest', 1]], [0, 1.36, 0, 0.19, 0.118, TUNIC, ['chest', 1]], [0, 1.43, 0, 0.12, 0.09, TUNIC, ['chest', 1]], [0, 1.46, 0, 0.06, 0.06, SKIN, ['chest', 0.5, 'neck']],
  ], 16));
  p.push(limb([[0, 0.985, 0, 0.166, 0.13, LEATHER, ['hips', 1]], [0, 1.045, 0, 0.158, 0.122, LEATHER, ['hips', 0.6, 'spine']]], 16)); // belt
  p.push(solid(at(chamferBox(0.09, 0.075, 0.03, 0.01), 0, 1.012, -0.128), 'hips', GOLD));
  p.push(limb([[0, 1.4, 0, 0.056, 0.056, SKIN, ['neck', 1]], [0, 1.54, -0.005, 0.054, 0.056, SKIN, ['neck', 0.5, 'head']]], 10));
  // head
  p.push(solid(ball(0.128, 0, 1.63, -0.012, [0.92, 1.1, 1], 18, 14), 'head', SKIN));
  p.push(solid(at(new THREE.ConeGeometry(0.02, 0.05, 5), 0, 1.615, -0.142, -0.5), 'head', 0xad6d45));
  for (const s of [-1, 1]) {
    p.push(solid(ball(0.021, s * 0.045, 1.645, -0.118, [1, 1.15, 0.5], 8, 6), 'head', 0xfdf6ea));
    p.push(solid(ball(0.012, s * 0.044, 1.643, -0.129, [1, 1.2, 0.5], 8, 6), 'head', 0x23413b));
    p.push(solid(at(chamferBox(0.05, 0.01, 0.014, 0.003), s * 0.046, 1.685, -0.125, 0, 0, s * -0.14), 'head', HAIR));
    p.push(solid(ball(0.03, s * 0.118, 1.625, 0, [0.4, 1, 0.7], 7, 6), 'head', SKIN));
    p.push(solid(at(new THREE.TorusGeometry(0.018, 0.005, 4, 8), s * 0.122, 1.585, 0.0, 0, 1.57), 'head', GOLD));
  }
  p.push(solid(at(chamferBox(0.045, 0.009, 0.01, 0.003), 0, 1.57, -0.119), 'head', 0x8e4a37));
  // hair: cap, fringe, headband
  const cap = new THREE.SphereGeometry(0.141, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62);
  p.push(solid(at(cap, 0, 1.645, 0.012, 0.42, 0, 0, [0.96, 1.08, 1]), 'head', HAIR));
  for (const s of [-1, 1]) p.push(solid(ball(0.05, s * 0.07, 1.725, -0.088, [1.25, 0.6, 0.75], 8, 6), 'head', HAIR));
  p.push(solid(at(new THREE.TorusGeometry(0.133, 0.014, 6, 24), 0, 1.698, -0.002, Math.PI / 2 + 0.12, 0, 0, [0.97, 1.03, 1.3]), 'head', TEAL));
  p.push(limb([ // braid
    [0, 1.66, 0.12, 0.05, 0.045, HAIR, ['braid1', 1]], [0, 1.57, 0.165, 0.058, 0.048, 0x4a2b1e, ['braid1', 1]], [0, 1.51, 0.18, 0.043, 0.038, HAIR, ['braid1', 1]],
    [0, 1.44, 0.195, 0.054, 0.045, 0x4a2b1e, ['braid1', 0.5, 'braid2']], [0, 1.38, 0.205, 0.04, 0.035, HAIR, ['braid2', 1]], [0, 1.31, 0.215, 0.048, 0.041, 0x4a2b1e, ['braid2', 1]],
    [0, 1.25, 0.225, 0.034, 0.03, HAIR, ['braid2', 0.5, 'braid3']], [0, 1.19, 0.23, 0.04, 0.035, 0x4a2b1e, ['braid3', 1]], [0, 1.14, 0.235, 0.026, 0.024, GOLD, ['braid3', 1]], [0, 1.11, 0.235, 0.028, 0.025, GOLD, ['braid3', 1]], [0, 1.03, 0.24, 0.006, 0.006, HAIR, ['braid3', 1]],
  ], 8));
  // scarf: neck roll and tail
  p.push(solid(at(new THREE.TorusGeometry(0.088, 0.042, 8, 18), 0, 1.45, 0.005, Math.PI / 2 - 0.15, 0, 0, [1.15, 1.05, 1]), 'chest', TEAL));
  p.push(limb([
    [0.05, 1.45, 0.09, 0.04, 0.02, TEAL, ['chest', 1]], [0.07, 1.37, 0.19, 0.055, 0.016, TEAL, ['scarf1', 1]], [0.1, 1.24, 0.3, 0.066, 0.013, TEAL_D, ['scarf1', 0.5, 'scarf2']],
    [0.115, 1.14, 0.41, 0.074, 0.012, TEAL, ['scarf2', 0.6, 'scarf3']], [0.12, 1.06, 0.52, 0.08, 0.011, GOLD, ['scarf3', 1]], [0.12, 1.03, 0.56, 0.082, 0.01, TEAL_D, ['scarf3', 1]],
  ], 8));
  // satchel, bedroll, strap
  p.push(solid(at(chamferBox(0.25, 0.27, 0.13, 0.03), 0, 1.2, 0.185), 'chest', LEATHER));
  p.push(solid(at(chamferBox(0.262, 0.12, 0.145, 0.03), 0, 1.29, 0.187), 'chest', 0x9d6639));
  p.push(solid(at(chamferBox(0.05, 0.06, 0.02, 0.008), 0, 1.225, 0.262), 'chest', GOLD));
  p.push(solid(at(new THREE.CylinderGeometry(0.058, 0.058, 0.36, 10), 0, 1.075, 0.19, 0, 0, Math.PI / 2), 'chest', WRAP));
  for (const s of [-1, 1]) p.push(solid(at(new THREE.TorusGeometry(0.06, 0.012, 5, 10), s * 0.1, 1.075, 0.19, 0, Math.PI / 2), 'chest', LEATHER));
  for (const s of [-1, 1]) p.push(solid(at(chamferBox(0.035, 0.3, 0.02, 0.006), s * 0.105, 1.27, -0.122, -0.05), 'chest', LEATHER));

  for (const [S, s] of [['L', -1], ['R', 1]]) {
    const A = `arm${S}`, F = `fore${S}`, H = `hand${S}`, T = `leg${S}`, K = `shin${S}`, O = `foot${S}`;
    p.push(limb([ // sleeve, bare arm, wrapped forearm
      [s * 0.15, 1.42, 0, 0.05, 0.055, TUNIC, ['chest', 0.6, A]], [s * 0.2, 1.4, 0, 0.066, 0.068, TUNIC, [A, 0.9, 'chest']], [s * 0.216, 1.3, 0, 0.063, 0.065, TUNIC, [A, 1]], [s * 0.219, 1.27, 0, 0.066, 0.068, TUNIC_D, [A, 1]],
      [s * 0.22, 1.265, 0, 0.047, 0.05, SKIN, [A, 1]], [s * 0.232, 1.16, 0, 0.043, 0.045, SKIN, [A, 0.8, F]], [s * 0.236, 1.1, 0, 0.044, 0.046, SKIN, [F, 0.7, A]], [s * 0.238, 1.06, 0, 0.045, 0.047, WRAP, [F, 1]],
      [s * 0.242, 0.97, 0, 0.038, 0.041, WRAP, [F, 1]], [s * 0.244, 0.91, 0, 0.033, 0.037, WRAP, [F, 1]], [s * 0.244, 0.9, 0, 0.03, 0.034, SKIN, [F, 0.5, H]],
    ], 10));
    p.push(solid(ball(0.045, s * 0.246, 0.85, -0.006, [0.65, 1.25, 1], 9, 7), H, SKIN));
    p.push(solid(ball(0.018, s * 0.226, 0.86, -0.042, [0.8, 1.6, 1], 6, 5), H, SKIN));
    p.push(limb([ // trouser and boot shaft
      [s * 0.085, 0.93, 0, 0.09, 0.1, PANTS, ['hips', 0.7, T]], [s * 0.1, 0.84, 0, 0.098, 0.108, PANTS, [T, 0.85, 'hips']], [s * 0.103, 0.7, 0, 0.088, 0.096, PANTS, [T, 1]], [s * 0.105, 0.56, 0, 0.072, 0.077, PANTS, [T, 0.85, K]],
      [s * 0.105, 0.5, 0, 0.07, 0.074, PANTS, [K, 0.6, T]], [s * 0.105, 0.43, 0.004, 0.07, 0.076, PANTS, [K, 0.9, T]], [s * 0.105, 0.4, 0.004, 0.078, 0.085, BOOT_D, [K, 1]], [s * 0.105, 0.36, 0.006, 0.078, 0.085, BOOT_D, [K, 1]], [s * 0.105, 0.355, 0.006, 0.07, 0.077, BOOT, [K, 1]],
      [s * 0.105, 0.2, 0.01, 0.054, 0.06, BOOT, [K, 1]], [s * 0.105, 0.1, 0.01, 0.054, 0.062, BOOT, [K, 0.4, O]], [s * 0.105, 0.05, 0.005, 0.056, 0.07, BOOT, [O, 1]],
    ], 10));
    p.push(solid(ball(0.062, s * 0.105, 0.045, -0.075, [0.95, 0.68, 1.75], 10, 7), O, BOOT));
    p.push(solid(at(chamferBox(0.12, 0.035, 0.29, 0.015), s * 0.105, 0.017, -0.05), O, BOOT_D));
  }
  return mergeVertices(mergeGeometries(p), 1e-4);
}

// --- animation ------------------------------------------------------------
const TAU = Math.PI * 2, { sin, cos, max, PI } = Math;
/** pose(t 0..1) -> { bone: [rx, ry, rz], pos: [x, y, z] offset of hips } */
function bake(name, duration, frames, pose) {
  const times = [], tracks = {}, root = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const n of NAMES) tracks[n] = [];
  for (let i = 0; i <= frames; i++) {
    const t = i / frames, P = pose(t);
    times.push(t * duration);
    for (const n of NAMES) tracks[n].push(...q.setFromEuler(e.set(...(P[n] ?? [0, 0, 0]))).toArray());
    const o = P.pos ?? [0, 0, 0];
    root.push(RIG.hips[1] + o[0], RIG.hips[2] + o[1], RIG.hips[3] + o[2]);
  }
  return new THREE.AnimationClip(name, duration, [
    ...NAMES.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, tracks[n])),
    new THREE.VectorKeyframeTrack('hips.position', times, root),
  ]);
}
/** Piecewise pose interpolation: [[time, pose], ...] with smooth easing. */
const keyed = (keys) => (t) => {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [ta, a] = keys[i], [tb, b] = keys[i + 1];
  let u = Math.min(1, max(0, (t - ta) / (tb - ta))); u = u * u * (3 - 2 * u);
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? [0, 0, 0], y = b[k] ?? [0, 0, 0]; out[k] = x.map((v, j) => v + (y[j] - v) * u);
  }
  return out;
};

function clips() {
  const run = bake('Run', 0.62, 24, (t) => {
    const p = t * TAU, L = p, R = p + PI;
    const thigh = (a) => 0.32 + 0.92 * sin(a);
    const knee = (a) => -(0.28 + 1.5 * max(0, cos(a + 0.35)) ** 1.2);
    const foot = (a) => 0.1 - 0.5 * max(0, cos(a + 2.6));
    const arm = (a) => -0.12 + 0.95 * sin(a);
    return {
      pos: [0, -0.05 + 0.055 * cos(2 * p + 0.6), 0], hips: [-0.16, 0.16 * sin(p), 0.05 * cos(p)],
      spine: [-0.1, -0.16 * sin(p), 0], chest: [-0.06, -0.24 * sin(p), -0.04 * cos(p)], neck: [0.1, 0.1 * sin(p), 0], head: [0.16, 0.12 * sin(p), 0],
      legL: [thigh(L), 0, 0], shinL: [knee(L), 0, 0], footL: [foot(L), 0, 0], legR: [thigh(R), 0, 0], shinR: [knee(R), 0, 0], footR: [foot(R), 0, 0],
      armL: [arm(R), 0, -0.16], foreL: [1.5 + 0.25 * sin(R), 0, 0.2], armR: [arm(L), 0, 0.16], foreR: [1.5 + 0.25 * sin(L), 0, -0.2],
      braid1: [-0.35 + 0.12 * sin(2 * p), 0, 0.12 * sin(p)], braid2: [-0.4 + 0.22 * sin(2 * p - 1), 0, 0.2 * sin(p - 0.8)], braid3: [-0.25 + 0.3 * sin(2 * p - 2), 0, 0.26 * sin(p - 1.5)],
      scarf1: [-0.35 + 0.15 * sin(2 * p), 0.1 * sin(p), 0], scarf2: [-0.2 + 0.3 * sin(2 * p - 1.2), 0.2 * sin(p - 1), 0], scarf3: [-0.1 + 0.4 * sin(2 * p - 2.4), 0.25 * sin(p - 2), 0],
    };
  });
  const idle = bake('Idle', 3.2, 24, (t) => {
    const b = sin(t * TAU), s = sin(t * TAU - 0.8);
    return {
      pos: [0.02, -0.02 + 0.006 * b, 0], hips: [0, 0.12, -0.03], spine: [-0.02 + 0.015 * b, 0, 0.03], chest: [0.02 + 0.02 * b, 0.05, 0.02], head: [0.02 * s, -0.14 + 0.1 * sin(t * TAU + 1), 0],
      legL: [0.16, 0, -0.07], shinL: [-0.26, 0, 0], footL: [0.1, 0.2, 0.07], legR: [0.02, 0, 0.05], shinR: [-0.08, 0, 0], footR: [0.05, -0.2, -0.05],
      armL: [0.06 + 0.03 * b, 0, -0.14], foreL: [0.32, 0, 0], armR: [0.05 - 0.03 * b, 0, 0.32], foreR: [0.95, -0.9, 0], handR: [0, 0, 0.3],
      braid1: [0.02 * s, 0, 0.03 * s], scarf1: [0.25 + 0.05 * s, 0, 0], scarf2: [0.35 + 0.08 * s, 0.05 * b, 0], scarf3: [0.3 + 0.1 * b, 0, 0],
    };
  });
  const tail = (a, b, c) => ({ braid1: [a, 0, 0], braid2: [b, 0, 0], braid3: [c, 0, 0], scarf1: [a, 0, 0], scarf2: [b, 0.1, 0], scarf3: [c, 0, 0] });
  const jump = bake('Jump', 1, 20, keyed([
    [0, { hips: [-0.25, 0, 0], legL: [1.1, 0, 0], shinL: [-0.9, 0, 0], legR: [-0.45, 0, 0], shinR: [-0.25, 0, 0], footR: [-0.6, 0, 0], armL: [-0.5, 0, -0.3], foreL: [0.9, 0, 0], armR: [1.5, 0, 0.3], foreR: [0.9, 0, 0], head: [0.15, 0, 0], ...tail(0.2, 0.3, 0.2) }],
    [0.4, { pos: [0, 0.05, 0], hips: [-0.32, 0, 0], spine: [-0.15, 0, 0], legL: [1.65, 0, -0.05], shinL: [-1.75, 0, 0], legR: [0.65, 0, 0.05], shinR: [-1.75, 0, 0], footR: [-0.4, 0, 0], armL: [1.0, 0, -1.0], foreL: [0.8, 0, 0], armR: [1.4, 0, 0.9], foreR: [0.7, 0, 0], head: [0.25, 0, 0], ...tail(-0.4, -0.3, -0.3) }],
    [0.8, { hips: [-0.12, 0, 0], legL: [0.85, 0, 0], shinL: [-0.5, 0, 0], footL: [0.2, 0, 0], legR: [-0.1, 0, 0], shinR: [-0.9, 0, 0], armL: [0.3, 0, -1.2], foreL: [0.5, 0, 0], armR: [0.2, 0, 1.2], foreR: [0.5, 0, 0], head: [-0.1, 0, 0], ...tail(-1.3, -0.7, -0.4) }],
    [1, { pos: [0, -0.12, 0], hips: [-0.25, 0, 0], legL: [0.8, 0, 0], shinL: [-0.9, 0, 0], legR: [0.1, 0, 0], shinR: [-0.9, 0, 0], armL: [0.1, 0, -0.7], foreL: [1.1, 0, 0], armR: [0, 0, 0.7], foreR: [1.1, 0, 0], ...tail(-0.8, -0.4, -0.2) }],
  ]));
  const low = { pos: [0, -0.7, 0.1], hips: [1.02, 0.25, 0], spine: [-0.12, 0, 0], chest: [-0.2, -0.1, 0], neck: [-0.25, 0, 0], head: [-0.35, 0, 0], legL: [0.52, 0, -0.08], shinL: [-0.06, 0, 0], footL: [0.1, 0, 0], legR: [1.15, 0, 0.12], shinR: [-1.75, 0, 0], armL: [-1.2, 0, -0.55], foreL: [0.5, 0, 0], armR: [0.7, 0, 0.9], foreR: [0.5, 0, 0], ...tail(-0.9, -0.4, -0.2) };
  const slide = bake('Slide', 1, 20, (t) => {
    const k = keyed([[0, { hips: [-0.1, 0, 0], legL: [0.8, 0, 0], shinL: [-0.6, 0, 0], shinR: [-1, 0, 0], armL: [0, 0, -0.4], armR: [0.4, 0, 0.4] }], [0.18, low], [0.82, low],
      [1, { pos: [0, -0.18, 0], hips: [-0.3, 0, 0], legL: [0.9, 0, 0], shinL: [-1.1, 0, 0], legR: [0.1, 0, 0], shinR: [-1, 0, 0], armL: [0.4, 0, -0.3], foreL: [1.2, 0, 0], armR: [-0.4, 0, 0.3], foreR: [1.2, 0, 0] }]])(t);
    k.chest = [k.chest?.[0] ?? 0, (k.chest?.[1] ?? 0) + 0.04 * sin(t * 40), 0]; return k;
  });
  const stumble = bake('Stumble', 0.55, 14, keyed([
    [0, { hips: [-0.2, 0, 0], legL: [0.6, 0, 0], shinL: [-0.8, 0, 0], shinR: [-0.6, 0, 0], foreL: [1.2, 0, 0], foreR: [1.2, 0, 0] }],
    [0.3, { pos: [0, -0.14, 0], hips: [-0.55, 0.2, 0.16], spine: [-0.25, 0, 0.1], legL: [1.15, 0, 0], shinL: [-0.9, 0, 0], legR: [-0.3, 0, 0], shinR: [-1.1, 0, 0], armL: [0.9, 0, -1.4], foreL: [0.4, 0, 0], armR: [-0.4, 0, 1.6], foreR: [0.6, 0, 0], head: [0.4, 0, 0], ...tail(0.5, 0.4, 0.3) }],
    [0.7, { pos: [0, -0.08, 0], hips: [-0.4, -0.12, -0.1], legL: [-0.3, 0, 0], shinL: [-0.9, 0, 0], legR: [1.1, 0, 0], shinR: [-0.8, 0, 0], armL: [-0.3, 0, -1.2], foreL: [0.7, 0, 0], armR: [0.8, 0, 1.0], foreR: [0.7, 0, 0], head: [0.3, 0, 0], ...tail(-0.7, -0.4, -0.2) }],
    [1, { hips: [-0.2, 0, 0], legL: [0.6, 0, 0], shinL: [-0.8, 0, 0], shinR: [-0.6, 0, 0], foreL: [1.4, 0, 0], foreR: [1.4, 0, 0] }],
  ]));
  const crash = bake('Crash', 0.95, 22, keyed([
    [0, { hips: [-0.3, 0, 0], legL: [0.8, 0, 0], shinL: [-0.8, 0, 0], foreL: [1.4, 0, 0], foreR: [1.4, 0, 0] }],
    [0.16, { pos: [0, 0.08, 0.15], hips: [0.35, 0.2, 0.1], chest: [-0.3, 0, 0], legL: [1.1, 0, -0.2], shinL: [-0.6, 0, 0], legR: [0.7, 0, 0.2], shinR: [-0.7, 0, 0], armL: [1.9, 0, -0.7], foreL: [0.4, 0, 0], armR: [1.7, 0, 0.8], foreR: [0.4, 0, 0], head: [-0.4, 0, 0], ...tail(0.8, 0.5, 0.4) }],
    [0.55, { pos: [0, -0.78, 0.75], hips: [1.35, 0.15, 0.1], chest: [-0.15, 0, 0], legL: [0.85, 0, -0.15], shinL: [-1.0, 0, 0], legR: [0.45, 0, 0.2], shinR: [-0.5, 0, 0], armL: [0.9, 0, -1.5], foreL: [0.4, 0, 0], armR: [0.6, 0, 1.6], foreR: [0.5, 0, 0], head: [-0.5, 0, 0], ...tail(-0.6, -0.2, 0) }],
    [0.75, { pos: [0, -0.77, 0.85], hips: [1.5, 0.12, 0.05], legL: [0.35, 0, -0.18], shinL: [-0.75, 0, 0], legR: [0.05, 0, 0.2], shinR: [-0.1, 0, 0], armL: [0.1, 0, -1.3], foreL: [0.3, 0, 0], armR: [0.1, 0, 1.4], foreR: [0.5, 0, 0], head: [-0.15, 0.3, 0], ...tail(-1.2, -0.2, 0) }],
    [1, { pos: [0, -0.79, 0.85], hips: [1.52, 0.12, 0.05], legL: [0.35, 0, -0.18], shinL: [-0.75, 0, 0], legR: [0.02, 0, 0.2], shinR: [-0.05, 0, 0], armL: [0.05, 0, -1.3], foreL: [0.2, 0, 0], armR: [0.05, 0, 1.4], foreR: [0.4, 0, 0], head: [-0.1, 0.35, 0], ...tail(-1.2, -0.2, 0) }],
  ]));
  const fall = bake('Fall', 0.6, 18, (t) => {
    const p = t * TAU;
    return { hips: [-0.35, 0.1 * sin(p), 0.1 * cos(p)], spine: [0.2, 0, 0], legL: [0.5 + 0.6 * sin(p), 0, -0.2], shinL: [-0.9, 0, 0], legR: [0.5 - 0.6 * sin(p), 0, 0.2], shinR: [-0.9, 0, 0], armL: [2.4 + 0.5 * sin(p), 0, -0.6], foreL: [0.4, 0, 0], armR: [2.4 - 0.5 * sin(p), 0, 0.6], foreR: [0.4, 0, 0], head: [0.3, 0, 0], ...tail(-1.9, -0.5, -0.2 + 0.2 * sin(p)) };
  });
  return [idle, run, jump, slide, stumble, crash, fall];
}

export function buildRunner() {
  const bones = NAMES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  NAMES.forEach((n, i) => {
    const [parent, x, y, z] = RIG[n], o = parent ? RIG[parent] : [0, 0, 0, 0];
    bones[i].position.set(x - o[1], y - o[2], z - o[3]);
    if (parent) bones[id(parent)].add(bones[i]);
  });
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }); material.name = 'runner';
  const mesh = new THREE.SkinnedMesh(body(), material); mesh.name = 'Ira';
  const scene = new THREE.Group(); scene.name = 'Runner';
  scene.add(bones[0], mesh);
  scene.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  return { scene, clips: clips() };
}
