import * as THREE from 'three';
import { ObjectPool } from '../utils/ObjectPool.js';
import { Obstacle } from './Obstacle.js';
import { OBSTACLES } from './ObstacleTypes.js';

const _v = new THREE.Vector3();
const PREWARM = { rock: 12, pillar: 8, barrier: 10, fire: 8, boulder: 6 };

/** Pools obstacles per type and animates the moving ones on the current path. */
export class ObstacleManager {
  constructor(assets, flames) {
    this.flames = flames;
    this.pools = {};
    for (const type of Object.keys(OBSTACLES)) this.pools[type] = new ObjectPool(() => new Obstacle(type, assets)).prewarm(PREWARM[type] ?? 4);
  }

  spawn(segment, plan) {
    for (const row of plan.rows) for (const item of row.items) {
      const o = this.pools[item.type].acquire();
      o.place(item, segment, row.s);
      if (item.type === 'fire') {
        for (const dx of [-0.45, 0, 0.45]) {
          segment.toWorld(row.s + (dx ? 0.15 : -0.2), item.x + dx, 0.08, _v);
          o.flames.push(this.flames.add({ x: _v.x, y: _v.y, z: _v.z, w: 0.85, h: dx ? 1.15 : 1.45 }));
        }
      }
    }
  }

  clear(segment) {
    for (const o of segment.obstacles) {
      o.object.removeFromParent();
      this.#douse(o);
      this.pools[o.type].release(o);
    }
    segment.obstacles.length = 0;
  }
  #douse(o) { for (const f of o.flames) this.flames.remove(f); o.flames.length = 0; }

  smash(o) { o.break(); this.#douse(o); }

  update(segments, playerS, time) {
    for (const seg of segments) {
      if (seg.startS > playerS + 110) break;
      for (const o of seg.obstacles) if (o.def.moving) o.update(playerS, time);
    }
  }
  dispose() { for (const p of Object.values(this.pools)) p.dispose(); }
}
