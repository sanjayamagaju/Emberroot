/**
 * Builds the game's original GLB assets:
 *   public/models/temple-kit.glb   props, plants, obstacles, collectibles
 *   public/models/runner-<id>.glb  skinned player characters
 *   public/models/runner-clips.glb animation clips shared by all of them
 * Run with `npm run models`. Output is committed, so this is only needed after edits.
 */
import { writeFile, mkdir } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildKit } from './kit.mjs';
import { buildClips } from './clips.mjs';
import { CHARACTER_IDS, buildClipRig, buildRunner } from './runner.mjs';

// GLTFExporter expects the browser FileReader.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); }); }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`; this.onloadend?.();
    });
  }
};

async function save(name, scene, animations = []) {
  scene.updateMatrixWorld(true);
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true, animations, onlyVisible: false });
  const url = new URL(`../public/models/${name}`, import.meta.url);
  await writeFile(url, Buffer.from(glb));
  let tris = 0;
  scene.traverse((o) => { if (o.isMesh) tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  console.log(`${name}: ${(glb.byteLength / 1024).toFixed(0)} KB, ${tris} triangles, ${animations.length} clips`);
}

await mkdir(new URL('../public/models/', import.meta.url), { recursive: true });
const kit = buildKit();
kit.children.forEach((g) => {
  let t = 0; g.children.forEach((m) => { t += m.geometry.index.count / 3; });
  console.log(`  ${g.name.padEnd(16)} ${t} tris  [${g.children.map((m) => m.name.split('__')[1])}]`);
});
await save('temple-kit.glb', kit);
for (const id of CHARACTER_IDS) await save(`runner-${id}.glb`, buildRunner(id));
await save('runner-clips.glb', buildClipRig(), buildClips());
