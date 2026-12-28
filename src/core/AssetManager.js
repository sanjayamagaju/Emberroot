import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MaterialLibrary } from './Materials.js';

const nextFrame = () => new Promise((r) => { setTimeout(r, 0); });

/** Loads GLB files, builds shared materials, and hands out shared geometry by prop name. */
export class AssetManager {
  constructor() {
    this.loader = new GLTFLoader();
    this.props = new Map(); // prop name -> [{ geometry, material: <material key> }]
  }

  /** @param {string} firstRunner character to have ready when loading ends */
  async load(onProgress, firstRunner) {
    onProgress(0.05, 'Carving stone');
    await nextFrame();
    this.materials = new MaterialLibrary();
    onProgress(0.35, 'Growing the jungle');
    const base = import.meta.env.BASE_URL;
    this.runners = new Map(); // character id -> promise of its scene
    const [kit, clips] = await Promise.all([
      this.loader.loadAsync(`${base}models/temple-kit.glb`),
      this.loader.loadAsync(`${base}models/runner-clips.glb`),
      this.loadRunner(firstRunner),
    ]);
    kit.scene.traverse((o) => {
      if (!o.isMesh) return;
      const [prop, material] = o.name.split('__');
      if (!this.props.has(prop)) this.props.set(prop, []);
      this.props.get(prop).push({ geometry: o.geometry, material });
      o.material.dispose();
    });
    this.runnerClips = clips.animations;
    onProgress(0.55, 'Waking the guardians');
    await nextFrame();
  }

  /** Resolves to the character's scene. Downloads once; a failed download can be retried. */
  loadRunner(id) {
    if (!this.runners.has(id)) {
      const p = this.loader.loadAsync(`${import.meta.env.BASE_URL}models/runner-${id}.glb`).then((g) => g.scene);
      p.catch(() => this.runners.delete(id));
      this.runners.set(id, p);
    }
    return this.runners.get(id);
  }

  /** Parts of a prop as [{ geometry, material }] with real materials. */
  parts(name) {
    const parts = this.props.get(name);
    if (!parts) throw new Error(`Unknown prop: ${name}`);
    return parts.map((p) => ({ geometry: p.geometry, key: p.material, material: this.materials[p.material] }));
  }

  dispose() {
    for (const parts of this.props.values()) parts.forEach((p) => p.geometry.dispose());
    this.materials.dispose();
  }
}
