/**
 * Builds the reusable pieces of the world once at load:
 *  - floor tiles: 6 m of walkway, for every combination of missing lanes
 *  - scenery templates: 30 m of surroundings (jungle, temple, ruins, river, junctions)
 * Stone and ground are merged per template; vegetation is instanced.
 */
import * as THREE from 'three';
import { HOLE_END, HOLE_START, LANE_WIDTH, PATH_HALF_WIDTH, SEGMENT_LENGTH, TILE_LENGTH, WATER_LEVEL, JUNCTION_CENTER } from '../utils/Constants.js';
import { at, boxUV, chamferBox, displace, loft, matrix, merge, prep, tint, weather } from '../utils/GeometryKit.js';
import { Random, fbm, smoothstep } from '../utils/math.js';

const SMALL_PLANTS = new Set(['fern', 'grass', 'bush', 'vines_short']);

/** Collects geometry for one template. */
class Kit {
  constructor(assets, seed) {
    this.assets = assets; this.rng = new Random(seed); this.seed = seed;
    this.static = {};       // material key -> geometries
    this.instances = {};    // prop -> matrices
    this.flames = [];       // {x,y,z,w,h}
    this.falls = [];        // waterfall quads {x,y,z,w,h,ry}
  }
  add(material, geom) { (this.static[material] ??= []).push(geom); }
  /** Merge a kit prop into the static geometry. */
  prop(name, x, y, z, ry = 0, s = 1, rx = 0, rz = 0) {
    const m = matrix(x, y, z, ry, s, rx, rz);
    for (const p of this.assets.parts(name)) this.add(p.key, p.geometry.clone().applyMatrix4(m));
  }
  /** Scatter a plant as an instance. */
  plant(name, x, y, z, ry = this.rng.range(0, 6.28), s = 1) { (this.instances[name] ??= []).push(matrix(x, y, z, ry, s)); }
  stone(w, h, d, x, y, z, { rx = 0, ry = 0, rz = 0, b = 0.06, j = 0.03, ...o } = {}) {
    this.add('stone', weather(boxUV(at(chamferBox(w, h, d, b, j, this.rng), x, y, z, rx, ry, rz)),
      { base: 0xb8ab92, moss: 0.55, seed: this.rng.range(0, 60), ...o }));
  }
  torch(x, y, z, s = 1) {
    this.prop('torch', x, y, z, this.rng.range(0, 6), s);
    this.flames.push({ x, y: y + 1.55 * s, z, w: 0.95 * s, h: 1.5 * s });
  }
}

// --- floor tiles ------------------------------------------------------------
const laneOf = (x) => (x < -LANE_WIDTH / 2 ? 0 : x > LANE_WIDTH / 2 ? 2 : 1);

