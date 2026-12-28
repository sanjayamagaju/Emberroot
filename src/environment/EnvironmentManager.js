import * as THREE from 'three';
import { HAZE_GLSL, SUN_GLSL } from '../core/shaderPatches.js';
import { shared } from '../core/Materials.js';
import { WATER_LEVEL } from '../utils/Constants.js';
import { smoothstep } from '../utils/math.js';

/** Times of day the run drifts through. Each lasts `PHASE_LENGTH` metres. */
const PHASES = [
  { haze: 0xd2bb86, sky: 0x4d8ba4, sun: 0xffd08a, sunI: 3.4, hemiSky: 0xc3dde0, hemiGround: 0x55602f, hemiI: 1.15, near: 24, far: 128, night: 0 },
  { haze: 0x9fc0a0, sky: 0x3f8f98, sun: 0xfff0c4, sunI: 2.7, hemiSky: 0xc4e8d8, hemiGround: 0x4a6636, hemiI: 1.35, near: 16, far: 112, night: 0 },
  { haze: 0xd98a58, sky: 0x4b4a86, sun: 0xff9a50, sunI: 3.2, hemiSky: 0xb9a4c4, hemiGround: 0x5a4530, hemiI: 1.05, near: 24, far: 130, night: 0.35 },
  { haze: 0x2b5060, sky: 0x0c1a38, sun: 0xa9cbff, sunI: 1.9, hemiSky: 0x6f9cc4, hemiGround: 0x2b4438, hemiI: 1.35, near: 20, far: 118, night: 1 },
];
const PHASE_LENGTH = 850;
const BLEND = 0.3; // last 30% of a phase cross-fades into the next

/** Sky, water, floating motes and the drifting time of day. */
export class EnvironmentManager {
  constructor(sceneManager, materials) {
    this.sm = sceneManager;
    this.phases = PHASES.map((p) => ({
      ...p, haze: new THREE.Color(p.haze), sky: new THREE.Color(p.sky), sun: new THREE.Color(p.sun),
      hemiSky: new THREE.Color(p.hemiSky), hemiGround: new THREE.Color(p.hemiGround),
    }));
    const { scene } = sceneManager;

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { ...shared },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec3 vDir;
        uniform vec3 uSkyTop, uHaze, uSunColor; uniform float uTime, uNight;
        ${SUN_GLSL}
        ${HAZE_GLSL}
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ return n(p)*0.5 + n(p*2.1+3.0)*0.25 + n(p*4.3+7.0)*0.125 + n(p*8.9)*0.0625; }
        void main() {
          vec3 d = normalize(vDir);
          vec3 haze = hazeColor(uHaze, d);
          vec3 c = mix(haze, uSkyTop, smoothstep(0.08, 0.62, d.y));
          float sd = max(dot(d, SUN_DIR), 0.0);
          vec2 q = d.xz / (d.y + 0.22) * 1.3 + uTime * 0.006;
          float cl = smoothstep(0.42, 0.75, fbm(q)) * smoothstep(0.05, 0.3, d.y);
          c = mix(c, mix(haze, uSunColor, 0.4) * 1.12, cl * 0.62);
          c += uSunColor * (pow(sd, 1400.0) * 9.0 + pow(sd, 60.0) * 0.45 * (1.0 - 0.6 * uNight));
          vec2 g = d.xz / (d.y + 0.6) * 90.0;
          c += step(0.99, h(floor(g))) * smoothstep(0.16, 0.0, length(fract(g) - 0.5)) * 1.6 * uNight * smoothstep(0.2, 0.5, d.y) * (1.0 - cl) * (0.6 + 0.4 * sin(uTime * 3.0 + h(floor(g) + 1.0) * 40.0));
          // three receding ridges of jungle canopy
          float az = atan(d.x, d.z);
          for (int i = 0; i < 3; i++) {
            float k = float(i), f = 9.0 + k * 8.0;
            vec2 r = vec2(cos(az), sin(az));
            float ridge = 0.125 - k * 0.032 + 0.075 * n(r * f * 0.45 + k * 9.0) + 0.02 * n(r * f * 5.0) + 0.009 * n(r * f * 17.0);
            c = mix(c, mix(haze, haze * vec3(0.42, 0.58, 0.48), 0.16 + k * 0.17), smoothstep(0.004, -0.004, d.y - ridge));
          }
          c = mix(haze, c, smoothstep(-0.01, 0.07, d.y));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky);

