/**
 * Geometry helpers shared by the offline model builder (tools/build-models.mjs)
 * and the runtime scenery builder. All geometry carries position, normal, uv and
 * color so it can be merged freely and share a handful of materials.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, noise3, clamp, smoothstep } from './math.js';

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export const color = (hex) => new THREE.Color(hex);

/** Normalise attributes so any two kit geometries can merge. */
export function prep(geom, hex = 0xffffff) {
  let g = geom.index ? geom.toNonIndexed() : geom;
  for (const name of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.color) tint(g, hex);
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

export function tint(geom, hex) {
  const n = geom.attributes.position.count;
  const arr = new Float32Array(n * 3);
  _c.set(hex);
  for (let i = 0; i < n; i++) _c.toArray(arr, i * 3);
  geom.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geom;
}

/** Position / rotate / scale in place. */
export function at(geom, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
  const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
  _m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), sc);
  return geom.applyMatrix4(_m);
}

export function matrix(x, y, z, ry = 0, s = 1, rx = 0, rz = 0) {
  const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), sc);
}

/** Merge to one indexed geometry. */
export function merge(list, weld = true) {
  const g = mergeGeometries(list.map((x) => prep(x)), false);
  return weld ? mergeVertices(g, 1e-4) : g;
}

/** Box with chamfered edges: 44 triangles, reads as cut stone. */
export function chamferBox(w, h, d, b = 0.05, jitter = 0, rng = null) {
  const half = [w / 2, h / 2, d / 2];
  b = Math.min(b, half[0] * 0.9, half[1] * 0.9, half[2] * 0.9);
  const shift = new Map();
  const corner = (sx, sy, sz) => {
    const key = `${sx}${sy}${sz}`;
    if (!shift.has(key)) {
      shift.set(key, jitter && rng
        ? [rng.range(-jitter, jitter), rng.range(-jitter, jitter), rng.range(-jitter, jitter)] : [0, 0, 0]);
    }
    return shift.get(key);
  };
  // v(axis, signs): the corner vertex that lies on the face of `axis`
  const v = (axis, s) => {
    const j = corner(...s);
    return s.map((sg, i) => sg * (i === axis ? half[i] : half[i] - b) + j[i]);
  };
  const tris = [];
  const tri = (p, q, r) => {
    const n = new THREE.Vector3().subVectors(new THREE.Vector3(...q), new THREE.Vector3(...p))
      .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...r), new THREE.Vector3(...p)));
    const mid = [0, 1, 2].map((i) => p[i] + q[i] + r[i]);
    if (n.x * mid[0] + n.y * mid[1] + n.z * mid[2] < 0) tris.push(...p, ...r, ...q);
    else tris.push(...p, ...q, ...r);
  };
  const quad = (p, q, r, s) => { tri(p, q, r); tri(p, r, s); };
  for (let a = 0; a < 3; a++) {
    const b1 = (a + 1) % 3, c1 = (a + 2) % 3;
    const mk = (sa, sb, sc) => { const s = [0, 0, 0]; s[a] = sa; s[b1] = sb; s[c1] = sc; return s; };
    for (const sa of [-1, 1]) {
      quad(v(a, mk(sa, -1, -1)), v(a, mk(sa, 1, -1)), v(a, mk(sa, 1, 1)), v(a, mk(sa, -1, 1)));
      for (const sb of [-1, 1]) { // chamfer between face a and face b1, running along c1
        quad(v(a, mk(sa, sb, -1)), v(a, mk(sa, sb, 1)), v(b1, mk(sa, sb, 1)), v(b1, mk(sa, sb, -1)));
      }
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    tri(v(0, [x, y, z]), v(1, [x, y, z]), v(2, [x, y, z]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris), 3));
  g.computeVertexNormals();
  return prep(g);
}