function stoneTile(assets, mask, seed) {
  const k = new Kit(assets, 100 + seed * 13 + mask), r = k.rng;
  const cols = 6, rows = 5, cw = (PATH_HALF_WIDTH * 2) / cols, rd = TILE_LENGTH / rows;
  const missing = (x, z) => (mask >> laneOf(x)) & 1 && z > HOLE_START && z < HOLE_END;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = (i + 0.5) * cw - PATH_HALF_WIDTH, z = (j + 0.5) * rd;
    if (missing(x, z)) continue;
    const edge = mask && [[cw, 0], [-cw, 0], [0, rd], [0, -rd]].some(([a, b]) => missing(x + a, z + b));
    const lift = r.range(-0.035, 0.02);
    k.stone(cw - 0.045, 0.34, rd - 0.045, x, -0.17 + lift, -z, {
      ry: edge ? r.range(-0.05, 0.05) : 0, rz: edge ? r.range(-0.05, 0.05) : r.range(-0.012, 0.012), b: 0.045, j: edge ? 0.07 : 0.018,
      base: r.pick([0xc2b393, 0xb5a88c, 0xcabd9f, 0xa99f88]), moss: 0.5, tone: r.range(-0.08, 0.06),
    });
  }
  // substructure: end walls always, middle only under lanes that still exist
  const dark = [-4.5, 0.2];
  for (const z of [HOLE_START / 2, TILE_LENGTH - HOLE_START / 2]) k.stone(7.1, 1.15, HOLE_START - 0.02, 0, -0.9, -z, { dark, b: 0.08 });
  for (let l = 0; l < 3; l++) if (!((mask >> l) & 1)) k.stone(2.36, 1.1, HOLE_END - HOLE_START, (l - 1) * 2.36, -0.9, -3, { dark, b: 0.05 });
  if (!mask) { k.stone(5.6, 4.2, 1.7, 0, -3.4, -3, { dark, b: 0.12 }); k.stone(6.4, 0.5, 2.3, 0, -1.65, -3, { dark }); }
  else for (const z of [0.45, 5.55]) k.stone(5.6, 4.2, 0.8, 0, -3.4, -z, { dark, b: 0.12 });
  // broken kerb
  for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
    const z = (j + 0.5) * 1.5;
    if (missing(s * 3, z) || r.chance(0.16)) continue;
    k.stone(0.34, r.range(0.3, 0.52), 1.4, s * (PATH_HALF_WIDTH + 0.14), 0.06, -z, { j: 0.05, base: 0xa89c83, moss: 0.8, rz: r.range(-0.05, 0.05) });
  }
  return k.static;
}

function woodTile(assets, mask, seed) {
  const k = new Kit(assets, 500 + seed * 17 + mask), r = k.rng;
  const wood = (w, h, d, x, y, z, hex, rx = 0, ry = 0, rz = 0) => {
    const g = boxUV(chamferBox(w, h, d, 0.025, 0.015, r), 0.6);
    k.add('wood', at(tint(prep(g), hex), x, y, z, rx, ry, rz));
  };
  const tones = [0xa87e54, 0x96704a, 0xb88d60, 0x8a6642];
  const n = 13, d = TILE_LENGTH / n;
  for (let j = 0; j < n; j++) {
    const z = (j + 0.5) * d, hole = z > HOLE_START && z < HOLE_END;
    if (!mask || !hole) {
      wood(PATH_HALF_WIDTH * 2 + r.range(-0.1, 0.25), 0.12, d - 0.06, r.range(-0.06, 0.06), -0.07 + r.range(-0.02, 0.01), -z, r.pick(tones), 0, r.range(-0.012, 0.012), r.range(-0.006, 0.006));
      continue;
    }
    for (let l = 0; l < 3; l++) if (!((mask >> l) & 1)) wood(2.3, 0.12, d - 0.06, (l - 1) * LANE_WIDTH, -0.07, -z, r.pick(tones), 0, r.range(-0.02, 0.02));
  }
  for (const z of [0.75, 5.25]) if (mask) for (let l = 0; l < 3; l++) if ((mask >> l) & 1) // splintered ends
    for (let i = 0; i < 3; i++) wood(0.5, 0.09, r.range(0.3, 0.9), (l - 1) * LANE_WIDTH - 0.65 + i * 0.6, -0.1, -(z < 3 ? 1.1 : 4.9), r.pick(tones), (z < 3 ? 1 : -1) * r.range(0.2, 0.7));
  for (const x of [-3.1, -1, 1, 3.1]) {
    const l = laneOf(x);
    if ((mask >> l) & 1) for (const z of [0.5, 5.5]) wood(0.24, 0.3, 1.0, x, -0.3, -z, 0x6e4f34);
    else wood(0.24, 0.3, TILE_LENGTH, x, -0.3, -3, 0x6e4f34);
  }
  // trestle legs and rope rail
  for (const s of [-1, 1]) {
    wood(0.32, 5.4, 0.32, s * 3.2, -3, -0.35, 0x5e432c, 0, 0, s * 0.07);
    wood(0.2, 1.55, 0.2, s * 3.78, 0.5, -0.35, 0x7b5a3b, 0, 0, s * -0.03);
    const rings = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; rings.push({ p: [s * 3.8, 1.18 - Math.sin(t * Math.PI) * 0.34, -0.35 - t * TILE_LENGTH], rx: 0.045, color: i % 2 ? 0xb59a6a : 0xa08656 }); }
    k.add('wood', loft(rings, 5, { capStart: false, capEnd: false, uvScale: 4 }));
    for (const g of k.static.wood.slice(-1)) prep(g);
  }
  wood(7.2, 0.24, 0.24, 0, -1.3, -0.35, 0x5e432c); wood(8.2, 0.16, 0.16, 0, -2.6, -0.35, 0x5e432c, 0, 0, 0.42);
  return k.static;
}