    this.water = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), materials.water);
    this.water.position.y = WATER_LEVEL;
    this.water.frustumCulled = false;
    scene.add(this.water);

    this.#buildMotes(scene);
    this.set(0);

    // image-based light from the sky so metal and wet stone have something to reflect
    const pmrem = new THREE.PMREMGenerator(sceneManager.renderer);
    const tmp = new THREE.Scene(); tmp.add(this.sky);
    this.envTarget = pmrem.fromScene(tmp, 0.03, 1, 500);
    scene.environment = this.envTarget.texture;
    scene.environmentIntensity = 0.55;
    scene.add(this.sky);
    pmrem.dispose();
  }

  /** Pollen by day, fireflies by night: wraps around the camera entirely on the GPU. */
  #buildMotes(scene) {
    const N = 260, pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos.set([Math.random() * 40, Math.random() * 14, Math.random() * 40], i * 3); seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    this.motes = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared, uScale: { value: 1 } },
      vertexShader: /* glsl */`
        attribute float seed; uniform float uTime, uNight, uScale; varying float vA;
        void main() {
          vec3 p = position + vec3(sin(uTime * 0.4 + seed * 30.0), sin(uTime * 0.6 + seed * 50.0) * 0.6 - uTime * 0.12 * (1.0 - uNight), cos(uTime * 0.35 + seed * 70.0)) * 1.4;
          vec3 box = vec3(40.0, 14.0, 40.0), o = cameraPosition - vec3(20.0, 6.5, 20.0);
          p = o + mod(p - o, box);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float blink = mix(0.55, 0.5 + 0.5 * sin(uTime * (1.5 + seed * 2.0) + seed * 60.0), uNight);
          vA = blink * smoothstep(20.0, 9.0, -mv.z) * smoothstep(1.0, 3.5, -mv.z);
          gl_PointSize = uScale * (0.05 + 0.05 * seed + 0.05 * uNight) / -mv.z;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uSunColor; uniform float uNight; varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA;
          gl_FragColor = vec4(mix(uSunColor * 0.8, vec3(0.75, 1.5, 0.45), uNight) * a, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.motes.frustumCulled = false;
    scene.add(this.motes);
  }

  /** Blend the palette for a given distance. */
  set(distance) {
    const x = distance / PHASE_LENGTH, i = Math.floor(x), t = smoothstep(1 - BLEND, 1, x - i);
    const a = this.phases[i % this.phases.length], b = this.phases[(i + 1) % this.phases.length];
    const mix = (k) => a[k] + (b[k] - a[k]) * t;
    const { scene, sun, hemi } = this.sm;
    shared.uHaze.value.lerpColors(a.haze, b.haze, t);
    shared.uSkyTop.value.lerpColors(a.sky, b.sky, t);
    shared.uSunColor.value.lerpColors(a.sun, b.sun, t).multiplyScalar(mix('sunI') / 3.2);
    shared.uNight.value = mix('night');
    scene.fog.color.copy(shared.uHaze.value);
    scene.fog.near = mix('near'); scene.fog.far = mix('far');
    sun.color.lerpColors(a.sun, b.sun, t); sun.intensity = mix('sunI');
    hemi.color.lerpColors(a.hemiSky, b.hemiSky, t); hemi.groundColor.lerpColors(a.hemiGround, b.hemiGround, t);
    hemi.intensity = mix('hemiI');
    scene.environmentIntensity = 0.55 * (1 - 0.6 * shared.uNight.value);
  }

  update(dt, focus, distance) {
    shared.uTime.value += dt;
    this.set(distance);
    const cam = this.sm.camera;
    this.sky.position.copy(cam.position);
    this.water.position.x = focus.x; this.water.position.z = focus.z;
    this.motes.material.uniforms.uScale.value = this.sm.renderer.domElement.height;
    this.sm.focusSun(focus);
  }

  dispose() {
    for (const o of [this.sky, this.water, this.motes]) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); }
    this.envTarget.dispose();
  }
}
