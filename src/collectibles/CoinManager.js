import * as THREE from 'three';
import { MAGNET_RADIUS } from '../utils/Constants.js';
import { ObjectPool } from '../utils/ObjectPool.js';

const CAPACITY = 320, PICKUP = 1.0;
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _d = new THREE.Vector3();

/** All coins are one InstancedMesh; coin records are pooled plain objects. */
export class CoinManager {
  constructor(scene, assets) {
    const [part] = assets.parts('coin');
    this.mesh = new THREE.InstancedMesh(part.geometry, part.material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    scene.add(this.mesh);
    this.pool = new ObjectPool(() => ({ x: 0, y: 0, z: 0, s: 0, yaw: 0, pull: 0, segment: null })).prewarm(CAPACITY);
  }

  spawn(segment, plan) {
    for (const c of plan.coins) {
      if (this.pool.live.size >= CAPACITY) return;
      const o = this.pool.acquire();
      segment.toWorld(c.s, c.x, c.y, _v);
      o.x = _v.x; o.y = _v.y; o.z = _v.z; o.s = c.s; o.pull = 0; o.segment = segment;
      o.yaw = Math.atan2(-segment.right.z, segment.right.x); // faces down the path
    }
  }
  clear(segment) { for (const c of this.pool.live) if (c.segment === segment) this.pool.release(c); }

  /**
   * @param {THREE.Vector3} from previous runner position (chest height)
   * @param {THREE.Vector3} to   current runner position
   * @param {(x,y,z)=>void} onCollect
   */
  collect(dt, from, to, magnet, onCollect) {
    _d.subVectors(to, from);
    const len2 = Math.max(_d.lengthSq(), 1e-6);
    for (const c of this.pool.live) {
      const dx = to.x - c.x, dy = to.y - c.y, dz = to.z - c.z, dist2 = dx * dx + dy * dy + dz * dz;
      if (dist2 > 400) continue;
      if (c.pull > 0 || (magnet && dist2 < MAGNET_RADIUS ** 2)) {
        c.pull += dt;
        const k = Math.min(1, dt * (7 + c.pull * 45));
        c.x += dx * k; c.y += dy * k; c.z += dz * k;
      }
      // nearest point on this frame's movement, so fast runners never skip a coin
      const t = Math.min(1, Math.max(0, ((c.x - from.x) * _d.x + (c.y - from.y) * _d.y + (c.z - from.z) * _d.z) / len2));
      const ex = from.x + _d.x * t - c.x, ey = (from.y + _d.y * t - c.y) * 0.8, ez = from.z + _d.z * t - c.z;
      if (ex * ex + ey * ey + ez * ez < PICKUP ** 2) { onCollect(c.x, c.y, c.z); this.pool.release(c); }
    }
  }

  /** Write instance matrices for coins near enough to matter. `eye` is the camera position. */
  draw(time, focus, eye) {
    let i = 0;
    const e = _m.elements;
    for (const c of this.pool.live) {
      if ((c.x - focus.x) ** 2 + (c.z - focus.z) ** 2 > 105 ** 2) continue;
      // slow turn that lingers face-on, so the star shape stays readable
      const spin = time * 1.15 + c.s * 0.12, a = c.yaw + spin - 0.4 * Math.sin(spin * 2), near = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
      const k = Math.min(1, Math.max(0.05, (near - 0.7) / 1.8)); // shrink out of the way in first person
      const cos = Math.cos(a) * k, sin = Math.sin(a) * k;
      e[0] = cos; e[1] = 0; e[2] = -sin; e[4] = 0; e[5] = k; e[6] = 0; e[8] = sin; e[9] = 0; e[10] = cos;
      e[12] = c.x; e[13] = c.y + Math.sin(time * 1.8 + c.s * 0.5) * 0.05; e[14] = c.z;
      this.mesh.setMatrixAt(i++, _m);
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); }
}