// --- scenery ----------------------------------------------------------------
/** Mossy island beside the path. Returns its height function for planting. */
function bank(k, side, { z0 = 0, z1 = SEGMENT_LENGTH, inner = 5.2, rise = 1, hill = 1 } = {}) {
  const NX = 13, NZ = 13, seed = k.rng.range(0, 90), width = 27;
  const height = (x, z) => {
    const ends = smoothstep(z0, z0 + 5, z) * smoothstep(z1, z1 - 5, z);
    const n = fbm(x * 0.13 + seed, z * 0.13, seed, 3);
    return -6.4 + (smoothstep(inner - 0.6, inner + 3.6, x) * (4.4 + n * 3.2) * rise + smoothstep(15, 28, x) * (2 + n * 6) * hill) * (0.25 + 0.75 * ends);
  };
  const g = new THREE.PlaneGeometry(1, 1, NX, NZ);
  const p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, x = inner - 1 + u ** 1.4 * width, z = z0 + v * (z1 - z0);
    p.setXYZ(i, side * x, height(x, z), -z); uv.setXY(i, x * 0.22, z * 0.22);
  }
  g.computeVertexNormals();
  if (side < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]]; g.computeVertexNormals(); }
  const mud = new THREE.Color(0x4a3d28), moss = new THREE.Color(0x7d9440), deep = new THREE.Color(0x55702e), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), n = fbm(p.getX(i) * 0.3 + 50, p.getZ(i) * 0.3 + 50, 1, 2);
    c.lerpColors(mud, n > 0.5 ? moss : deep, smoothstep(WATER_LEVEL, WATER_LEVEL + 1.6, y)).multiplyScalar(0.7 + n * 0.6);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  k.add('ground', g);
  return height;
}

function forest(k, side, height, { trees = 6, palms = 2, ferns = 7, bushes = 6, grass = 9, z0 = 2, z1 = SEGMENT_LENGTH - 2, inner = 8.4 } = {}) {
  const r = k.rng, spot = (a, b) => { const x = r.range(a, b), z = r.range(z0, z1); return [side * x, height(x, z), -z]; };
  for (let i = 0; i < trees; i++) { // stratified so no segment looks bald
    const z = z0 + ((i + r.range(0.2, 0.8)) / trees) * (z1 - z0), x = inner + (i % 3) * 5.5 + r.range(0, 3.5);
    k.plant(r.chance(0.55) ? 'tree_a' : 'tree_b', side * x, height(x, z), -z, undefined, r.range(0.8, 1.25));
  }
  for (let i = 0; i < palms; i++) k.plant('palm', ...spot(7.4, 15), undefined, r.range(0.8, 1.2));
  for (let i = 0; i < ferns; i++) k.plant('fern', ...spot(6.6, 13), undefined, r.range(0.8, 1.7));
  for (let i = 0; i < bushes; i++) k.plant('bush', ...spot(6.8, 20), undefined, r.range(0.9, 2.1));
  for (let i = 0; i < grass; i++) k.plant('grass', ...spot(6.2, 14), undefined, r.range(0.8, 1.5));
}

