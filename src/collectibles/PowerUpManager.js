import * as THREE from 'three';
import { POWERUPS, POWERUP_TYPES } from '../utils/Constants.js';
import { ObjectPool } from '../utils/ObjectPool.js';

const PICKUP = 1.35;
const _v = new THREE.Vector3();

/** Floating relics on the path, and the timers of the ones currently active. */
export class PowerUpManager {
  constructor(assets) {
    const quad = new THREE.PlaneGeometry(2.6, 2.6);
    this.halo = quad; this.haloMaterials = {};
    this.pools = {};
    for (const type of POWERUP_TYPES) {
      const mat = this.haloMaterials[type] = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(POWERUPS[type].color) }, uTime: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv - 0.5; vec4 c = modelViewMatrix * vec4(0.0,0.0,0.0,1.0); c.xy += position.xy; c.z -= 0.25; gl_Position = projectionMatrix * c; }',
        fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uTime;
          void main(){ float r = length(vUv) * 2.0, a = atan(vUv.y, vUv.x);
            float rays = 0.6 + 0.4 * sin(a * 8.0 + uTime * 1.5) * sin(a * 5.0 - uTime);
            float g = pow(max(1.0 - r, 0.0), 2.2) * (0.35 + rays * 0.75) + smoothstep(0.05, 0.0, abs(r - 0.72 - 0.03 * sin(uTime * 4.0))) * 0.4;
            gl_FragColor = vec4(uColor * g, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      this.pools[type] = new ObjectPool(() => {
        const object = new THREE.Group(), spin = new THREE.Group();
        for (const p of assets.parts(`pu_${type}`)) { const m = new THREE.Mesh(p.geometry, p.material); m.castShadow = true; spin.add(m); }
        spin.scale.setScalar(1.25);
        object.add(spin, new THREE.Mesh(quad, mat));
        return { type, object, spin, segment: null };
      }).prewarm(2);
    }
    this.active = new Map(); // type -> { left, duration }
  }

  spawn(segment, plan) {
    for (const p of plan.powerups) {
      const o = this.pools[p.type].acquire();
      o.segment = segment; o.s = p.s;
      o.object.position.set(p.x, 1.25, -(p.s - segment.startS));
      segment.group.add(o.object); segment.powerups.push(o);
    }
  }
  #remove(o) { o.object.removeFromParent(); this.pools[o.type].release(o); }
  clear(segment) { segment.powerups.forEach((o) => this.#remove(o)); segment.powerups.length = 0; }

  collect(segments, player, playerPos, onCollect) {
    for (const seg of segments) {
      if (seg.startS > player.s + 2) break;
      for (let i = seg.powerups.length - 1; i >= 0; i--) {
        const o = seg.powerups[i];
        if (player.s + 0.9 < o.s || player.prevS - 0.9 > o.s) continue;
        o.object.getWorldPosition(_v);
        if (Math.abs(player.x - o.object.position.x) > PICKUP || Math.abs(playerPos.y - _v.y) > 1.7) continue;
        seg.powerups.splice(i, 1); this.#remove(o);
        this.activate(o.type);
        onCollect(o.type, _v);
      }
    }
  }

  activate(type) { const { duration } = POWERUPS[type]; this.active.set(type, { left: duration, duration }); }
  has(type) { return this.active.has(type); }
  end(type) { this.active.delete(type); }
  reset() { this.active.clear(); }

  tick(dt, onExpire) {
    for (const [type, t] of this.active) if ((t.left -= dt) <= 0) { this.active.delete(type); onExpire(type); }
  }
  animate(segments, time) {
    for (const m of Object.values(this.haloMaterials)) m.uniforms.uTime.value = time;
    for (const seg of segments) for (const o of seg.powerups) { o.spin.rotation.y = time * 2.2; o.object.position.y = 1.25 + Math.sin(time * 2.6 + o.s) * 0.14; }
  }
  dispose() { this.halo.dispose(); Object.values(this.haloMaterials).forEach((m) => m.dispose()); }
}
