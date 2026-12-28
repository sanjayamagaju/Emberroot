import * as THREE from 'three';
import { clamp, damp } from '../utils/math.js';

const ONE_SHOT = new Set(['Jump', 'JumpB', 'Slide', 'SlideB', 'Stumble', 'Crash']);
const LAYERED = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'armR', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR'];
const DODGE_TIME = 0.4, LAND_TIME = 0.26;
const _q = new THREE.Quaternion(), _e = new THREE.Euler();

/**
 * Cross-fades the shared clips, then layers reactive motion on top: side-steps push off the
 * outside leg, landings compress, and the head leads into corners. The layers combine with
 * whichever clip is playing, so a dodge works mid-stride or mid-jump.
 */
export class PlayerAnimation {
  constructor(root, clips) {
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const clip of clips) {
      const a = this.mixer.clipAction(clip);
      if (ONE_SHOT.has(clip.name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      this.actions[clip.name] = a;
    }
    this.bones = LAYERED.map((n) => root.getObjectByName(n));
    this.index = Object.fromEntries(LAYERED.map((n, i) => [n, i]));
    this.base = this.bones.map((b) => b.quaternion.clone());
    this.current = null; this.runTime = 0; this.drop = 0;
    this.resetLayers();
    this.play('Idle', 0);
  }

  resetLayers() { this.dodgeTime = DODGE_TIME; this.dodgeDir = 0; this.dodgeAmount = 0; this.landTime = LAND_TIME; this.landForce = 0; this.look = 0; this.guard = 0; this.lead = 'L'; }

  /**
   * @param {number} [duration] stretch the clip to last this long
   * @param {number} [phase] 0..1 point in the clip to start from
   */
  play(name, fade = 0.12, duration = 0, phase = 0) {
    const next = this.actions[name];
    if (this.current === next && !ONE_SHOT.has(name)) return;
    const prev = this.current;
    next.reset();
    next.time = phase * next.getClip().duration;
    next.timeScale = duration ? next.getClip().duration / duration : 1;
    next.setEffectiveWeight(1).play();
    if (prev && prev !== next) { if (fade) next.crossFadeFrom(prev, fade, false); else prev.stop(); }
    this.current = next;
  }

  /** Lead with whichever leg is swinging forward, so take-offs flow out of the stride. */
  #pickLead() { const t = this.runPhase; this.lead = t > 0.4 && t < 0.9 ? 'L' : 'R'; return this.lead === 'L' ? '' : 'B'; }
  jump(duration) { this.play(`Jump${this.#pickLead()}`, 0.08, duration); }
  slide(duration) { this.play(`Slide${this.#pickLead()}`, 0.09, duration); }
  /** Back to running on the foot that is actually in front. */
  run(fade, from) { const p = from === 'slide' ? 0.16 : 0.02; this.play('Run', fade, 0, this.lead === 'L' ? p : p + 0.5); }
  dodge(dir) { this.dodgeDir = dir; this.dodgeTime = 0; }
  land(force = 1) { this.landTime = 0; this.landForce = force; }

  setRunSpeed(speed) { this.actions.Run.timeScale = 0.78 + speed * 0.026; }
  /** 0..1 position in the run cycle, used to time footsteps. */
  get runPhase() { const a = this.actions.Run; return a.time / a.getClip().duration; }

  /**
   * @param {number} turn remaining corner angle in radians, signed
   * @param {boolean} raiseHands carry the hands higher so they swing through a first-person view
   */
  update(dt, turn = 0, raiseHands = false) {
    this.bones.forEach((b, i) => b.quaternion.copy(this.base[i])); // undo last frame's layers
    this.mixer.update(dt);
    this.bones.forEach((b, i) => this.base[i].copy(b.quaternion));

    this.dodgeTime = Math.min(DODGE_TIME, this.dodgeTime + dt); this.landTime = Math.min(LAND_TIME, this.landTime + dt);
    const u = this.dodgeTime / DODGE_TIME;
    // quick push, softer recovery, with a small counter-lean as the weight settles
    const push = Math.sin(Math.PI * Math.min(1, u) ** 0.62), settle = u > 0.6 ? Math.sin(((u - 0.6) / 0.4) * Math.PI) * 0.16 : 0;
    this.dodgeAmount = damp(this.dodgeAmount, u < 1 ? this.dodgeDir * (push - settle) : 0, 30, dt);
    this.look = damp(this.look, clamp(turn, -1.2, 1.2), 12, dt);
    const d = this.dodgeAmount, a = Math.abs(d), k = this.landForce * Math.sin(Math.PI * (this.landTime / LAND_TIME) ** 0.55), t = this.look;
    if (a > 0.002 || Math.abs(t) > 0.002) {
      this.#add('hips', 0, -0.14 * d, -0.2 * d); this.#add('spine', 0, 0.06 * d, 0.07 * d); this.#add('chest', -0.06 * a, 0.1 * d + 0.12 * t, 0.1 * d);
      this.#add('neck', 0, -0.1 * d + 0.2 * t, 0.06 * d); this.#add('head', 0, -0.16 * d + 0.25 * t, 0.08 * d);
      for (const [S, s] of [['L', -1], ['R', 1]]) {
        const outside = s * d < 0; // the leg that pushes
        this.#add(`leg${S}`, 0, 0, s * a * (outside ? 0.4 : 0.24)); this.#add(`foot${S}`, 0, 0, -s * a * (outside ? 0.22 : 0.1));
        this.#add(`arm${S}`, 0, 0, s * a * (outside ? 0.62 : 0.3));
      }
    }
    if (k > 0.002) {
      this.#add('spine', -0.12 * k); this.#add('chest', -0.08 * k); this.#add('head', 0.12 * k);
      for (const [S, s] of [['L', -1], ['R', 1]]) { this.#add(`leg${S}`, 0.34 * k); this.#add(`shin${S}`, -0.62 * k); this.#add(`foot${S}`, 0.28 * k); this.#add(`arm${S}`, 0, 0, s * 0.22 * k); }
    }
    this.guard = damp(this.guard, raiseHands ? 1 : 0, 10, dt);
    if (this.guard > 0.002) for (const S of ['L', 'R']) this.#add(`arm${S}`, 0.95 * this.guard, 0, (S === 'L' ? 1 : -1) * 0.12 * this.guard);
    this.drop = -0.075 * k - 0.03 * a;
  }
  #add(name, x, y = 0, z = 0) { this.bones[this.index[name]].quaternion.premultiply(_q.setFromEuler(_e.set(x, y, z))); }

  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot()); }
}
