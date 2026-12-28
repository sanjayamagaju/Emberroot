/**
 * Runner animation clips. The run cycle follows joint-angle curves of a human sprint
 * (degrees, phase 0 = that foot strikes). After posing, each frame is grounded with
 * forward kinematics so feet meet the floor instead of sinking or floating.
 */
import * as THREE from 'three';
import { NAMES, boneId, makeBones, makeRig } from './rig.mjs';

const { sin, cos, max, min, PI } = Math, TAU = PI * 2, D = PI / 180;
const RIG = makeRig();

/** Smooth periodic curve through [phase, value] keys. */
function cycle(keys) {
  const n = keys.length;
  const at = (i) => { const k = ((i % n) + n) % n; return [keys[k][0] + Math.floor(i / n), keys[k][1]]; };
  return (t) => {
    t -= Math.floor(t);
    let i = n - 1; while (i >= 0 && keys[i][0] > t) i--;
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const h = p2[0] - p1[0], u = (t - p1[0]) / h;
    const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * h, m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * h;
    return (2 * u ** 3 - 3 * u * u + 1) * p1[1] + (u ** 3 - 2 * u * u + u) * m1 + (-2 * u ** 3 + 3 * u * u) * p2[1] + (u ** 3 - u * u) * m2;
  };
}
const HIP = cycle([[0, 38], [0.12, 22], [0.26, -4], [0.36, -21], [0.46, -17], [0.6, 22], [0.72, 56], [0.8, 66], [0.9, 54]]);
const KNEE = cycle([[0, 20], [0.11, 40], [0.24, 27], [0.35, 17], [0.45, 52], [0.58, 112], [0.68, 118], [0.8, 82], [0.92, 26]]);
const ANKLE = cycle([[0, 6], [0.12, 22], [0.24, 12], [0.36, -30], [0.48, -26], [0.66, 0], [0.85, 8]]);
const TOE = cycle([[0, 6], [0.12, 0], [0.24, 14], [0.33, 34], [0.42, 6], [0.6, 0], [0.88, 8]]);

const solver = makeBones(RIG);
/** Points that may touch the floor, in model space, per bone. */
const FEET = ['L', 'R'].flatMap((S) => { const x = RIG[`foot${S}`][1]; return [[`foot${S}`, x, 0, 0.065], [`foot${S}`, x, 0, -0.09], [`toe${S}`, x, 0.004, -0.165]]; });
const BODY = [...FEET, ['hips', 0, 0.85, 0.135], ['hips', 0.08, 0.84, 0.11], ['hips', -0.08, 0.84, 0.11], ['chest', 0, 1.3, 0.15], ['head', 0, 1.62, 0.12],
  ...['L', 'R'].flatMap((S) => [[`shin${S}`, RIG[`shin${S}`][1], 0.36, 0.07], [`leg${S}`, RIG[`leg${S}`][1], 0.7, 0.085], [`hand${S}`, RIG[`hand${S}`][1], 0.8, 0]])];
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3();
export function lowestPoint(pose, points = FEET) {
  NAMES.forEach((n, i) => solver[i].quaternion.setFromEuler(_e.set(...(pose[n] ?? [0, 0, 0]))));
  solver[0].position.set(RIG.hips[1], RIG.hips[2], RIG.hips[3]);
  solver[0].updateMatrixWorld(true);
  let low = Infinity;
  for (const [b, x, y, z] of points) {
    const r = RIG[b]; _v.set(x - r[1], y - r[2], z - r[3]).applyMatrix4(solver[boneId(b)].matrixWorld); low = min(low, _v.y);
  }
  return low;
}

