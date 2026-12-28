import * as THREE from 'three';
import { angleDelta, clamp, damp, lerp, smoothstep } from '../utils/math.js';

const _anchor = new THREE.Vector3(), _want = new THREE.Vector3(), _look = new THREE.Vector3();
const _eye = new THREE.Vector3(), _gaze = new THREE.Vector3();
const LOOK_LOW = -0.2, LOOK_HIGH = 0.75; // how far the menu view tilts, in radians
const _pos = new THREE.Vector3(), _aim = new THREE.Vector3();

/** Chase camera and first-person view, with a menu orbit, speed FOV and trauma-based shake. */
export class CameraController {
  constructor(camera) {
    this.camera = camera; this.shakeEnabled = true;
    this.firstPerson = false; // the player's chosen view
    this.closeUp = false; this.close = 0; // tighter menu framing while choosing a runner
    this.offset = new THREE.Vector3();
    this.held = false; // the player is dragging the menu view
    this.menuAngle = 0;
    this.reset();
  }
  reset() { this.orbit = 0; this.tilt = 0; this.spin = 0; this.yaw = 0; this.y = 0; this.trauma = 0; this.blend = 0; this.time = 0; this.offset.set(0, 0, 0); this.fov = 62; this.drop = 0; this.fp = 0; this.eyeY = 1.6; this.roll = 0; this.pitch = 0; }
  /** Turn the menu view. Angles in radians; any number of full turns is fine. */
  look(yaw, tilt) { this.orbit += yaw; this.tilt = clamp(this.tilt + tilt, LOOK_LOW, LOOK_HIGH); }
  /** Hold the view while dragging, then let it coast at `spin` radians per second. */
  hold() { this.held = true; this.spin = 0; }
  release(spin = 0) { this.held = false; this.spin = clamp(spin, -5, 5); }
  shake(amount) { if (this.shakeEnabled) this.trauma = Math.min(1, this.trauma + amount); }

