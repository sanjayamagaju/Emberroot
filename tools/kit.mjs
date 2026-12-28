/** Temple kit: every prop is a Group whose meshes are named `<prop>__<material>`. */
import * as THREE from 'three';
import { Random } from '../src/utils/math.js';
import {
  at, boxUV, card, chamferBox, displace, facet, loft, merge, prep, puffNormals, tint, weather,
} from '../src/utils/GeometryKit.js';

const rng = new Random(7);
const STONE = { base: 0xb8ab92, moss: 0.55 };
const BARK = [0x6b5138, 0x7d6245, 0x58432f];
const WOOD = [0x9a7148, 0x86603c, 0xab8054];
const mats = new Map();
const mat = (name) => {
  if (!mats.has(name)) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    m.name = name; mats.set(name, m);
  }
  return mats.get(name);
};
function prop(root, name, parts) {
  const g = new THREE.Group(); g.name = name;
  for (const [material, geoms] of Object.entries(parts)) {
    const mesh = new THREE.Mesh(merge(geoms), mat(material));
    mesh.name = `${name}__${material}`;
    g.add(mesh);
  }
  root.add(g);
}
const stone = (g, o = {}) => weather(boxUV(g, o.uv ?? 0.4), { ...STONE, seed: rng.range(0, 50), ...o });
const block = (w, h, d, o = {}) => chamferBox(w, h, d, o.b ?? 0.06, o.j ?? 0.03, rng);
const rock = (r, amp, freq, detail = 2) => facet(displace(new THREE.IcosahedronGeometry(r, detail), amp, freq, rng.range(0, 99)));

/** Ball of leaf cards. */
function puff(cx, cy, cz, r, count, size, hexes, cell = 'broad') {
  const out = [];
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 1.7, a = i * 2.399 + rng.range(-0.3, 0.3), q = Math.sqrt(Math.max(0, 1 - y * y));
    const s = size * rng.range(0.8, 1.2);
    const g = card(s, s, cell, { hex: hexes[Math.min(hexes.length - 1, Math.floor((1 - (y + 0.7) / 1.7) * hexes.length))] ?? hexes[0] });
    g.translate(0, -s / 2, 0);
    g.rotateZ(rng.range(0, 6.28));
    g.rotateX(-Math.asin(Math.max(-1, Math.min(1, y))) * 0.8 + rng.range(-0.3, 0.3));
    g.rotateY(Math.atan2(Math.cos(a), Math.sin(a)));
    g.translate(cx + Math.cos(a) * q * r, cy + y * r * 0.62, cz + Math.sin(a) * q * r);
    out.push(puffNormals(g, cx, cy - r * 0.4, cz));
  }
  return out;
}
const LEAVES = [0xc6dc6a, 0x93b84a, 0x5f8a38, 0x3f6330];

function tree(h, r, spread, puffs) {
  const lean = rng.range(-0.8, 0.8), rings = [];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    rings.push({
      p: [lean * t * t, h * t - 0.6, Math.sin(t * 4) * 0.25],
      rx: r * (1 - 0.6 * t) * (1 + 1.5 * Math.pow(1 - t, 7)),
      wobble: 0.3 * Math.pow(1 - t, 3) + 0.04, lobes: 5, color: BARK[i % 3],
    });
  }
  const bark = [loft(rings, 10, { uvScale: 1.2 })], leaves = [];
  for (let i = 0; i < puffs; i++) {
    const a = (i / puffs) * 6.28 + rng.range(-0.3, 0.3), d = i === 0 ? 0 : spread * rng.range(0.65, 1);
    const y = h * (i === 0 ? 1.04 : rng.range(0.74, 0.95));
    const x = lean + Math.cos(a) * d, z = Math.sin(a) * d;
    if (i) bark.push(loft([
      { p: [lean * 0.5, h * 0.62, 0], rx: r * 0.32, color: BARK[0] },
      { p: [lean * 0.7 + x * 0.45, h * 0.62 + (y - h * 0.62) * 0.65, z * 0.45], rx: r * 0.22, color: BARK[1] },
      { p: [x, y - 0.3, z], rx: r * 0.09, color: BARK[2] },
    ], 5));
    leaves.push(...puff(x, y, z, spread * 0.62, 15, spread * 0.95, LEAVES));
  }
  return { bark, foliage: leaves };
}