/** Tube through rings: [{p:[x,y,z], rx, rz, color, twist}] - trunks, logs, ropes. */
export function loft(rings, radial = 8, { capStart = true, capEnd = true, uvScale = 1 } = {}) {
  const pos = [], uv = [], col = [], idx = [];
  const up = new THREE.Vector3(), side = new THREE.Vector3(), fwd = new THREE.Vector3();
  const pts = rings.map((r) => new THREE.Vector3(...r.p));
  let len = 0;
  rings.forEach((r, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    up.subVectors(b, a).normalize();
    side.set(1, 0, 0); if (Math.abs(up.x) > 0.8) side.set(0, 0, 1);
    fwd.crossVectors(side, up).normalize(); side.crossVectors(up, fwd).normalize();
    if (i) len += pts[i].distanceTo(pts[i - 1]);
    _c.set(r.color ?? 0xffffff);
    for (let k = 0; k <= radial; k++) {
      const t = (k / radial) * Math.PI * 2 + (r.twist ?? 0);
      const wob = r.wobble ? 1 + r.wobble * Math.sin(t * (r.lobes ?? 5)) : 1;
      const cx = Math.cos(t) * r.rx * wob, cz = Math.sin(t) * (r.rz ?? r.rx) * wob;
      pos.push(pts[i].x + side.x * cx + fwd.x * cz, pts[i].y + side.y * cx + fwd.y * cz, pts[i].z + side.z * cx + fwd.z * cz);
      uv.push((k / radial) * uvScale * 2, len * uvScale * 0.5);
      col.push(_c.r, _c.g, _c.b);
    }
  });
  const w = radial + 1;
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < radial; k++) {
    const a = i * w + k, b = a + 1, c = a + w, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const cap = (i, flip) => {
    const base = pos.length / 3;
    pos.push(...pts[i].toArray()); uv.push(0.5, 0.5);
    col.push(...col.slice(i * w * 3, i * w * 3 + 3));
    for (let k = 0; k < radial; k++) {
      const a = i * w + k;
      if (flip) idx.push(base, a, a + 1); else idx.push(base, a + 1, a);
    }
  };
  if (capStart) cap(0, true);
  if (capEnd) cap(rings.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // orient outward (depends on ring winding)
  const p0 = new THREE.Vector3().fromBufferAttribute(g.attributes.position, 0).sub(pts[0]);
  const n0 = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0);
  if (p0.dot(n0) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}

/** Push vertices around with coherent noise (rocks, eroded stone). */
export function displace(geom, amp, freq = 1, seed = 0) {
  const g = mergeVertices(stripTo(geom, ['position']), 1e-3);
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = (fbm(x * freq + seed, y * freq + 7, z * freq + 3, 3) - 0.5) * 2 * amp;
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
  }
  g.computeVertexNormals();
  return g;
}
function stripTo(geom, keep) {
  const g = geom.clone();
  for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
  return g;
}

/** Faceted normals. */
export function facet(geom) {
  const g = geom.index ? geom.toNonIndexed() : geom;
  g.computeVertexNormals();
  return g;
}

/** Box-projected UVs from position, so one tiling texture covers everything. */
export function boxUV(geom, scale = 0.4) {
  const g = geom.index ? geom.toNonIndexed() : geom;
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      const [u, w] = ay >= ax && ay >= az ? [v.x, v.z] : ax >= az ? [v.z, v.y] : [v.x, v.y];
      uv[(i + k) * 2] = u * scale; uv[(i + k) * 2 + 1] = w * scale;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/**
 * Weathered colouring: tonal variation, dark grime toward `dark` height,
 * and moss gathering on upward faces.
 */
export function weather(geom, { base = 0xb9ae98, moss = 0.5, mossColor = 0x5f7d33, dark = null, seed = 0, tone = 0 } = {}) {
  const g = prep(geom);
  const p = g.attributes.position, n = g.attributes.normal;
  const arr = new Float32Array(p.count * 3);
  const b = new THREE.Color(base), ms = new THREE.Color(mossColor), out = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + seed, y = p.getY(i), z = p.getZ(i);
    const v = 0.74 + 0.42 * fbm(x * 0.9, y * 0.9, z * 0.9, 2) + tone;
    out.copy(b).multiplyScalar(v);
    const m = moss * smoothstep(0.42, 0.72, fbm(x * 0.55 + 31, y * 0.4, z * 0.55, 3) + 0.22 * n.getY(i));
    out.lerp(ms, clamp(m, 0, 0.92));
    if (dark) out.multiplyScalar(0.38 + 0.62 * smoothstep(dark[0], dark[1], y));
    out.toArray(arr, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Atlas cells for the foliage texture (2 x 2). */
export const LEAF = { broad: [0, 0], frond: [1, 0], vine: [0, 1], grass: [1, 1] };

/** Alpha-tested foliage card. Origin at bottom centre, facing +Z, optionally bent back. */
export function card(w, h, cell, { bend = 0, segs = 1, hex = 0xffffff, repeat = 1 } = {}) {
  const g = new THREE.PlaneGeometry(w, h, 1, segs).toNonIndexed();
  g.translate(0, h / 2, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  const [cx, cy] = LEAF[cell];
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h;
    if (bend) { p.setZ(i, -bend * t * t * h); p.setY(i, p.getY(i) - Math.abs(bend) * 0.45 * t * t * h); }
    const pad = 0.012;
    uv.setXY(i, (cx + pad + uv.getX(i) * (1 - 2 * pad)) / 2, (cy + pad + uv.getY(i) * (1 - 2 * pad)) / 2);
  }
  g.computeVertexNormals();
  return prep(g, hex);
}

/** Point foliage normals away from a centre: gives clumps soft volumetric shading. */
export function puffNormals(geom, cx, cy, cz, up = 0.35) {
  const p = geom.attributes.position, n = geom.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - cx, p.getY(i) - cy, p.getZ(i) - cz).normalize();
    v.y += up; v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return geom;
}

export { noise3 };
