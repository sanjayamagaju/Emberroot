import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SUN_DIR } from '../utils/Constants.js';

/** Ordered from cheapest to richest. `auto` walks along this list at runtime. */
export const QUALITY = [
  { name: 'low', pixelRatio: 0.8, shadows: 0, samples: 0, bloom: false, detail: 0, particles: 0.4, lights: 0 },
  { name: 'medium', pixelRatio: 1.1, shadows: 1024, samples: 2, bloom: false, detail: 1, particles: 0.7, lights: 0 },
  { name: 'high', pixelRatio: 1.75, shadows: 2048, samples: 4, bloom: true, detail: 2, particles: 1, lights: 2 },
];
export const isMobile = () => matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);

/** Owns renderer, scene, camera, lights, post-processing and quality scaling. */
export class SceneManager {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xc9b98a, 22, 125);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 460);

    this.hemi = new THREE.HemisphereLight(0xbfd8dc, 0x46532c, 1.1);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.12);
    this.sun = new THREE.DirectionalLight(0xffd79a, 3.2);
    this.sunDir = new THREE.Vector3(...SUN_DIR).normalize();
    this.sun.shadow.camera = new THREE.OrthographicCamera(-26, 26, 26, -26, 1, 110);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.hemi, this.ambient, this.sun, this.sun.target);

    // two roaming point lights are assigned to the nearest flames
    this.fireLights = [0, 1].map(() => {
      const l = new THREE.PointLight(0xff8a3c, 0, 16, 1.8);
      this.scene.add(l); return l;
    });

    this.auto = true;
    this.level = isMobile() ? 1 : 2;
    this.scale = 1;
    this.samples = { time: 0, frames: 0, slow: 0 };
    this.onQuality = null;
    this.applyQuality();
    this.onResize = () => this.resize();
    addEventListener('resize', this.onResize);
  }

  get quality() { return QUALITY[this.level]; }

  setQuality(name) {
    this.auto = name === 'auto';
    this.level = this.auto ? (this.bestLevel ?? (isMobile() ? 1 : 2)) : QUALITY.findIndex((q) => q.name === name);
    this.scale = 1;
    this.applyQuality();
  }

  applyQuality() {
    const q = this.quality;
    this.sun.castShadow = q.shadows > 0;
    if (q.shadows && this.sun.shadow.mapSize.x !== q.shadows) {
      this.sun.shadow.mapSize.set(q.shadows, q.shadows);
      this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    }
    this.fireLights.forEach((l, i) => { l.visible = i < q.lights; });
    if (this.composer?.samples !== q.samples) this.#buildComposer(q.samples);
    this.bloom.enabled = q.bloom;
    this.resize();
    this.onQuality?.(q);
  }

  /** Every tier renders through HDR so fog, haze and tone mapping look identical. */
  #buildComposer(samples) {
    this.composer?.dispose(); this.bloom?.dispose();
    const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.samples = samples;
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const pr = Math.min(devicePixelRatio || 1, this.quality.pixelRatio) * this.scale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Time real frames on this GPU and choose the richest tier that fits a 60 fps budget.
   * Reading a pixel back forces the GPU to finish, so the timing is honest.
   */
  calibrate(budget = 13) {
    const gl = this.renderer.getContext(), px = new Uint8Array(4);
    const finish = () => { this.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    const { auto, level } = this;
    this.level = isMobile() ? 1 : 2; this.scale = 1;
    for (;; this.level--) {
      this.applyQuality();
      finish(); finish(); // first frames include shader compilation
      const t = performance.now();
      for (let i = 0; i < 4; i++) finish();
      this.frameCost = (performance.now() - t) / 4;
      if (this.frameCost < budget || this.level === 0) break;
    }
    this.bestLevel = this.level;
    if (!auto) { this.level = level; this.applyQuality(); }
  }

  /** Lower resolution, then features, when frames run long. Only ever steps down mid-run. */
  adapt(rawDt) {
    if (!this.auto || rawDt > 0.25) return;
    const s = this.samples;
    s.time += rawDt; s.frames++;
    if (s.time < 1.5) return;
    const avg = s.time / s.frames;
    s.time = 0; s.frames = 0;
    s.slow = avg > 1 / 50 ? s.slow + 1 : 0;
    if (s.slow < 2) return;
    s.slow = 0;
    if (this.scale > 0.75) { this.scale -= 0.15; this.resize(); }
    else if (this.level > 0) { this.level--; this.scale = 1; this.applyQuality(); }
  }

  /** Keep the shadow frustum around the focus point, snapped to texels to stop shimmer. */
  focusSun(point) {
    const texel = 52 / (this.quality.shadows || 1024);
    const t = this.sun.target.position;
    t.set(Math.round(point.x / texel) * texel, 0, Math.round(point.z / texel) * texel);
    this.sun.position.copy(t).addScaledVector(this.sunDir, 55);
  }

  render() {
    this.renderer.info.reset();
    this.composer.render();
  }

  dispose() {
    removeEventListener('resize', this.onResize);
    this.composer.dispose(); this.bloom.dispose();
    this.sun.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