/** @param ground 'feet' | 'body' | null: which contact points set the hip height */
function bake(name, duration, frames, pose, ground = null) {
  const times = [], tracks = {}, root = [];
  for (const n of NAMES) tracks[n] = [];
  for (let i = 0; i <= frames; i++) {
    const t = i / frames, P = pose(t), o = [...(P.pos ?? [0, 0, 0])];
    if (ground) o[1] += -lowestPoint(P, ground === 'body' ? BODY : FEET);
    times.push(t * duration);
    for (const n of NAMES) tracks[n].push(..._q.setFromEuler(_e.set(...(P[n] ?? [0, 0, 0]))).toArray());
    root.push(RIG.hips[1] + o[0], RIG.hips[2] + o[1], RIG.hips[3] + o[2]);
  }
  return new THREE.AnimationClip(name, duration, [
    ...NAMES.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, tracks[n])),
    new THREE.VectorKeyframeTrack('hips.position', times, root),
  ]);
}
/** Interpolate [[time, pose], ...]; angles in radians. Catmull-Rom so motion flows through keys. */
const keyed = (keys) => {
  const names = new Set(keys.flatMap(([, p]) => Object.keys(p)));
  return (t) => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const K = (k) => keys[max(0, min(keys.length - 1, k))];
    const [a, b, c, d] = [K(i - 1), K(i), K(i + 1), K(i + 2)], h = c[0] - b[0], u = max(0, min(1, (t - b[0]) / h)), out = {};
    for (const n of names) out[n] = [0, 1, 2].map((j) => {
      const g = (k) => k[1][n]?.[j] ?? 0;
      const m1 = c[0] > a[0] ? 0.7 * ((g(c) - g(a)) / (c[0] - a[0])) * h : 0, m2 = d[0] > b[0] ? 0.7 * ((g(d) - g(b)) / (d[0] - b[0])) * h : 0;
      return (2 * u ** 3 - 3 * u * u + 1) * g(b) + (u ** 3 - 2 * u * u + u) * m1 + (3 * u * u - 2 * u ** 3) * g(c) + (u ** 3 - u * u) * m2;
    });
    return out;
  };
};
/** Swap left and right, so jumps and slides can lead with either leg. */
const mirror = (pose) => (t) => {
  const P = pose(t), out = {};
  for (const [k, [x, y, z]] of Object.entries(P)) {
    if (k === 'pos') { out.pos = [-x, y, z]; continue; }
    const m = /^(arm|fore|hand|leg|shin|foot|toe)[LR]$/.test(k) ? k.slice(0, -1) + (k.endsWith('L') ? 'R' : 'L') : k;
    out[m] = [x, -y, -z];
  }
  return out;
};
const tails = (a, b, c) => ({ braid1: [a, 0, 0], braid2: [b, 0, 0], braid3: [c, 0, 0], scarf1: [a, 0, 0], scarf2: [b, 0.1, 0], scarf3: [c, 0, 0] });

export function runPose(t) {
  const p = t * TAU, lean = 0.2;
  const leg = (S, c, s) => ({
    [`leg${S}`]: [HIP(c) * D + lean * 0.8, 0, s * -0.035], [`shin${S}`]: [-KNEE(c) * D, 0, 0],
    [`foot${S}`]: [ANKLE(c) * D, s * -0.06, 0], [`toe${S}`]: [TOE(c) * D, 0, 0],
  });
  // each arm swings with the opposite leg; the elbow opens behind the body and closes in front
  const arm = (S, c, s) => {
    const w = cos((c - 0.8) * TAU);
    return { [`arm${S}`]: [-0.02 + 0.82 * w, s * -0.12 * (w + 0.4), s * (0.2 + 0.07 * w)], [`fore${S}`]: [1.52 + 0.36 * w, 0, s * -0.34 * max(0, w)], [`hand${S}`]: [0.1 * sin((c - 0.7) * TAU), 0, s * -0.1] };
  };
  return {
    pos: [0.012 * sin(p + 0.6), 0.062 * max(0, -cos(2 * p - 0.5)) ** 1.1, 0],
    hips: [-lean, -0.15 * cos(p - 0.5), 0.055 * sin(p + 0.5)], spine: [-0.05 + 0.03 * cos(2 * p), 0.13 * cos(p - 0.5), -0.03 * sin(p + 0.5)],
    chest: [-0.04, 0.25 * cos(p - 0.4), -0.035 * sin(p + 0.5)], neck: [0.09, -0.12 * cos(p - 0.4), 0], head: [0.13 - 0.03 * cos(2 * p - 0.6), -0.1 * cos(p - 0.4), 0.02 * sin(p)],
    ...leg('L', t, -1), ...leg('R', t + 0.5, 1), ...arm('L', t + 0.5, -1), ...arm('R', t, 1),
    braid1: [-0.5 + 0.16 * sin(2 * p), 0, 0.16 * sin(p)], braid2: [-0.34 + 0.24 * sin(2 * p - 1), 0, 0.22 * sin(p - 0.8)], braid3: [-0.2 + 0.32 * sin(2 * p - 2), 0, 0.28 * sin(p - 1.5)],
    scarf1: [-0.3 + 0.15 * sin(2 * p), 0.1 * sin(p), 0], scarf2: [-0.12 + 0.28 * sin(2 * p - 1.2), 0.2 * sin(p - 1), 0], scarf3: [-0.05 + 0.4 * sin(2 * p - 2.4), 0.25 * sin(p - 2), 0],
  };
}