/** Ruined masonry wall along the path edge. `profile(z)` gives its height. */
function wall(k, side, x, z0, z1, profile) {
  const r = k.rng, bw = 1.5, bh = 0.78;
  for (let row = 0; row < 7; row++) for (let z = z0 + (row % 2) * bw * 0.5; z < z1 - 0.4; z += bw) {
    if ((row + 0.6) * bh > profile(z)) continue;
    k.stone(0.9, bh - 0.03, bw - 0.03, side * (x + r.range(-0.05, 0.05)), row * bh + bh / 2 - 0.1, -(z + bw / 2), { base: r.pick([0xb0a286, 0xa79a80, 0xbdae90]), moss: 0.62, j: 0.035, dark: [-1.4, 1.6] });
  }
}

const BUILDERS = {
  jungle(k) {
    const r = k.rng;
    for (const s of [-1, 1]) {
      const h = bank(k, s); forest(k, s, h);
      for (let i = 0; i < 3; i++) { const x = r.range(7, 13), z = r.range(4, 26); k.prop('rock_small', s * x, h(x, z), -z, r.range(0, 6), r.range(1, 2.6)); }
      const z = r.range(6, 22);
      if (r.chance(0.7)) k.prop(r.chance(0.5) ? 'column_broken' : 'column', s * 6.6, h(6.6, z) - 0.2, -z, 0, 1.15, r.range(-0.12, 0.12), r.range(-0.14, 0.14));
      wall(k, s, 4.75, r.range(4, 9), r.range(13, 20), (q) => 0.7 + 1.5 * fbm(q * 0.5, s * 3, k.seed, 2));
      k.plant('fern', s * 4.6, 0, -r.range(3, 27), undefined, 0.75); k.plant('grass', s * 4.3, 0, -r.range(3, 27), undefined, 0.8);
      if (r.chance(0.6)) k.torch(s * 4.55, 0, -r.range(23, 27));
    }
  },
  temple(k) {
    const r = k.rng, arches = r.chance(0.5) ? [7.5, 22.5] : [15];
    for (const s of [-1, 1]) {
      k.stone(2.6, 5.2, SEGMENT_LENGTH - 0.1, s * 5.35, -2.72, -15, { dark: [-4.5, 0], b: 0.05, base: 0xa0947c });
      wall(k, s, 5.1, 0, 30, (z) => 2 + 3.4 * fbm(z * 0.22, s * 5, k.seed, 3) + (arches.some((a) => Math.abs(a - z) < 2) ? 2.5 : 0));
      const h = bank(k, s, { inner: 7.4 }); forest(k, s, h, { trees: 5, palms: 1, ferns: 2, bushes: 3, grass: 2, inner: 10 });
      for (const z of [3.5, 11, 19, 26.5]) if (!arches.some((a) => Math.abs(a - z) < 2.4)) {
        if (r.chance(0.55)) k.torch(s * 4.35, 0, -z); else k.prop('column_broken', s * 4.45, 0, -z, 0, 0.72);
      }
      for (let i = 0; i < 3; i++) k.plant('vines', s * 4.6, r.range(3.2, 4.6), -r.range(3, 27), Math.PI / 2, [0.8, 1, 1]);
      k.prop('debris', s * 4.5, 0, -r.range(5, 25), r.range(0, 6), 0.8);
    }
    for (const z of arches) {
      for (const s of [-1, 1]) for (let i = 0; i < 7; i++) k.stone(1.15, 0.98, 1.5, s * 4.55, i * 0.96 + 0.45, -z, { base: 0xc0b08c, dark: [-1.4, 2.4], ry: r.range(-0.03, 0.03) });
      for (let i = -2; i <= 2; i++) k.stone(2.05, 1.0, 1.7, i * 2.02, 7.1 + r.range(-0.05, 0.05), -z, { base: 0xc0b08c, rz: r.range(-0.02, 0.02) });
      k.stone(2.4, 1.1, 1.9, 0, 8.0, -z, { base: 0xcbb98f });
      k.plant('vines', -1.9, 6.6, -z + 0.9, 0, [0.9, 0.55, 1]); k.plant('vines', 2.1, 6.6, -z + 0.9, 0, [0.8, 0.45, 1]);
    }
  },
  ruins(k) {
    const r = k.rng, big = r.chance(0.5) ? 1 : -1;
    for (const s of [-1, 1]) {
      const h = bank(k, s, { rise: s === big ? 1.15 : 0.9, hill: s === big ? 0.2 : 1 });
      if (s === big) { // stepped shrine with a guardian face
        for (let i = 0; i < 5; i++) k.stone(13 - i * 2.4, 1.9, 17 - i * 2.8, s * 17.5, -1.6 + i * 1.85, -15, { b: 0.12, dark: [-4, 1.5], moss: 0.7 });
        for (let i = 0; i < 9; i++) k.stone(0.75, 0.5, 3.6, s * (10.8 + i * 0.62), -1.5 + i * 0.92, -15, { base: 0xc7b892 });
        k.prop('idol', s * 17, 7.4, -15, -s * Math.PI / 2, 0.95);
        k.torch(s * 11.8, 0.2, -11.4, 1.4); k.torch(s * 11.8, 0.2, -18.6, 1.4);
        forest(k, s, h, { trees: 2, palms: 1, ferns: 6, bushes: 5, grass: 8, z1: 6 });
        k.plant('tree_a', s * 26, 0, -27, 1, 1.1); k.plant('tree_b', s * 23, 0, -4, 2, 1.2);
      } else {
        forest(k, s, h, { trees: 5, palms: 2 });
      }
      for (let i = 0; i < 4; i++) {
        const z = 4 + i * 7.3;
        k.prop(r.chance(0.5) ? 'column' : 'column_broken', s * 5.7, -0.5, -z, 0, 1.1, 0, r.chance(0.25) ? s * 0.13 : 0);
        k.stone(2, 4.6, 2, s * 5.7, -2.75, -z, { dark: [-4.5, 0] });
      }
      if (r.chance(0.5)) k.stone(1.1, 0.7, 8.6, s * 5.7, 5.35, -(4 + 7.3 * 1.5), { base: 0xc0b08c });
    }
  },
  river(k) {
    const r = k.rng;
    for (const s of [-1, 1]) {
      // cliffs built from stacked strata, set back from the bridge
      for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) {
        const z = i * 3.6 + 0.6, notch = Math.abs(z - 14) < 4.4;
        k.stone(6.5, 4.4, 4.4, s * (21 + j * 0.9 + (notch ? 2.6 : 0) + r.range(-0.7, 0.7)), -4 + j * 4.1, -z, { b: 0.4, j: 0.38, moss: 0.72, base: 0x9d937e, dark: [-6, 3], ry: r.range(-0.2, 0.2) });
      }
      k.falls.push({ x: s * 19.7, y: 11, z: -14, w: 6.4, h: 16.2, ry: -s * Math.PI / 2 });
      for (let i = 0; i < 5; i++) k.prop('rock_small', s * r.range(8, 17), -5.2, -r.range(2, 28), r.range(0, 6), r.range(1.4, 3.4));
      for (let i = 0; i < 4; i++) { k.plant(r.chance(0.5) ? 'tree_b' : 'palm', s * r.range(22, 27), 10, -(2 + i * 8 + r.range(0, 3)), undefined, r.range(0.8, 1.1)); k.plant('bush', s * r.range(18.2, 21), 10.6, -r.range(1, 29), undefined, 2); }
      for (let i = 0; i < 4; i++) k.plant('vines', s * 18.1, 10.6, -(1.5 + i * 8.2), Math.PI / 2, [1.2, 2, 1]);
    }
  },
  /** Calm opening stretch used right after a junction: nothing tall near the corner. */
  gate(k) {
    for (const s of [-1, 1]) {
      const h = bank(k, s, { z0: -1 }); forest(k, s, h, { trees: 4, z0: 12, palms: 1 });
      k.torch(s * 4.55, 0, -7); k.torch(s * 4.55, 0, -21);
      wall(k, s, 4.8, 10, 26, (z) => 0.6 + 2 * fbm(z * 0.4, s * 4, k.seed, 2));
      k.plant('fern', s * 4.7, 0, -9, undefined, 0.8);
    }
  },
};

