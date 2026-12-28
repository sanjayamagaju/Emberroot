import * as THREE from 'three';

const N = 720;
const _c = new THREE.Color();

/**
 * Fixed-size particle pool drawn as one Points object. Oldest particles are reused when
 * full, so bursts never allocate. `glow` 1 = additive, 0 = alpha blended.
 */
export class ParticleSystem {
  constructor(scene) {
    this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.col = new Float32Array(N * 4);
    this.look = new Float32Array(N * 2); // size, glow
    this.alpha = new Float32Array(N).fill(1);
    this.life = new Float32Array(N); this.ttl = new Float32Array(N).fill(1); this.phys = new Float32Array(N * 3); // gravity, drag, size
    this.next = 0; this.amount = 1; this.alive = 0;
    const g = this.geometry = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.pos, 3], ['tint', this.col, 4], ['look', this.look, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uHeight: { value: 800 } },
      vertexShader: 'attribute vec4 tint; attribute vec2 look; varying vec4 vC; varying float vG; uniform float uHeight; void main(){ vC = tint; vG = look.y; vec4 m = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = look.x * uHeight / max(-m.z, 0.3); }',
      fragmentShader: 'varying vec4 vC; varying float vG; void main(){ float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * vC.a; if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb * a * (1.0 + vG), a * (1.0 - vG)); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }',
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false; this.points.renderOrder = 6;
    scene.add(this.points);
  }

  /** @param o {count,color,speed,up,spread,life,size,gravity,drag,glow,vx,vz} */
  burst(x, y, z, o) {
    const count = Math.max(1, Math.round((o.count ?? 8) * this.amount));
    for (let k = 0; k < count; k++) {
      const i = this.next; this.next = (i + 1) % N;
      const a = Math.random() * 6.283, u = Math.random(), sp = (o.speed ?? 2) * (0.35 + 0.65 * u), r = o.spread ?? 0.1;
      this.pos.set([x + (Math.random() - 0.5) * r * 2, y + (Math.random() - 0.5) * r, z + (Math.random() - 0.5) * r * 2], i * 3);
      this.vel.set([Math.cos(a) * sp + (o.vx ?? 0), (o.up ?? 1) * (0.4 + 0.9 * Math.random()), Math.sin(a) * sp + (o.vz ?? 0)], i * 3);
      _c.set(Array.isArray(o.color) ? o.color[k % o.color.length] : o.color);
      this.col.set([_c.r, _c.g, _c.b, 1], i * 4);
      this.life[i] = this.ttl[i] = (o.life ?? 0.6) * (0.6 + 0.6 * Math.random());
      this.phys.set([o.gravity ?? 0, o.drag ?? 1.5, (o.size ?? 0.12) * (0.6 + 0.8 * Math.random())], i * 3);
      this.look[i * 2 + 1] = o.glow ?? 1; this.alpha[i] = o.alpha ?? 1;
    }
  }

  update(dt, height) {
    this.material.uniforms.uHeight.value = height;
    let alive = 0;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { if (this.look[i * 2]) this.look[i * 2] = 0; continue; }
      alive++;
      this.life[i] -= dt;
      const j = i * 3, t = Math.max(0, this.life[i] / this.ttl[i]), drag = Math.exp(-this.phys[j + 1] * dt);
      this.vel[j] *= drag; this.vel[j + 2] *= drag; this.vel[j + 1] = this.vel[j + 1] * drag - this.phys[j] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      this.col[i * 4 + 3] = t * (2 - t) * this.alpha[i]; this.look[i * 2] = this.phys[j + 2] * (0.45 + 0.55 * t);
    }
    if (alive || this.alive) for (const k of ['position', 'tint', 'look']) this.geometry.attributes[k].needsUpdate = true;
    this.alive = alive; this.points.visible = alive > 0;
  }
  clear() { this.life.fill(0); }
  dispose() { this.points.removeFromParent(); this.geometry.dispose(); this.material.dispose(); }
}

/** Named effects so gameplay code never deals in raw particle settings. */
export class Effects {
  constructor(particles) { this.p = particles; }
  coin(x, y, z) { this.p.burst(x, y, z, { count: 7, color: [0xffc93c, 0xffe9a0], speed: 2.4, up: 2, life: 0.4, size: 0.1, gravity: 5 }); }
  relic(v, color) {
    this.p.burst(v.x, v.y, v.z, { count: 34, color: [color, 0xffffff], speed: 5, up: 3.2, life: 0.8, size: 0.16, gravity: 3 });
    this.p.burst(v.x, v.y, v.z, { count: 10, color, speed: 1, up: 1, life: 0.5, size: 0.8 });
  }
  dust(v, count = 5, strength = 1) { this.p.burst(v.x, v.y + 0.08, v.z, { count, color: [0xcdbd98, 0xa89a7c], speed: 1.3 * strength, up: 0.9 * strength, life: 0.5, size: 0.42, glow: 0, alpha: 0.6, drag: 2.4, spread: 0.18 }); }
  smash(v, color = 0xb0a488) {
    this.p.burst(v.x, v.y + 0.9, v.z, { count: 34, color: [color, 0x8a806a, 0x6f7f45], speed: 6, up: 5, life: 0.9, size: 0.24, gravity: 14, glow: 0, spread: 0.7, drag: 0.6 });
    this.p.burst(v.x, v.y + 0.9, v.z, { count: 12, color: 0xcdbd98, speed: 2, up: 1.4, life: 0.8, size: 0.95, glow: 0, spread: 0.6 });
  }
  splash(v) {
    this.p.burst(v.x, -4.8, v.z, { count: 50, color: [0xd8fff6, 0x8fd8cc], speed: 3.4, up: 8, life: 1, size: 0.26, gravity: 14, glow: 0.2, spread: 0.4, drag: 0.4 });
    this.p.burst(v.x, -4.8, v.z, { count: 14, color: 0xe8fffa, speed: 2, up: 1.5, life: 0.9, size: 1, glow: 0.1, spread: 0.6 });
  }
  trail(v, color) { this.p.burst(v.x, v.y + 0.9, v.z, { count: 2, color: [color, 0xffffff], speed: 0.6, up: 0.5, life: 0.45, size: 0.2, spread: 0.5 }); }
  ward(v) { this.p.burst(v.x, v.y + 0.9, v.z, { count: 44, color: [0x3fe0b0, 0xc8fff0], speed: 6.5, up: 3, life: 0.7, size: 0.18, gravity: 4 }); }
  mist(x, y, z) { this.p.burst(x, y, z, { count: 2, color: 0xe4fbf5, speed: 0.9, up: 1.3, life: 2, size: 3.6, glow: 0.2, spread: 2.4, drag: 0.8, alpha: 0.2 }); }
}