function palm(h) {
  const rings = [];
  for (let i = 0; i <= 9; i++) {
    const t = i / 9;
    rings.push({ p: [1.5 * t * t, h * t - 0.5, 0], rx: 0.24 * (1 - 0.45 * t) + (i % 2) * 0.03 + 0.16 * Math.pow(1 - t, 6), color: BARK[i % 3] });
  }
  const foliage = [];
  for (let i = 0; i < 13; i++) {
    const g = card(2.3, 4.3, 'frond', { bend: -rng.range(0.35, 0.7), segs: 4, hex: LEAVES[i % 3] });
    g.rotateX(rng.range(0.75, 1.35)); g.rotateY(i * 2.399);
    g.translate(1.5, h - 0.45, 0);
    foliage.push(puffNormals(g, 1.5, h - 2.5, 0, 0.5));
  }
  return { bark: [loft(rings, 7, { uvScale: 1.5 })], foliage };
}

function fern(count, size, cell = 'frond', hexes = LEAVES) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const g = card(size * (cell === 'frond' ? 0.72 : 0.9), size * rng.range(0.8, 1.15), cell,
      { bend: cell === 'frond' ? -rng.range(0.3, 0.6) : -0.12, segs: 3, hex: hexes[i % hexes.length] });
    g.rotateX(cell === 'frond' ? rng.range(0.3, 0.85) : rng.range(0, 0.25));
    g.rotateY((i / count) * 6.28 + rng.range(-0.25, 0.25));
    out.push(puffNormals(g, 0, -size * 0.6, 0, 0.7));
  }
  return out;
}

/** Curtain of hanging strands; origin at the top. */
function vines(width, strands, length) {
  const out = [];
  for (let i = 0; i < strands; i++) {
    const x = (i / Math.max(1, strands - 1) - 0.5) * width, len = length * rng.range(0.45, 1);
    for (let k = 0; k < 2; k++) {
      const g = card(0.62, len, 'vine', { hex: LEAVES[(i + k) % 3], segs: 1 });
      g.translate(0, -len, 0); g.rotateY(k * 1.57 + rng.range(-0.3, 0.3)); g.translate(x, 0, rng.range(-0.12, 0.12));
      out.push(g);
    }
  }
  return out;
}

/** Carved guardian face, roughly 4 wide x 5 tall, facing +Z. Original design: a sun-crowned owl-like mask. */
function idol(root) {
  const s = [], glow = [];
  const add = (w, h, d, x, y, z, rz = 0, rx = 0) => s.push(at(block(w, h, d, { b: 0.1 }), x, y, z, rx, 0, rz));
  add(3.6, 4.2, 1, 0, 2.2, 0);
  add(3.0, 0.55, 1.5, 0, 3.55, 0.2);                       // heavy brow
  add(1.5, 0.4, 0.5, -0.85, 3.3, 0.85, -0.28); add(1.5, 0.4, 0.5, 0.85, 3.3, 0.85, 0.28);
  for (const x of [-0.85, 0.85]) {                         // ringed eyes
    const ring = new THREE.TorusGeometry(0.52, 0.15, 5, 12); s.push(at(ring, x, 2.6, 0.62));
    glow.push(at(new THREE.CylinderGeometry(0.27, 0.27, 0.14, 12), x, 2.6, 0.62, Math.PI / 2));
  }
  add(0.5, 1.15, 0.75, 0, 2.15, 0.65, 0, -0.18);           // beak
  add(2.2, 0.3, 0.6, 0, 1.2, 0.55); add(1.8, 0.26, 0.5, 0, 0.72, 0.52);
  for (let i = -3; i <= 3; i++) add(0.2, 0.32, 0.3, i * 0.29, 0.97, 0.6); // teeth
  for (let i = -3; i <= 3; i++) {                          // sun-ray crown
    const a = i * 0.3; add(0.42, 1.5 - Math.abs(i) * 0.12, 0.5, Math.sin(a) * 2.3, 2.4 + Math.cos(a) * 2.35, 0, -a);
  }
  add(0.7, 2.6, 0.8, -2.05, 1.7, 0.05); add(0.7, 2.6, 0.8, 2.05, 1.7, 0.05);
  prop(root, 'idol', { stone: s.map((g) => stone(g, { dark: [-1, 3.2] })), glow: glow.map((g) => tint(prep(g), 0xffb347)) });
}

