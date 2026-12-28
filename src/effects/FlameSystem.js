import * as THREE from 'three';
import { shared } from '../core/Materials.js';

const CAPACITY = 96;
const _m = new THREE.Matrix4();

/** Every flame in the world (torches, fire traps) in a single instanced draw call. */
export class FlameSystem {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: shared.uTime },
      vertexShader: /* glsl */`
        varying vec2 vUv; varying float vSeed;
        void main() {
          vUv = uv;
          vec3 c = instanceMatrix[3].xyz;
          float w = length(instanceMatrix[0].xyz), h = length(instanceMatrix[1].xyz);
          vSeed = fract(dot(c, vec3(0.37, 0.11, 0.73)));
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 p = c + right * position.x * w + vec3(0.0, position.y * h, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime; varying vec2 vUv; varying float vSeed;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main() {
          float t = uTime * 2.4 + vSeed * 40.0;
          vec2 p = vec2(vUv.x - 0.5, vUv.y);
          p.x += (n(vec2(p.y * 3.0 - t, vSeed * 9.0)) - 0.5) * 0.45 * p.y;
          float d = n(vec2(p.x * 7.0 + vSeed * 20.0, p.y * 4.0 - t * 1.6)) * 0.6 + n(vec2(p.x * 15.0, p.y * 8.0 - t * 2.6)) * 0.4;
          float shape = 1.0 - smoothstep(0.0, 0.42 * (1.0 - p.y * 0.85), abs(p.x));
          float f = shape * smoothstep(p.y * 0.95 - 0.1, p.y * 0.95 + 0.35, d + 0.22) * smoothstep(0.0, 0.07, p.y);
          vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.62, 0.16), smoothstep(0.15, 0.6, f));
          c = mix(c, vec3(1.0, 0.93, 0.62), smoothstep(0.6, 1.0, f * (1.15 - p.y)));
          gl_FragColor = vec4(c * f * 2.1, f);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.material, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.flames = new Set();
    this.dirty = false;
  }

  /** Register a flame descriptor { x, y, z, w, h }; keep the reference to remove it later. */
  add(f) { this.flames.add(f); this.dirty = true; return f; }
  remove(f) { if (this.flames.delete(f)) this.dirty = true; }

  /** Rebuild instances when the set changed and park the roaming lights at the closest flames. */
  update(focus, lights, time) {
    if (this.dirty) {
      let i = 0;
      for (const f of this.flames) {
        if (i >= CAPACITY) break;
        this.mesh.setMatrixAt(i++, _m.makeScale(f.w, f.h, 1).setPosition(f.x, f.y, f.z));
      }
      this.mesh.count = i;
      this.mesh.instanceMatrix.needsUpdate = true;
      this.dirty = false;
    }
    if (!lights[0].visible) return;
    let a = null, b = null, da = 900, db = 900;
    for (const f of this.flames) {
      const d = (f.x - focus.x) ** 2 + (f.z - focus.z) ** 2;
      if (d < da) { b = a; db = da; a = f; da = d; } else if (d < db) { b = f; db = d; }
    }
    [[a, da], [b, db]].forEach(([f, d], i) => {
      const l = lights[i];
      if (!f) { l.intensity = 0; return; }
      l.position.set(f.x, f.y + f.h * 0.5, f.z);
      l.intensity = (26 + 7 * Math.sin(time * 11 + i * 3) + 4 * Math.sin(time * 23)) * (1 - d / 900);
    });
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); this.material.dispose(); }
}
