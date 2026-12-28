import * as THREE from 'three';
import { clamp } from '../utils/math.js';
import { BLADE, BOULDER, OBSTACLES, bladeX } from './ObstacleTypes.js';

/** One pooled obstacle. Position is in the path space of the segment that holds it. */
export class Obstacle {
  constructor(type, assets) {
    this.type = type;
    this.def = OBSTACLES[type];
    this.object = new THREE.Group();
    this.moving = new THREE.Group(); // the part that rolls or swings
    this.object.add(this.moving);
    this.#attach(this.moving, assets.parts(this.def.prop));
    if (type === 'blade') {
      this.#attach(this.object, assets.parts('ob_blade_frame'));
      this.moving.position.y = BLADE.pivot;
    }
    if (type === 'boulder') this.moving.position.y = BOULDER.radius;
    this.flames = [];
  }
  #attach(parent, parts) {
    for (const p of parts) {
      const m = new THREE.Mesh(p.geometry, p.material);
      m.castShadow = p.key !== 'glow' && p.key !== 'foliage'; m.receiveShadow = true;
      parent.add(m);
    }
  }

  place(item, segment, s) {
    this.segment = segment; this.homeS = s; this.s = s; this.x = item.x; this.phase = item.phase ?? 0;
    this.broken = false; this.object.visible = true;
    this.object.position.set(item.x, 0, -(s - segment.startS));
    this.object.rotation.y = this.type === 'rock' ? (s * 1.7) % 0.8 - 0.4 : 0;
    this.moving.rotation.set(0, 0, 0);
    segment.group.add(this.object);
    segment.obstacles.push(this);
  }

  /** Motion depends on the runner's distance, so a boulder always meets them where planned. */
  update(playerS, time) {
    if (this.type === 'boulder') {
      const away = clamp((this.homeS - playerS) / BOULDER.trigger, -1, 1) * BOULDER.travel;
      this.s = this.homeS + away;
      this.object.position.z = -(this.s - this.segment.startS);
      this.moving.rotation.x = -away / BOULDER.radius;
      this.moving.position.y = BOULDER.radius + Math.abs(Math.sin(away * 1.9)) * 0.07;
    } else if (this.type === 'blade') {
      this.moving.rotation.z = BLADE.amplitude * Math.sin(time * BLADE.rate + this.phase);
      this.x = bladeX(time, this.phase);
    }
  }

  break() { this.broken = true; this.object.visible = false; }
}
