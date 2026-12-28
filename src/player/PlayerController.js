import { HOLE_END, HOLE_START, LANES, LANE_WIDTH, PATH_HALF_WIDTH, PLAYER } from '../utils/Constants.js';
import { airTimeAt } from '../utils/difficulty.js';
import { clamp, damp } from '../utils/math.js';
import { PLAYER_STATE as S } from './Player.js';

const TURN_TIME = 0.26;
const LEFT = 1, RIGHT = 2;

/**
 * Finite state machine for the runner. Consumes input actions, advances the player in
 * path space and reports events ('jump', 'land', 'slide', 'lane', 'turn', 'fall', ...).
 */
export class PlayerController {
  constructor(player, track, emit) {
    this.p = player; this.track = track; this.emit = emit;
    this.reset();
  }

  reset() { this.buffer = null; this.bufferTime = 0; this.turnIntent = 0; this.fallFast = false; }

  #enter(state) { this.p.state = state; this.p.stateTime = 0; }

  begin() { this.#enter(S.RUNNING); this.p.animation.play('Run', 0.25); }

  /** Handle an action immediately if legal, otherwise hold it briefly. */
  input(action) {
    if (!this.p.alive || this.p.state === S.IDLE) return;
    if (action === 'left' || action === 'right') this.#steer(action === 'left' ? -1 : 1);
    else if (!this.#vertical(action)) { this.buffer = action; this.bufferTime = PLAYER.inputBuffer; }
  }

  /** Distance before the platform centre at which left/right starts to mean "turn". */
  #turnWindow() { return Math.max(9, this.p.speed * 0.8); }

  #steer(dir) {
    const p = this.p, j = this.track.junction;
    if (j && (j.exits & (dir < 0 ? LEFT : RIGHT)) && j.centerS - p.s < this.#turnWindow()) {
      this.turnIntent = dir;
      return;
    }
    const lane = clamp(p.lane + dir, 0, 2);
    if (lane === p.lane) return;
    p.previousLane = p.lane; p.lane = lane;
    p.animation.dodge(dir);
    this.emit('lane');
  }

  #vertical(action) {
    const p = this.p;
    if (action === 'jump') {
      if (!p.grounded) return false;
      const air = airTimeAt(p.speed);
      this.gravity = (8 * PLAYER.jumpHeight) / (air * air);
      p.vy = this.gravity * air / 2; p.grounded = false; this.fallFast = false;
      this.#enter(S.JUMPING);
      p.animation.jump(air);
      this.emit('jump');
      return true;
    }
    if (!p.grounded) { // slide in mid-air: drop fast, then slide on landing
      if (!this.fallFast) { this.fallFast = true; p.vy = Math.min(p.vy, -PLAYER.fastFall * 0.35); }
      this.buffer = 'slide'; this.bufferTime = 0.5;
      return true;
    }
    this.#enter(S.SLIDING);
    p.animation.slide(PLAYER.slideTime);
    this.emit('slide');
    return true;
  }