/** exits: bit 1 = left, bit 2 = right. */
function junction(k, exits) {
  const c = JUNCTION_CENTER, far = c + PATH_HALF_WIDTH, r = k.rng;
  // platform
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    k.stone(1.155, 0.34, 1.155, (i + 0.5) * 1.2 - 3.6, -0.17 + r.range(-0.02, 0.015), -(c - 3.6 + (j + 0.5) * 1.2), { b: 0.045, base: (i + j) % 2 ? 0xcabb98 : 0xb3a688, moss: 0.3 });
  }
  k.stone(7.3, 5, 7.3, 0, -2.86, -c, { dark: [-4.5, 0], b: 0.15 });
  k.add('gold', at(tint(prep(new THREE.TorusGeometry(1.6, 0.07, 4, 32)), 0xc99a45), 0, 0.0, -c, Math.PI / 2));
  k.add('gold', at(tint(prep(new THREE.TorusGeometry(0.75, 0.05, 4, 24)), 0xc99a45), 0, 0.0, -c, Math.PI / 2));
  // end wall with the guardian mask
  for (let row = 0; row < 7; row++) for (let i = -3; i <= 3; i++) {
    if (Math.abs(i) === 3 && row > 4) continue;
    k.stone(1.55, 0.97, 1.2, i * 1.56 + (row % 2) * 0.3, row * 0.98 + 0.42, -(far + 0.75), { base: r.pick([0x8f8570, 0x857b68]), moss: 0.75, dark: [-1, 3] });
  }
  k.prop('idol', 0, 0.55, -(far - 0.35), 0, 1.06);
  k.torch(-3.05, 0, -(far - 0.55), 1.15); k.torch(3.05, 0, -(far - 0.55), 1.15);
  for (const s of [-1, 1]) {
    const open = exits & (s < 0 ? 1 : 2);
    if (open) {
      for (let i = 0; i < 3; i++) for (const q of [-1, 1]) { // glowing chevrons pointing down the exit
        k.add('glow', at(tint(prep(new THREE.BoxGeometry(0.72, 0.15, 0.08)), 0xffa53a), s * (2.35 + i * 0.52), 4.55 + q * 0.23, -(far + 0.08), 0, 0, -s * q * 0.75));
        k.add('glow', at(tint(prep(new THREE.BoxGeometry(0.8, 0.02, 0.15)), 0xffa53a), s * (0.6 + i * 0.8), 0.015, -(c + q * 0.26), 0, -s * q * 0.75, 0));
      }
    } else {
      wall(k, s, 4.4, c - 4, far + 0.6, () => 4.6);
      k.stone(1.6, 5, 9, s * 4.4, -2.7, -c, { dark: [-4.5, 0] });
      k.plant('vines', s * 3.9, 4.6, -c, Math.PI / 2, [1.2, 0.9, 1]);
    }
    const h = bank(k, s, { z0: -2, z1: 15 }); forest(k, s, h, { trees: 3, palms: 1, ferns: 4, bushes: 3, grass: 5, z1: 12 });
    k.torch(s * 4.55, 0, -9);
  }
  // jungle behind the wall
  for (let i = 0; i < 7; i++) k.plant(i % 2 ? 'tree_a' : 'tree_b', (i - 3) * 5.2, -2, -(far + 5.5 + (i % 3) * 3.5), undefined, r.range(0.95, 1.3));
  for (let i = 0; i < 6; i++) k.plant('bush', (i - 2.5) * 3.4, 0.4, -(far + 2.6), undefined, 2.4);
  k.add('ground', at(weather(boxUV(displace(new THREE.IcosahedronGeometry(1, 4), 0.16, 1.6, 5)), { base: 0x6f8238, moss: 0.8, mossColor: 0x86a045 }), 0, -5.4, -(far + 9.5), 0, 0, 0, [21, 6, 9]));
}