// Leap: drive the lead knee, tuck through the top, open for the landing.
const jumpPose = keyed([
  [0, { hips: [-0.3, 0.1, 0], spine: [-0.08, 0, 0], legL: [1.35, 0, 0], shinL: [-1.55, 0, 0], footL: [0.1, 0, 0], legR: [-0.32, 0, 0], shinR: [-0.12, 0, 0], footR: [-0.75, 0, 0], toeR: [0.3, 0, 0], armL: [-0.75, 0, -0.25], foreL: [1.2, 0, 0], armR: [1.35, 0, 0.2], foreR: [1.35, 0, -0.3], head: [0.24, 0, 0], ...tails(0.25, 0.3, 0.2) }],
  [0.2, { pos: [0, 0.03, 0], hips: [-0.2, 0.16, 0], spine: [-0.06, -0.06, 0], chest: [0, -0.1, 0], legL: [1.72, 0, -0.04], shinL: [-1.75, 0, 0], legR: [-0.45, 0, 0.03], shinR: [-0.7, 0, 0], footR: [-0.7, 0, 0], armL: [-0.45, 0, -0.75], foreL: [0.95, 0, 0], armR: [2.0, 0, 0.35], foreR: [0.9, 0, -0.2], head: [0.16, -0.08, 0], ...tails(0.05, 0.15, 0.1) }],
  [0.48, { pos: [0, 0.05, 0], hips: [-0.34, 0.05, 0], spine: [-0.2, 0, 0], chest: [-0.1, 0, 0], legL: [1.75, 0, -0.08], shinL: [-1.5, 0, 0], footL: [0.1, 0, 0], legR: [1.05, 0, 0.08], shinR: [-1.95, 0, 0], footR: [-0.35, 0, 0], armL: [0.75, 0, -1.05], foreL: [0.75, 0, 0], armR: [1.25, 0, 0.95], foreR: [0.65, 0, 0], head: [0.32, 0, 0], ...tails(-0.45, -0.35, -0.3) }],
  [0.78, { hips: [-0.1, -0.05, 0], spine: [-0.06, 0, 0], legL: [1.08, 0, -0.03], shinL: [-0.55, 0, 0], footL: [0.12, 0, 0], legR: [0.3, 0, 0.04], shinR: [-1.2, 0, 0], footR: [-0.2, 0, 0], armL: [0.35, 0, -1.25], foreL: [0.55, 0, 0], armR: [0.25, 0, 1.2], foreR: [0.6, 0, 0], head: [-0.06, 0, 0], ...tails(-1.35, -0.7, -0.4) }],
  [1, { hips: [-0.2, -0.1, 0], spine: [-0.08, 0, 0], legL: [0.72, 0, 0], shinL: [-0.35, 0, 0], footL: [0.1, 0, 0], legR: [0.2, 0, 0], shinR: [-1.45, 0, 0], armL: [-0.1, 0, -0.75], foreL: [1.15, 0, 0], armR: [0.5, 0, 0.65], foreR: [1.2, 0, 0], head: [0.05, 0, 0], ...tails(-0.9, -0.4, -0.2) }],
]);

