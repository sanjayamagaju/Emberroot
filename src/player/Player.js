import * as THREE from 'three';
import { PLAYER } from '../utils/Constants.js';
import { angleDelta, damp } from '../utils/math.js';
import { PlayerAnimation } from './PlayerAnimation.js';

export const PLAYER_STATE = Object.freeze({
  IDLE: 'IDLE', RUNNING: 'RUNNING', JUMPING: 'JUMPING', SLIDING: 'SLIDING',
  TURNING: 'TURNING', STUMBLING: 'STUMBLING', FALLING: 'FALLING', DEAD: 'DEAD',
});

/** The runner: model, path-space position and visual pose. Decisions live in PlayerController. */
export class Player {
  constructor(scene, assets) {
    this.object = new THREE.Group();
    this.assets = assets; this.bodies = new Map(); this.firstPerson = false;
    this.tilt = new THREE.Group(); // leans without disturbing heading
    this.object.add(this.tilt); scene.add(this.object);

    // jade ward bubble, shown while a shield is active
    this.ward = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 3), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color(0x3fe0b0) } },
      vertexShader: 'varying vec3 vN, vV, vP; void main(){ vP = position; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }',
      fragmentShader: `varying vec3 vN, vV, vP; uniform float uTime, uAlpha; uniform vec3 uColor;
        void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
          float bands = 0.5 + 0.5 * sin(vP.y * 16.0 - uTime * 5.0);
          gl_FragColor = vec4(uColor * (f * 0.95 + bands * 0.045) * uAlpha, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.ward.position.y = 0.92; this.ward.visible = false;
    this.object.add(this.ward);

    // soft contact shadow: grounds the runner and shows where a jump will land
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, uniforms: { uA: { value: 0.5 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float uA; void main(){ gl_FragColor = vec4(0.02, 0.03, 0.02, uA * smoothstep(0.5, 0.05, length(vUv - 0.5))); }',
    }));
    this.object.add(this.blob);
  }

  /** Swap in a loaded runner. Each body keeps its own mixer, so switching back is instant. */
  setCharacter(id, scene, outfit) {
    let body = this.bodies.get(id);
    if (!body) {
      body = { model: scene, animation: new PlayerAnimation(scene, this.assets.runnerClips), headBone: scene.getObjectByName('head'), heads: [] };
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const [part, material] = o.name.split('__');
        o.material.dispose(); o.material = this.assets.materials.runner[material];
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        if (part === 'head') body.heads.push([o, o.material]);
      });
      this.bodies.set(id, body);
    }
    if (this.model !== body.model) {
      this.model?.removeFromParent();
      this.model = body.model; this.animation = body.animation; this.body = body;
      this.tilt.add(this.model);
      this.animation.resetLayers(); this.animation.play('Idle', 0);
    }
    const { runner } = this.assets.materials;
    runner.cloth.color.set(outfit.cloth); runner.accent.color.set(outfit.accent);
    this.#applyHead();
  }

  /** Hide the head from the player's own eyes; it still casts a shadow. */
  setFirstPerson(on) { if (on !== this.firstPerson) { this.firstPerson = on; this.#applyHead(); } }
  #applyHead() { for (const [mesh, material] of this.body.heads) mesh.material = this.firstPerson ? this.assets.materials.runner.hidden : material; }

  /** World position between the eyes, following the animation. */
  eye(out) { return this.body.headBone.getWorldPosition(out); }

  reset(s) {
    Object.assign(this, {
      s, prevS: s, x: 0, y: 0, vy: 0, lane: 1, speed: 0, heading: 0, state: PLAYER_STATE.IDLE, stateTime: 0,
      grounded: true, invulnerable: 0, sinceStumble: Infinity, lean: 0, yaw: 0, lateral: 0,
    });
    this.object.visible = true;
    this.animation.resetLayers(); this.animation.play('Idle', 0);
  }

  get height() { return this.state === PLAYER_STATE.SLIDING ? PLAYER.slideHeight : PLAYER.standHeight; }
  get alive() { return this.state !== PLAYER_STATE.DEAD && this.state !== PLAYER_STATE.FALLING; }

  /** Push path-space position into the scene graph. */
  sync(dt, track, time) {
    track.toWorld(this.s, this.x, this.y, this.object.position);
    const target = -this.heading * Math.PI / 2;
    const turn = angleDelta(this.yaw, target);
    this.yaw += turn * (1 - Math.exp(-13 * dt));
    const lean = this.alive ? -this.lateral * 0.009 + turn * -0.26 : 0;
    this.lean = damp(this.lean, lean, 14, dt);
    this.object.rotation.y = this.yaw - this.lateral * 0.011;
    this.tilt.rotation.z = this.lean;
    this.object.visible = this.invulnerable <= 0 || !this.alive || this.ward.visible || Math.sin(time * 38) > -0.45;
    this.blob.visible = this.state !== PLAYER_STATE.FALLING;
    this.blob.position.y = 0.035 - this.y;
    this.blob.scale.setScalar(1 - Math.min(this.y, 2) * 0.22);
    this.blob.material.uniforms.uA.value = 0.55 - Math.min(this.y, 2) * 0.14;
    this.animation.setRunSpeed(this.speed);
    this.animation.update(dt, this.alive ? turn : 0, this.firstPerson && (this.state === PLAYER_STATE.RUNNING || this.state === PLAYER_STATE.TURNING));
    this.model.position.y = this.animation.drop;
  }

  setWard(alpha, dt, time) {
    const u = this.ward.material.uniforms;
    u.uAlpha.value = damp(u.uAlpha.value, alpha, 10, dt); u.uTime.value = time;
    this.ward.visible = u.uAlpha.value > 0.02;
    this.ward.rotation.y = time * 0.6;
  }

  dispose() { for (const b of this.bodies.values()) b.animation.dispose(); this.ward.geometry.dispose(); this.ward.material.dispose(); this.blob.geometry.dispose(); this.blob.material.dispose(); this.object.removeFromParent(); }
}