  /** @param {boolean} following false in the menu, true during a run */
  update(dt, player, track, following, boost = 0) {
    this.time += dt;
    const cam = this.camera, portrait = clamp(1.25 - cam.aspect, 0, 0.8);
    this.blend = clamp(this.blend + (following ? dt / 1.1 : -dt), 0, 1);
    const k = smoothstep(0, 1, this.blend);

    // stay a little inside the lane the runner is in
    const seg = track.segmentAt(player.s);
    _want.copy(seg.right).multiplyScalar(-player.x * 0.28);
    this.offset.lerp(_want, 1 - Math.exp(-9 * dt));
    _anchor.copy(player.object.position).add(this.offset);
    const falling = player.state === 'FALLING';
    this.y = damp(this.y, falling ? Math.max(player.y, -2.5) : player.y * 0.55, falling ? 4 : 9, dt);
    _anchor.y = this.y;

    this.yaw += angleDelta(this.yaw, -player.heading * Math.PI / 2) * (1 - Math.exp(-7.5 * dt));
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const dead = player.state === 'DEAD' || falling;
    this.drop = damp(this.drop, dead ? 1 : 0, 2.5, dt);
    const back = 5.1 + portrait * 1.9 + boost * 0.9 - this.drop * 0.9, up = 3.05 + portrait * 1.1 + this.drop * 0.5;
    _pos.set(_anchor.x - fx * back, _anchor.y + up, _anchor.z - fz * back);
    _look.set(_anchor.x + fx * lerp(6.5, 0.5, this.drop), _anchor.y + lerp(1.25, 0.7, this.drop), _anchor.z + fz * lerp(6.5, 0.5, this.drop));

    this.close = damp(this.close, this.closeUp ? 1 : 0, 5, dt);
    if (k < 1) { // menu: the player can turn all the way round the runner, who stays framed beside the title
      if (!following) {
        if (!this.held) { this.orbit += this.spin * dt; this.spin = damp(this.spin, 0, 3.5, dt); }
        this.menuAngle = 0.62 + Math.sin(this.time * 0.16) * 0.2 + this.orbit;
      }
      const a = this.menuAngle, d = lerp(3.3 + portrait * 1.4, 2.35 + portrait * 1.5, this.close);
      const side = cam.aspect > 1 ? lerp(1.05, 0.78, this.close) : 0;
      // orbit around the runner, holding them in frame until the camera is nearly behind
      const angle = a + angleDelta(a, Math.PI) * k, radius = lerp(d * Math.cos(this.tilt), back, k); // shortest way round to the chase view
      const height = lerp(1.35 + Math.sin(this.time * 0.23) * 0.08 + d * Math.sin(this.tilt), up, k);
      _aim.set(_anchor.x + Math.cos(a) * side * (1 - k), cam.aspect > 1 ? 1.12 : 0.62, _anchor.z + Math.sin(a) * side * (1 - k));
      _pos.set(_anchor.x + Math.sin(angle) * radius, _anchor.y + height, _anchor.z - Math.cos(angle) * radius);
      _look.lerpVectors(_aim, _look, k ** 3);
    }
    cam.position.copy(_pos);
    cam.lookAt(_look);

    // first person: ride the head bone, but steady it so the stride reads as a bob, not a jolt.
    // Pull back outside again when the run ends, so the player sees what happened.
    const wantFp = this.firstPerson && following && !dead && this.blend > 0.35 ? 1 : 0;
    this.fp = clamp(this.fp + (wantFp ? dt : -dt) / 0.4, 0, 1);
    const f = smoothstep(0, 1, this.fp);
    player.setFirstPerson(f > 0.45);
    if (f > 0) {
      const sliding = player.state === 'SLIDING';
      player.eye(_eye);
      this.eyeY = damp(this.eyeY, _eye.y - player.object.position.y, 16, dt);
      const ahead = sliding ? 0.05 : 0.04, eyeY = Math.max(0.42, this.eyeY + 0.09);
      const px = player.object.position.x, pz = player.object.position.z, sway = (_eye.x - px) * -fz + (_eye.z - pz) * fx; // sideways part of the head's motion
      const reach = Math.min(0.34, Math.max(-0.25, (_eye.x - px) * fx + (_eye.z - pz) * fz)) + ahead;
      _eye.set(px + fx * reach + -fz * sway * 0.35, player.object.position.y + eyeY, pz + fz * reach + fx * sway * 0.35);
      this.pitch = damp(this.pitch, sliding ? 0.05 : player.grounded ? -0.17 : -0.26, 9, dt);
      this.roll = damp(this.roll, clamp(-player.lateral * 0.0075, -0.12, 0.12) - angleDelta(this.yaw, -player.heading * Math.PI / 2) * -0.1, 10, dt);
      _gaze.set(_eye.x + fx, _eye.y + this.pitch, _eye.z + fz);
      cam.position.lerpVectors(_pos, _eye, f);
      _look.lerp(_gaze, f ** 0.5);
      cam.lookAt(_look);
      cam.rotateZ(this.roll * f);
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    if (this.trauma > 0) {
      const s = this.trauma ** 2, t = this.time * 31;
      cam.position.x += Math.sin(t * 1.13) * s * 0.28; cam.position.y += Math.sin(t * 1.57 + 2) * s * 0.24;
      cam.rotation.z += Math.sin(t * 0.91 + 4) * s * 0.045;
    }
    const fov = lerp(lerp(46, 40, this.close), 60 + portrait * 12 + f * (12 - portrait * 4) + clamp((player.speed - 11) * 0.42, 0, 6) + boost * 11, k);
    this.fov = damp(this.fov, fov, 5, dt);
    const near = f > 0.45 ? 0.05 : 0.1;
    if (Math.abs(cam.fov - this.fov) > 0.01 || cam.near !== near) { cam.fov = this.fov; cam.near = near; cam.updateProjectionMatrix(); }
  }
}