// Feet-first slide: drop onto one hip, trail a hand, spring back up off the tucked leg.
const low = (k) => ({ hips: [1.0 + 0.05 * k, 0.34, 0.1], spine: [-0.16, -0.08, 0.04], chest: [-0.26, -0.18, 0.05], neck: [-0.22, 0, 0], head: [-0.34, -0.08, -0.08], legL: [0.52, 0, -0.06], shinL: [-0.1 - 0.05 * k, 0, 0], footL: [-0.05, 0, 0], legR: [1.28, 0, 0.42], shinR: [-2.05, 0, 0], footR: [-0.4, 0, 0], armL: [0.95, 0, -0.95], foreL: [0.55 + 0.1 * k, 0, 0], armR: [-0.62, 0, 0.62], foreR: [0.28, 0, 0], handR: [-0.7, 0, 0], ...tails(-0.85, -0.35, -0.2) });
const slidePose = keyed([
  [0, { hips: [-0.15, 0, 0], legL: [0.95, 0, 0], shinL: [-0.7, 0, 0], legR: [0.05, 0, 0], shinR: [-1.1, 0, 0], armL: [0.2, 0, -0.35], foreL: [1.1, 0, 0], armR: [0.3, 0, 0.35], foreR: [1.1, 0, 0], ...tails(-0.3, -0.2, 0) }],
  [0.1, { hips: [0.42, 0.18, 0.05], spine: [-0.12, 0, 0], legL: [1.0, 0, -0.03], shinL: [-0.45, 0, 0], footL: [0.15, 0, 0], legR: [1.05, 0, 0.2], shinR: [-1.8, 0, 0], armL: [0.9, 0, -0.8], foreL: [0.7, 0, 0], armR: [-0.4, 0, 0.7], foreR: [0.5, 0, 0], ...tails(0.4, 0.3, 0.2) }],
  [0.22, low(0)], [0.5, low(1)], [0.74, low(0)],
  [0.88, { hips: [0.2, 0.2, 0.04], spine: [-0.3, 0, 0], chest: [-0.15, 0, 0], legL: [1.0, 0, 0], shinL: [-1.25, 0, 0], footL: [0.1, 0, 0], legR: [1.25, 0, 0.12], shinR: [-2.0, 0, 0], armL: [1.15, 0, -0.5], foreL: [0.9, 0, 0], armR: [-0.35, 0, 0.45], foreR: [0.7, 0, 0], head: [0.1, 0, 0], ...tails(-0.5, -0.3, -0.1) }],
  [1, { hips: [-0.36, 0, 0], spine: [-0.1, 0, 0], legL: [0.55, 0, 0], shinL: [-0.75, 0, 0], legR: [1.35, 0, 0], shinR: [-1.6, 0, 0], armL: [1.0, 0, -0.25], foreL: [1.4, 0, 0], armR: [-0.7, 0, 0.25], foreR: [1.3, 0, 0], head: [0.2, 0, 0], ...tails(-0.4, -0.3, -0.1) }],
]);

