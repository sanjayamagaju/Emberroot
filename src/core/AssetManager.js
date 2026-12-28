import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MaterialLibrary } from './Materials.js';

const nextFrame = () => new Promise((r) => { setTimeout(r, 0); });

/** Loads GLB files, builds shared materials, and hands out shared geometry by prop name. */
export class AssetManager {
  constructor() {
    this.loader = new GLTFLoader();
    this.props = new Map(); // prop name -> [{ geometry, material: <material key> }]
  }

  async load(onProgress) {
    onProgress(0.05, 'Carving stone');
    await nextFrame();
    this.materials = new MaterialLibrary();
    onProgress(0.35, 'Growing the jungle');
    const base = import.meta.env.BASE_URL;
    const [kit, runner] = await Promise.all([
      this.loader.loadAsync(`${base}models/temple-kit.glb`),
      this.loader.loadAsync(`${base}models/runner.glb`),
    ]);
    kit.scene.traverse((o) => {
      if (!o.isMesh) return;
      const [prop, material] = o.name.split('__');
      if (!this.props.has(prop)) this.props.set(prop, []);
      this.props.get(prop).push({ geometry: o.geometry, material });
      o.material.dispose();
    });
    this.runner = runner;
    onProgress(0.55, 'Waking the guardians');
    await nextFrame();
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