export function buildKit() {
  const root = new THREE.Group(); root.name = 'TempleKit';

  // --- vegetation ---------------------------------------------------------
  prop(root, 'tree_a', tree(12, 0.55, 3.8, 6));
  prop(root, 'tree_b', tree(9, 0.42, 3.0, 5));
  prop(root, 'palm', palm(7.5));
  prop(root, 'fern', { foliage: fern(9, 1.7) });
  prop(root, 'bush', { foliage: puff(0, 0.5, 0, 0.8, 12, 1.35, LEAVES.slice(1)) });
  prop(root, 'grass', { foliage: fern(5, 1.0, 'grass', [0xa9c25a, 0x86a848, 0xc4ce72]) });
  prop(root, 'vines', { foliage: vines(3, 7, 3.4) });
  prop(root, 'vines_short', { foliage: vines(2.4, 6, 1.5) });

  // --- ruins --------------------------------------------------------------
  prop(root, 'rock_small', { stone: [stone(at(rock(0.6, 0.35, 1.3, 1), 0, 0.2, 0, 0, 0, 0, [1.2, 0.8, 1]), { moss: 0.7 })] });
  prop(root, 'debris', { stone: [0, 1, 2, 3, 4].map((i) =>
    stone(at(block(rng.range(0.25, 0.7), rng.range(0.2, 0.4), rng.range(0.25, 0.6)), Math.cos(i * 2.4) * 0.6 * i * 0.4, 0.14, Math.sin(i * 2.4) * 0.6 * i * 0.4, rng.range(-0.3, 0.3), i, rng.range(-0.3, 0.3)))) });
  const column = (h, broken) => {
    const g = [stone(at(block(1.5, 0.45, 1.5), 0, 0.22, 0)), stone(at(block(1.25, 0.3, 1.25), 0, 0.58, 0))];
    let y = 0.72;
    while (y < h) {
      const dh = rng.range(0.75, 1.05);
      g.push(stone(at(facet(new THREE.CylinderGeometry(0.46, 0.49, dh - 0.05, 10)), rng.range(-0.04, 0.04), y + dh / 2, rng.range(-0.04, 0.04), 0, rng.range(0, 1), broken && y + dh >= h ? 0.12 : 0), { dark: [-0.5, 1.6] }));
      y += dh;
    }
    if (!broken) {
      g.push(stone(at(block(1.2, 0.3, 1.2), 0, y + 0.15, 0)), stone(at(block(1.6, 0.45, 1.6), 0, y + 0.52, 0)));
    }
    return g;
  };
  prop(root, 'column', { stone: column(4.6, false) });
  prop(root, 'column_broken', { stone: column(2.3, true) });
  idol(root);
  prop(root, 'torch', { // standing brazier, flame sits at y = 1.75
    stone: [stone(at(block(0.6, 0.3, 0.6), 0, 0.15, 0)), stone(at(new THREE.CylinderGeometry(0.13, 0.2, 1.05, 7), 0, 0.8, 0))],
    metal: [tint(prep(at(new THREE.CylinderGeometry(0.4, 0.2, 0.32, 9, 1, false), 0, 1.45, 0)), 0x7a5a34),
      tint(prep(at(new THREE.TorusGeometry(0.4, 0.045, 5, 12), 0, 1.61, 0, Math.PI / 2)), 0xb98a45)],
    glow: [tint(prep(at(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 9), 0, 1.6, 0)), 0xff6a1a)],
  });

  // --- obstacles ----------------------------------------------------------
  prop(root, 'ob_rock', { stone: [
    stone(at(rock(1.05, 0.55, 0.8, 3), 0, 0.85, 0, 0.2, 0.4, 0, [0.95, 1.12, 0.9]), { dark: [-0.4, 1.1], moss: 0.75 }),
    stone(at(rock(0.42, 0.2, 1.5, 1), 0.72, 0.2, 0.6), {}), stone(at(rock(0.34, 0.2, 1.5, 1), -0.75, 0.16, 0.5), {})] });

  const log = (y, r, len) => {
    const rings = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      rings.push({ p: [(t - 0.5) * len, y + Math.sin(t * 5) * 0.06, Math.sin(t * 7) * 0.07], rx: r * (1.12 - 0.25 * t), wobble: 0.07, lobes: 6, color: BARK[i % 3] });
    }
    return loft(rings, 11, { uvScale: 1.3 });
  };
  const mossy = (g, seed) => { // paint moss on the top of bark
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, m = new THREE.Color(0x6f8f3a), o = new THREE.Color();
    for (let i = 0; i < p.count; i++) if (n.getY(i) > 0.35) {
      o.fromBufferAttribute(c, i).lerp(m, 0.55 + 0.35 * Math.sin(p.getX(i) * 2.2 + seed)); c.setXYZ(i, o.r, o.g, o.b);
    }
    return g;
  };
  const stub = (x, y, len, rz, rx = 0) => at(loft([{ p: [0, 0, 0], rx: 0.13, color: BARK[1] }, { p: [0.05, len, 0], rx: 0.06, color: 0xb58e62 }], 6), x, y, 0, rx, 0, rz);
  const ends = (y, r, len) => [-1, 1].map((s) => at(tint(prep(new THREE.CylinderGeometry(r * (s < 0 ? 1.02 : 0.8), r * (s < 0 ? 1.02 : 0.8), 0.04, 11)), 0xc79a66), s * len / 2, y, 0, 0, 0, Math.PI / 2));
  const tuft = (x, y, z, s) => at(merge(fern(5, s)), x, y, z);
  prop(root, 'ob_log', { bark: [mossy(log(0.4, 0.42, 8.4), 1), stub(-2.4, 0.5, 0.6, 0.5, 0.7), stub(1.4, 0.55, 0.5, -0.4, -0.7)], wood: ends(0.4, 0.42, 8.4), foliage: [tuft(-3.7, 0.7, 0, 0.8), tuft(3.4, 0.6, 0.1, 0.7), tuft(0.3, 0.7, 0.2, 0.45)] });
  // leaning trunk held up by rubble: slide under (clearance 1.15)
  prop(root, 'ob_log_high', {
    bark: [mossy(log(1.62, 0.45, 9), 3)], wood: ends(1.62, 0.45, 9),
    stone: [-1, 1].flatMap((s) => [stone(at(block(0.9, 1.15, 1.1), s * 3.95, 0.55, 0)), stone(at(block(0.6, 0.5, 0.8), s * 3.9, 0.2, 0.75, 0, 0.4))]),
    foliage: [...[-2.6, -0.9, 0.8, 2.5].map((x) => at(merge(vines(1.2, 3, 0.55)), x, 1.3, 0.3)), tuft(-3.2, 1.95, 0, 0.9), tuft(2.2, 1.95, 0, 0.8)],
  });
  // carved lintel: slide under
  prop(root, 'ob_lintel', {
    stone: [stone(at(block(8.6, 0.75, 0.9, { b: 0.09 }), 0, 1.58, 0), { moss: 0.6 }), stone(at(block(8.9, 0.28, 1.15), 0, 2.08, 0)),
      ...[-1, 1].map((s) => stone(at(block(0.85, 2, 1), s * 3.98, 0.98, 0))),
      ...[-3, -2, -1, 0, 1, 2, 3].map((i) => stone(at(block(0.5, 0.42, 0.14, { b: 0.05 }), i * 0.95, 1.58, 0.47), { moss: 0.1, base: 0xd0c09c }))],
    foliage: [-2.2, 0, 2.3].map((x) => at(merge(vines(1.4, 4, 0.5)), x, 1.24, 0.42)),
    glow: [-3, -2, -1, 0, 1, 2, 3].map((i) => tint(prep(at(new THREE.BoxGeometry(0.2, 0.12, 0.05), i * 0.95, 1.58, 0.55)), 0xff8a2a)),
  });
  prop(root, 'ob_pillar', { stone: column(3.0, true).map((g) => at(g, 0, 0, 0, 0, 0, 0, [1.12, 1, 1.12])) });
  // fallen column across two lanes, origin centred between them
  prop(root, 'ob_pillar_fallen', { stone: [
    ...[-1.5, -0.5, 0.5, 1.5].map((x, i) => stone(at(facet(new THREE.CylinderGeometry(0.78, 0.8, 0.94, 11)), x * 1.02, 0.78 + (i % 2) * 0.03, (i % 2) * 0.1, 0.3 * i, 0.05 * i, Math.PI / 2), { dark: [-0.5, 1.2] })),
    stone(at(block(0.5, 1.75, 1.75), -2.1, 0.86, 0, 0.1)), stone(at(block(0.5, 0.4, 0.6), 1.3, 0.2, 1.1, 0, 0.5)), stone(at(block(0.4, 0.3, 0.5), -0.6, 0.15, 1.15, 0, 0.9))] });
  // low barrier: one lane, jump
  const plank = (w, h, d, i) => tint(prep(boxUV(chamferBox(w, h, d, 0.03, 0.02, rng), 0.7)), WOOD[i % 3]);
  prop(root, 'ob_barrier', { wood: [
    ...[-0.85, 0.85].map((x, i) => at(plank(0.2, 1.15, 0.2, i), x, 0.5, 0)),
    at(plank(2.1, 0.24, 0.12, 0), 0, 0.82, 0.12, 0, 0, 0.03), at(plank(2.05, 0.22, 0.12, 1), 0, 0.42, 0.12, 0, 0, -0.04),
    at(plank(2.0, 0.14, 0.1, 2), 0, 0.6, -0.1, 0, 0, 0.36),
    ...[-0.5, 0, 0.5].map((x, i) => at(tint(prep(new THREE.ConeGeometry(0.07, 0.34, 5)), 0xd8c39c), x, 1.04, 0.12 + i * 0.01)),
  ], metal: [-0.85, 0.85].map((x) => at(tint(prep(new THREE.TorusGeometry(0.16, 0.035, 4, 8)), 0x9c7640), x, 0.82, 0.02, Math.PI / 2)) });
  // fire trap plate: flames are added by the FlameSystem
  prop(root, 'ob_fire', {
    stone: [stone(at(block(2.0, 0.14, 1.5), 0, 0.05, 0), { base: 0x6d6258, moss: 0 }), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => stone(at(block(0.34, 0.34, 0.34), x * 0.84, 0.18, z * 0.6), { base: 0x83766a, moss: 0 })))],
    metal: [-3, -2, -1, 0, 1, 2, 3].map((i) => at(tint(prep(new THREE.BoxGeometry(0.07, 0.08, 1.15)), 0x5a4632), i * 0.2, 0.15, 0)),
    glow: [at(tint(prep(new THREE.BoxGeometry(1.42, 0.02, 1.1)), 0xff4a10), 0, 0.125, 0)],
  });
  // rolling boulder, centred on its own axis
  prop(root, 'ob_boulder', { stone: [stone(rock(1.0, 0.13, 1.4, 3), { moss: 0.35 }), stone(at(new THREE.TorusGeometry(0.97, 0.09, 5, 20), 0, 0, 0, 0, Math.PI / 2), { base: 0xd8c08a, moss: 0 }), stone(at(new THREE.TorusGeometry(0.97, 0.09, 5, 20), 0, 0, 0), { base: 0xd8c08a, moss: 0 })] });
  // swinging blade: pivot at origin, hangs 5.3 down
  const crescent = new THREE.Shape(); crescent.absarc(0, 0, 1.15, Math.PI * 1.08, Math.PI * 1.92, false); crescent.absarc(0, 0.75, 1.32, Math.PI * 1.80, Math.PI * 1.20, true);
  prop(root, 'ob_blade', {
    wood: [at(plank(0.17, 4.3, 0.17, 1), 0, -2.1, 0)],
    metal: [at(tint(prep(new THREE.ExtrudeGeometry(crescent, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 14 })), 0xd9dfe4), 0, -4.1, -0.04),
      at(tint(prep(new THREE.CylinderGeometry(0.24, 0.3, 0.6, 7)), 0xa87c40), 0, -4.25, 0), at(tint(prep(new THREE.CylinderGeometry(0.2, 0.2, 0.7, 8)), 0xa87c40), 0, 0, 0, Math.PI / 2)],
  });
  prop(root, 'ob_blade_frame', { stone: [
    ...[-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((i) => stone(at(block(0.95, 1.2, 1.1), s * 4.15, 0.6 + i * 1.2, 0, 0, rng.range(-0.05, 0.05)), { dark: [-1, 2] }))),
    stone(at(block(9.6, 0.8, 1.2), 0, 6.35, 0)), stone(at(block(2, 0.6, 1.3), 0, 6.95, 0))],
    foliage: [-3, 3].map((x) => at(merge(vines(1.6, 4, 1.6)), x, 6, 0.65)) });

  // --- collectibles -------------------------------------------------------
  const GOLD = 0xffc23d;
  const disc = (r, d, seg = 16) => at(prep(new THREE.CylinderGeometry(r, r, d, seg)), 0, 0, 0, Math.PI / 2);
  // five-pointed star: bevelled gold rim with a raised, faceted star inside
  const starPoints = (outer, inner) => Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5, r = i % 2 ? inner : outer; return [Math.sin(a) * r, Math.cos(a) * r]; });
  const starShape = new THREE.Shape(starPoints(0.4, 0.2).map(([x, y]) => new THREE.Vector2(x, y)));
  const rim = new THREE.ExtrudeGeometry(starShape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 1 }).translate(0, 0, -0.025);
  const facets = (z) => { const p = starPoints(0.36, 0.165), v = []; for (let i = 0; i < 10; i++) { const a = p[i], b = p[(i + 1) % 10], t = z > 0 ? [b, a] : [a, b]; v.push(0, 0, z * 2.1, ...t[0], z, ...t[1], z); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; };
  prop(root, 'coin', { gold: [tint(prep(rim), 0xf0a21c), tint(prep(facets(0.061)), 0xffd35a), tint(prep(facets(-0.061)), 0xffd35a)] });
  const arc = new THREE.TorusGeometry(0.34, 0.12, 8, 14, Math.PI);
  prop(root, 'pu_magnet', { gold: [at(tint(prep(arc), 0xe8432c), 0, 0.02, 0), ...[-1, 1].map((s) => at(tint(prep(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 8)), 0xe8432c), s * 0.34, -0.13, 0)), ...[-1, 1].map((s) => at(tint(prep(new THREE.CylinderGeometry(0.125, 0.125, 0.16, 8)), 0xf4efe2), s * 0.34, -0.34, 0))] });
  const sh = new THREE.Shape(); sh.moveTo(0, 0.5); sh.quadraticCurveTo(0.22, 0.4, 0.42, 0.38); sh.quadraticCurveTo(0.44, -0.2, 0, -0.52); sh.quadraticCurveTo(-0.44, -0.2, -0.42, 0.38); sh.quadraticCurveTo(-0.22, 0.4, 0, 0.5);
  const shield = (s, d, hex) => at(tint(prep(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 6 })), hex), 0, 0, -d / 2, 0, 0, 0, s);
  prop(root, 'pu_shield', { gold: [shield(1, 0.08, 0xe0b04a), shield(0.76, 0.2, 0x2fc79a), at(tint(prep(new THREE.OctahedronGeometry(0.15)), 0xd6fff0), 0, 0.02, 0.12)] });
  const wing = (s) => [0, 1, 2].map((i) => at(tint(prep(new THREE.ConeGeometry(0.11, 0.72 - i * 0.14, 4)), [0xe8f7ff, 0xa9dfff, 0x6cc8ff][i]), s * (0.27 + i * 0.03), 0.16 - i * 0.2, 0, 0, 0, -s * (0.85 + i * 0.25), [1, 1, 0.5]));
  prop(root, 'pu_boost', { gold: [...wing(1), ...wing(-1), at(tint(prep(new THREE.OctahedronGeometry(0.2)), 0x4ab4ff), 0, 0, 0, 0, 0, 0, [1, 1.5, 0.8])] });
  prop(root, 'pu_multiplier', { gold: [tint(disc(0.24, 0.18, 16), 0xffd75e), ...Array.from({ length: 10 }, (_, i) => at(tint(prep(new THREE.ConeGeometry(0.085, i % 2 ? 0.2 : 0.32, 4)), i % 2 ? 0xff9a2e : 0xffe08a), Math.sin(i * 0.628) * (i % 2 ? 0.34 : 0.4), Math.cos(i * 0.628) * (i % 2 ? 0.34 : 0.4), 0, 0, 0, -i * 0.628))] });
  return root;
}