export const BIOMES = { jungle: 3, temple: 3, ruins: 2, river: 2 }; // biome -> number of variants
export const floorKey = (style, mask, variant = 0) => `${style}:${mask}:${mask ? 0 : variant}`;

export class SceneryBuilder {
  constructor(assets) {
    this.assets = assets;
    this.templates = new Map();
    this.floors = new Map();
    this.fallGeometry = new THREE.PlaneGeometry(1, 1, 8, 8).translate(0, -0.5, 0);
  }

  /** Generator so loading can yield to the browser between pieces. */
  * build() {
    const jobs = [];
    for (let mask = 0; mask < 8; mask++) for (let v = 0; v < (mask ? 1 : 3); v++) {
      jobs.push(() => this.floors.set(floorKey('stone', mask, v), this.#mergeStatic(stoneTile(this.assets, mask, v))));
      jobs.push(() => this.floors.set(floorKey('wood', mask, v), this.#mergeStatic(woodTile(this.assets, mask, v))));
    }
    for (const [name, n] of Object.entries(BIOMES)) for (let v = 0; v < n; v++) jobs.push(() => this.#template(`${name}:${v}`, BUILDERS[name], v));
    jobs.push(() => this.#template('gate:0', BUILDERS.gate, 0));
    for (const exits of [1, 2, 3]) jobs.push(() => this.#template(`junction:${exits}`, (k) => junction(k, exits), exits));
    for (let i = 0; i < jobs.length; i++) { jobs[i](); yield (i + 1) / jobs.length; }
  }

  #mergeStatic(lists) {
    return Object.entries(lists).map(([key, geoms]) => {
      const geometry = merge(geoms); geometry.computeBoundingSphere();
      return { geometry, material: this.assets.materials[key], key };
    });
  }

  #template(id, builder, seed) {
    const k = new Kit(this.assets, 1000 + seed * 97 + id.length * 31);
    builder(k);
    const instances = [];
    for (const [name, matrices] of Object.entries(k.instances)) {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(matrices.length * 16), 16);
      matrices.forEach((m, i) => m.toArray(attr.array, i * 16));
      for (const p of this.assets.parts(name)) {
        const probe = new THREE.InstancedMesh(p.geometry, p.material, matrices.length);
        probe.instanceMatrix = attr; probe.computeBoundingSphere();
        instances.push({ ...p, attr, count: matrices.length, sphere: probe.boundingSphere, small: SMALL_PLANTS.has(name) });
      }
    }
    this.templates.set(id, { statics: this.#mergeStatic(k.static), instances, flames: k.flames, falls: k.falls });
  }

  /** A pooled floor tile: shares geometry with every other tile of its kind. */
  createFloor(key) {
    const g = new THREE.Group();
    for (const p of this.floors.get(key)) {
      const m = new THREE.Mesh(p.geometry, p.material); m.receiveShadow = true; g.add(m);
    }
    return g;
  }

  /** A pooled copy of a scenery template: shares geometry and instance matrices. */
  createScenery(id) {
    const t = this.templates.get(id), group = new THREE.Group();
    const casters = [], details = [];
    for (const p of t.statics) {
      const m = new THREE.Mesh(p.geometry, p.material); m.receiveShadow = true; group.add(m);
      if (p.key !== 'ground' && p.key !== 'glow') casters.push(m);
    }
    for (const p of t.instances) {
      const m = new THREE.InstancedMesh(p.geometry, p.material, 1);
      m.instanceMatrix = p.attr; m.count = p.count; m.boundingSphere = p.sphere; m.receiveShadow = !p.small;
      group.add(m); (p.small ? details : casters).push(m);
    }
    for (const f of t.falls) {
      const m = new THREE.Mesh(this.fallGeometry, this.assets.materials.waterfall);
      m.position.set(f.x, f.y, f.z); m.rotation.y = f.ry; m.scale.set(f.w, f.h, 1); group.add(m);
    }
    return { id, group, casters, details, flames: t.flames, falls: t.falls };
  }

  dispose() {
    for (const parts of this.floors.values()) parts.forEach((p) => p.geometry.dispose());
    for (const t of this.templates.values()) t.statics.forEach((p) => p.geometry.dispose());
    this.fallGeometry.dispose();
  }
}