  /** Glancing blow: bounce back to the previous lane. Returns false if it was the second one. */
  stumble() {
    const p = this.p;
    if (p.sinceStumble < PLAYER.stumbleMemory) return false;
    p.sinceStumble = 0; p.speed *= 0.72; p.invulnerable = 0.5;
    if (p.previousLane !== undefined) p.lane = p.previousLane;
    if (p.grounded) { this.#enter(S.STUMBLING); p.animation.play('Stumble', 0.06, PLAYER.stumbleTime); }
    this.emit('stumble');
    return true;
  }

  die() { this.#enter(S.DEAD); this.p.speed = 0; this.p.animation.play('Crash', 0.05); }

  /** Ward saved us from a pit: spring back up. */
  rescue() {
    const p = this.p;
    p.y = 0.05; p.grounded = false; this.gravity ??= 30; p.vy = this.gravity * 0.34; this.fallFast = false;
    this.#enter(S.JUMPING); p.animation.jump(0.7); p.invulnerable = PLAYER.invulnerableTime;
  }

  /** @param {{targetSpeed:number, hovering:boolean, autoTurn:boolean}} mods */
  update(dt, mods) {
    const p = this.p;
    p.stateTime += dt; p.sinceStumble += dt;
    p.invulnerable = Math.max(0, p.invulnerable - dt);
    if (p.state === S.DEAD || p.state === S.IDLE) { p.prevS = p.s; p.lateral = 0; return; }
    if (p.state === S.FALLING) {
      p.vy -= 26 * dt; p.y += p.vy * dt; p.prevS = p.s; p.speed = damp(p.speed, 3, 3, dt); p.s += p.speed * dt * 0.5;
      return;
    }

    const rate = p.speed < mods.targetSpeed ? PLAYER.acceleration : PLAYER.acceleration * 2;
    p.speed += clamp(mods.targetSpeed - p.speed, -rate * dt, rate * dt);
    p.prevS = p.s; p.s += p.speed * dt;

    const oldX = p.x;
    p.x = damp(p.x, LANES[p.lane], PLAYER.laneSmoothing, dt);
    p.lateral = (p.x - oldX) / Math.max(dt, 1e-4);

    this.#updateVertical(dt, mods);
    if (p.alive) this.#updateTurn(mods);

    if (this.bufferTime > 0) {
      this.bufferTime -= dt;
      const action = this.buffer;
      if (p.grounded && action) { this.buffer = null; this.bufferTime = 0; this.#vertical(action); }
    }
    if ((p.state === S.SLIDING && p.stateTime > PLAYER.slideTime) || (p.state === S.TURNING && p.stateTime > TURN_TIME)
      || (p.state === S.STUMBLING && p.stateTime > PLAYER.stumbleTime)) this.#run();
  }

  #run() { const from = this.p.state === S.SLIDING ? 'slide' : 'jump'; this.#enter(S.RUNNING); this.p.animation.run(0.12, from); }

  #updateVertical(dt, mods) {
    const p = this.p;
    if (!p.grounded) {
      p.vy -= (this.gravity + (this.fallFast ? PLAYER.fastFall * 2 : 0)) * dt;
      p.y += p.vy * dt;
      if (p.y > 0) return;
      if (this.#unsupported(mods)) { this.fall(); return; }
      p.animation.land(Math.min(1.3, -p.vy / 11));
      p.y = 0; p.vy = 0; p.grounded = true;
      this.emit('land');
      if (p.state === S.JUMPING) this.#run();
    } else if (this.#unsupported(mods)) this.fall();
  }

  #unsupported(mods) { return !mods.hovering && this.p.invulnerable <= 0 && this.overHole(); }

  /** True when there is no floor under the runner's feet, with a little edge forgiveness. */
  overHole() {
    const p = this.p, { mask, local } = this.track.floorAt(p.s);
    if (!mask || local < HOLE_START + 0.35 || local > HOLE_END - 0.35) return false;
    const lane = clamp(Math.round(p.x / LANE_WIDTH) + 1, 0, 2);
    return ((mask >> lane) & 1) === 1;
  }

  fall() {
    if (this.emit('fall') === 'rescued') return;
    this.p.grounded = false; this.p.vy = -1.5; this.#enter(S.FALLING); this.p.animation.play('Fall', 0.12);
  }

  #updateTurn(mods) {
    const p = this.p, j = this.track.junction;
    if (!j) { this.turnIntent = 0; return; }
    const past = p.s - j.centerS;
    if (past < 0) return;
    const pick = () => (j.exits === LEFT ? -1 : j.exits === RIGHT ? 1 : p.lane === 0 ? -1 : 1);
    if (!this.turnIntent && mods.autoTurn) this.turnIntent = pick();
    if (this.turnIntent) { this.#turn(this.turnIntent, past); return; }
    if (past > PATH_HALF_WIDTH - 0.75) {
      // missed the corner
      if (this.emit('missedTurn') === 'rescued') this.#turn(pick(), past);
    }
  }

  /** Rotate path space by 90 degrees about the platform centre, keeping world position. */
  #turn(dir, past) {
    const p = this.p, x = p.x;
    const start = this.track.takeBranch(dir < 0 ? 'left' : 'right');
    p.heading += dir;
    p.s = start - PATH_HALF_WIDTH + x * dir;
    p.prevS = p.s;
    p.x = -past * dir;
    p.lane = clamp(Math.round(p.x / LANE_WIDTH) + 1, 0, 2);
    p.previousLane = p.lane;
    this.turnIntent = 0;
    if (p.grounded && p.state !== S.SLIDING) { this.#enter(S.TURNING); p.animation.play('Run', 0.1); }
    this.emit('turn');
  }
}