const stumblePose = keyed([
  [0, { hips: [-0.2, 0, 0], legL: [0.7, 0, 0], shinL: [-0.5, 0, 0], legR: [-0.1, 0, 0], shinR: [-0.9, 0, 0], foreL: [1.2, 0, 0], foreR: [1.2, 0, 0] }],
  [0.28, { hips: [-0.62, 0.22, 0.18], spine: [-0.28, 0, 0.12], legL: [1.35, 0, 0], shinL: [-1.0, 0, 0], legR: [0.1, 0, 0], shinR: [-1.2, 0, 0], armL: [1.0, 0, -1.4], foreL: [0.4, 0, 0], armR: [-0.4, 0, 1.6], foreR: [0.6, 0, 0], head: [0.5, 0, 0], ...tails(0.5, 0.4, 0.3) }],
  [0.65, { hips: [-0.46, -0.14, -0.12], spine: [-0.12, 0, 0], legL: [0.1, 0, 0], shinL: [-1.1, 0, 0], legR: [1.2, 0, 0], shinR: [-0.8, 0, 0], armL: [-0.3, 0, -1.2], foreL: [0.7, 0, 0], armR: [0.9, 0, 1.0], foreR: [0.7, 0, 0], head: [0.36, 0, 0], ...tails(-0.7, -0.4, -0.2) }],
  [1, { hips: [-0.22, 0, 0], legL: [0.75, 0, 0], shinL: [-0.5, 0, 0], legR: [-0.1, 0, 0], shinR: [-0.9, 0, 0], foreL: [1.4, 0, 0], foreR: [1.4, 0, 0] }],
]);
const lying = (h) => ({ pos: [0, 0, 0.85], hips: [1.5, 0.12, 0.05], legL: [0.38, 0, -0.18], shinL: [-0.8, 0, 0], legR: [0.04, 0, 0.2], shinR: [-0.06, 0, 0], armL: [0.05, 0, -1.3], foreL: [0.25, 0, 0], armR: [0.05, 0, 1.4], foreR: [0.4, 0, 0], head: [-0.08, h, 0], ...tails(-1.2, -0.2, 0) });
const crashPose = keyed([
  [0, { hips: [-0.3, 0, 0], legL: [0.8, 0, 0], shinL: [-0.8, 0, 0], foreL: [1.4, 0, 0], foreR: [1.4, 0, 0] }],
  [0.16, { pos: [0, 0.06, 0.15], hips: [0.35, 0.2, 0.1], chest: [-0.3, 0, 0], legL: [1.1, 0, -0.2], shinL: [-0.6, 0, 0], legR: [0.7, 0, 0.2], shinR: [-0.7, 0, 0], armL: [1.9, 0, -0.7], foreL: [0.4, 0, 0], armR: [1.7, 0, 0.8], foreR: [0.4, 0, 0], head: [-0.4, 0, 0], ...tails(0.8, 0.5, 0.4) }],
  [0.55, { pos: [0, 0, 0.75], hips: [1.35, 0.15, 0.1], chest: [-0.15, 0, 0], legL: [0.85, 0, -0.15], shinL: [-1.0, 0, 0], legR: [0.45, 0, 0.2], shinR: [-0.5, 0, 0], armL: [0.9, 0, -1.5], foreL: [0.4, 0, 0], armR: [0.6, 0, 1.6], foreR: [0.5, 0, 0], head: [-0.5, 0, 0], ...tails(-0.6, -0.2, 0) }],
  [0.78, lying(0.3)], [1, lying(0.35)],
]);
const fallPose = (t) => {
  const p = t * TAU;
  return { hips: [-0.35, 0.1 * sin(p), 0.1 * cos(p)], spine: [0.2, 0, 0], legL: [0.5 + 0.6 * sin(p), 0, -0.2], shinL: [-0.9 + 0.3 * cos(p), 0, 0], legR: [0.5 - 0.6 * sin(p), 0, 0.2], shinR: [-0.9 - 0.3 * cos(p), 0, 0], armL: [2.4 + 0.5 * sin(p), 0, -0.6], foreL: [0.4, 0, 0], armR: [2.4 - 0.5 * sin(p), 0, 0.6], foreR: [0.4, 0, 0], head: [0.3, 0, 0], ...tails(-1.9, -0.5, -0.2 + 0.2 * sin(p)) };
};
// Weight on one leg, hand on hip, slow breathing and a wandering gaze.
const idlePose = (t) => {
  const b = sin(t * TAU), s = sin(t * TAU - 0.8);
  return {
    pos: [0.025 + 0.006 * s, 0, 0], hips: [0, 0.12, -0.05], spine: [-0.03 + 0.014 * b, 0, 0.05], chest: [0.03 + 0.02 * b, 0.05, 0.02], neck: [0.02, 0, 0], head: [0.02 * s, -0.16 + 0.16 * sin(t * TAU + 1), 0.02],
    legL: [0.2, 0.1, -0.05], shinL: [-0.3, 0, 0], footL: [0.1, 0.22, 0.09], legR: [0.02, 0, 0.055], shinR: [-0.05, 0, 0], footR: [0.03, -0.18, -0.01],
    armL: [0.06 + 0.03 * b, 0, -0.13], foreL: [0.3, 0, 0], handL: [0, 0, 0.06], armR: [-0.42 - 0.02 * b, 0, 0.62], foreR: [1.25, 0, -1.05], handR: [0.2, 0, -0.4],
    braid1: [0.02 * s, 0, 0.03 * s], scarf1: [0.25 + 0.05 * s, 0, 0], scarf2: [0.35 + 0.08 * s, 0.05 * b, 0], scarf3: [0.3 + 0.1 * b, 0, 0],
  };
};

export function buildClips() {
  return [
    bake('Idle', 4.2, 32, idlePose, 'feet'), bake('Run', 0.62, 32, runPose, 'feet'),
    bake('Jump', 1, 26, jumpPose), bake('JumpB', 1, 26, mirror(jumpPose)),
    bake('Slide', 1, 32, slidePose, 'body'), bake('SlideB', 1, 32, mirror(slidePose), 'body'),
    bake('Stumble', 0.55, 16, stumblePose, 'feet'), bake('Crash', 0.95, 24, crashPose, 'body'), bake('Fall', 0.6, 18, fallPose),
  ];
}
