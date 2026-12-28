/** Skeleton shared by every runner. Clips only rotate bones, so shoulder width can vary per character. */
import * as THREE from 'three';

// name: [parent, x, y, z] in model space; the model faces -Z and stands about 1.75 m
export const makeRig = (shoulder = 0.185) => ({
  hips: [null, 0, 0.95, 0], spine: ['hips', 0, 1.07, 0.005], chest: ['spine', 0, 1.23, 0.01], neck: ['chest', 0, 1.45, 0.012], head: ['neck', 0, 1.535, 0],
  braid1: ['head', 0, 1.61, 0.1], braid2: ['braid1', 0, 1.42, 0.15], braid3: ['braid2', 0, 1.24, 0.17],
  scarf1: ['chest', 0.05, 1.43, 0.1], scarf2: ['scarf1', 0.08, 1.25, 0.24], scarf3: ['scarf2', 0.1, 1.11, 0.38],
  armL: ['chest', -shoulder, 1.4, 0.005], foreL: ['armL', -shoulder - 0.03, 1.13, 0.01], handL: ['foreL', -shoulder - 0.04, 0.89, 0],
  armR: ['chest', shoulder, 1.4, 0.005], foreR: ['armR', shoulder + 0.03, 1.13, 0.01], handR: ['foreR', shoulder + 0.04, 0.89, 0],
  legL: ['hips', -0.09, 0.91, 0], shinL: ['legL', -0.095, 0.5, -0.005], footL: ['shinL', -0.095, 0.09, 0.01], toeL: ['footL', -0.095, 0.025, -0.1],
  legR: ['hips', 0.09, 0.91, 0], shinR: ['legR', 0.095, 0.5, -0.005], footR: ['shinR', 0.095, 0.09, 0.01], toeR: ['footR', 0.095, 0.025, -0.1],
});
export const NAMES = Object.keys(makeRig());
export const boneId = (n) => { const i = NAMES.indexOf(n); if (i < 0) throw new Error(`bone ${n}`); return i; };

export function makeBones(rig) {
  const bones = NAMES.map((n) => { const b = new THREE.Bone(); b.name = n; return b; });
  NAMES.forEach((n, i) => {
    const [parent, x, y, z] = rig[n], o = parent ? rig[parent] : [0, 0, 0, 0];
    bones[i].position.set(x - o[1], y - o[2], z - o[3]);
    if (parent) bones[boneId(parent)].add(bones[i]);
  });
  return bones;
}
