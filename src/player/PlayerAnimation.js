import * as THREE from 'three';

const ONE_SHOT = new Set(['Jump', 'Slide', 'Stumble', 'Crash']);

/** Cross-fades the clips baked into runner.glb. */
export class PlayerAnimation {
  constructor(root, clips) {
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const clip of clips) {
      const a = this.mixer.clipAction(clip);
      if (ONE_SHOT.has(clip.name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.actions[clip.name] = a;
    }
    this.current = null;
    this.play('Idle', 0);
  }

  /** @param {number} [duration] stretch the clip to last this long */
  play(name, fade = 0.12, duration = 0) {
    const next = this.actions[name];
    if (this.current === next && !ONE_SHOT.has(name)) return;
    const prev = this.current;
    next.reset();
    next.timeScale = duration ? next.getClip().duration / duration : 1;
    next.setEffectiveWeight(1).play();
    if (prev && prev !== next) { if (fade) next.crossFadeFrom(prev, fade, false); else prev.stop(); }
    this.current = next;
  }

  setRunSpeed(speed) { this.actions.Run.timeScale = 0.72 + speed * 0.028; }
  /** 0..1 position in the run cycle, used to time footsteps. */
  get runPhase() { const a = this.actions.Run; return a.time / a.getClip().duration; }
  update(dt) { this.mixer.update(dt); }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }
}
