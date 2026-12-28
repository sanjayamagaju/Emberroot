import './shaderPatches.js';
import * as THREE from 'three';
import { AssetManager } from './AssetManager.js';
import { GameLoop } from './GameLoop.js';
import { SceneManager, isMobile } from './SceneManager.js';
import { StateManager } from './StateManager.js';
import { shared } from './Materials.js';
import { CameraController } from '../camera/CameraController.js';
import { CoinManager } from '../collectibles/CoinManager.js';
import { PowerUpManager } from '../collectibles/PowerUpManager.js';
import { FlameSystem } from '../effects/FlameSystem.js';
import { Effects, ParticleSystem } from '../effects/ParticleSystem.js';
import { EnvironmentManager } from '../environment/EnvironmentManager.js';
import { SceneryBuilder } from '../environment/SceneryBuilder.js';
import { TrackGenerator } from '../environment/TrackGenerator.js';
import { ObstacleManager } from '../obstacles/ObstacleManager.js';
import { CHARACTERS, CHARACTER_IDS } from '../player/Characters.js';
import { Player, PLAYER_STATE } from '../player/Player.js';
import { PlayerController } from '../player/PlayerController.js';
import { AudioManager } from '../systems/AudioManager.js';
import { CollisionSystem } from '../systems/CollisionSystem.js';
import { InputManager } from '../systems/InputManager.js';
import { SaveData } from '../systems/SaveData.js';
import { ScoreSystem } from '../systems/ScoreSystem.js';
import { UIManager } from '../ui/UIManager.js';
import { BOOST_SPEED_FACTOR, PLAYER, POWERUPS, STATES, WATER_LEVEL } from '../utils/Constants.js';
import { difficultyAt, speedAt } from '../utils/difficulty.js';

const _from = new THREE.Vector3(), _to = new THREE.Vector3(), _v = new THREE.Vector3();
const REACH = 0.95; // chest height used for pickups
const HINT_RUNS = 3;
const KEY_TURN = 0.12; // radians the menu view turns per arrow key press
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Wires the systems together and owns the flow between game states. */
export class Game {
  constructor(container, uiRoot) {
    this.container = container;
    this.states = new StateManager();
    this.save = new SaveData();
    this.ui = new UIManager(uiRoot, this.save, {
      onPlay: () => this.play(), onReplay: () => this.restart(), onRestart: () => this.restart(), onMenu: () => this.toMenu(),
      onPause: () => this.pause(), onResume: () => this.resume(),
      onMute: () => { this.audio.setMuted(!this.save.data.muted); this.ui.setMuted(this.save.data.muted); },
      onSettings: () => this.ui.settings.show(),
      onRunner: () => { this.ui.menu.hide(); this.ui.picker.show(); this.camera.closeUp = true; },
      onRunnerClose: () => this.closePicker(), onRunnerChange: () => this.applyRunner(),
      onView: () => this.toggleView(),
      onSettingsClose: () => { this.ui.settings.hide(); (this.ui.pause.isOpen ? this.ui.pause : this.ui.menu).show(); },
      onSettingChange: (k, v) => this.applySetting(k, v),
      onClick: () => { this.audio.unlock(); this.audio.play('click'); },
    });
    this.audio = new AudioManager(this.save);
    this.time = 0; // advances only while playing; drives moving obstacles
  }

  // --- loading ---------------------------------------------------------------
  async init() {
    this.sm = new SceneManager(this.container);
    this.assets = new AssetManager();
    await this.assets.load((f, label) => this.ui.progress(f, label), this.save.data.runner.id);
    const { scene } = this.sm;

    this.env = new EnvironmentManager(this.sm, this.assets.materials);
    this.builder = new SceneryBuilder(this.assets);
    for (const f of this.builder.build()) { this.ui.progress(0.55 + f * 0.35, 'Laying the causeway'); await pause(0); }

    this.flames = new FlameSystem(scene);
    this.particles = new ParticleSystem(scene);
    this.fx = new Effects(this.particles);
    this.obstacles = new ObstacleManager(this.assets, this.flames);
    this.coins = new CoinManager(scene, this.assets);
    this.powers = new PowerUpManager(this.assets);
    const contents = [this.obstacles, this.coins, this.powers];
    this.track = new TrackGenerator(scene, this.builder, this.flames, {
      spawn: (seg, plan) => contents.forEach((m) => m.spawn(seg, plan)),
      clear: (seg) => contents.forEach((m) => m.clear(seg)),
    });
    this.track.prewarm();

    this.player = new Player(scene, this.assets);
    await this.applyRunner();
    this.player.reset(0);
    this.controller = new PlayerController(this.player, this.track, (e) => this.#onPlayerEvent(e));
    this.camera = new CameraController(this.sm.camera);
    this.camera.shakeEnabled = this.save.data.settings.shake;
    this.camera.firstPerson = this.save.data.settings.view === 'first';
    this.collisions = new CollisionSystem();
    this.score = new ScoreSystem(this.save);
    this.input = new InputManager(this.container, (a) => this.#onAction(a), (...look) => this.#onLook(...look));

    this.sm.onQuality = (q) => { this.track.detail = q.detail; this.particles.amount = q.particles; };
    this.sm.setQuality(this.save.data.settings.quality);
    this.#prepare();
    this.ui.progress(0.95, 'Lighting the torches');
    await pause(0);
    this.#warmUp();
    this.sm.calibrate();

    document.addEventListener('visibilitychange', () => { this.audio.setHidden(document.hidden); if (document.hidden) this.pause(); });
    addEventListener('blur', () => this.pause());
    this.states.set(STATES.MENU);
    this.ui.progress(1);
    this.ui.ready();
    this.ui.menu.setBest(this.save.data.highScore);
    this.ui.menu.show();
    this.loop = new GameLoop((dt, raw) => this.#frame(dt, raw));
    this.loop.start();
    this.#fetchRunners();
  }

  /** Quietly download the other runners, one at a time, so choosing one is instant. */
  async #fetchRunners() { for (const id of CHARACTER_IDS) { try { await this.assets.loadRunner(id); } catch { /* retried when chosen */ } } }

  /** Render one of everything so shaders compile and buffers upload before play starts. */
  #warmUp() {
    const g = this.track.warmGroup();
    for (const pool of Object.values(this.obstacles.pools)) g.add(pool.free[0].object);
    for (const pool of Object.values(this.powers.pools)) g.add(pool.free[0].object);
    const culled = [];
    g.traverse((o) => { if (o.isMesh) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } });
    this.sm.scene.add(g);
    this.camera.update(0, this.player, this.track, false);
    this.fx.relic(this.player.object.position, 0xffffff); this.particles.update(0, 800);
    this.sm.render();
    this.player.setFirstPerson(true); this.sm.render(); this.player.setFirstPerson(false);
    this.particles.clear();
    culled.forEach(([o, f]) => { o.frustumCulled = f; });
    g.removeFromParent(); g.clear();
  }

  // --- state transitions -------------------------------------------------------
  /** Fresh path, runner at the start line. */
  #prepare() {
    this.track.reset((Math.random() * 2 ** 32) >>> 0);
    this.player.reset(0); this.controller.reset(); this.camera.reset(); this.score.reset(); this.powers.reset(); this.particles.clear();
    this.time = 0; this.milestone = 1000; this.overTimer = 0; this.stepPhase = 0; this.count = 0;
    this.player.sync(0, this.track, 0);
  }

  play() {
    if (!this.states.set(STATES.PLAYING)) return;
    this.audio.unlock(); this.audio.setMode('run');
    this.ui.hideAll(); this.ui.hud.show({ focus: false });
    document.activeElement?.blur();
    this.input.enabled = true;
    this.controller.begin();
    this.hintTime = this.save.data.runs < HINT_RUNS ? 6.5 : 0;
    if (this.hintTime) {
      this.ui.hud.hint(isMobile() ? '<span>Swipe left or right to change lane</span><span>Swipe up to jump</span><span>Swipe down to slide</span>'
        : '<span><kbd>&larr;</kbd><kbd>&rarr;</kbd> change lane</span><span><kbd>&uarr;</kbd> jump</span><span><kbd>&darr;</kbd> slide</span><span><kbd>C</kbd> change view</span>');
    } else this.ui.hud.hint('');
  }

  restart() {
    if (this.states.is(STATES.PLAYING)) return;
    this.#prepare();
    this.camera.blend = 1; // skip the opening camera move
    this.play();
  }

  pause() {
    if (!this.states.set(STATES.PAUSED)) return;
    this.input.enabled = false; this.count = 0;
    this.audio.setMode('paused');
    this.ui.pause.show();
  }

  /** Short count so the player can find their footing again. */
  resume() {
    if (!this.states.is(STATES.PAUSED) || this.count > 0) return;
    this.ui.pause.hide(); document.activeElement?.blur();
    this.count = 3; this.countTime = 0;
  }
  #tickResume(raw) {
    if (!this.count) return;
    if (this.countTime === 0) { this.ui.countdown(this.count); this.audio.play('count', this.count === 1); }
    this.countTime += raw;
    if (this.countTime < 0.5) return;
    this.countTime = 0;
    if (--this.count) return;
    this.states.set(STATES.PLAYING);
    this.audio.setMode('run');
    this.input.enabled = true;
  }

  toMenu() {
    if (!this.states.set(STATES.MENU)) return;
    this.input.enabled = false;
    this.#prepare();
    this.audio.setMode('menu');
    this.ui.hideAll(); this.ui.menu.setBest(this.save.data.highScore); this.ui.menu.show();
  }

  #gameOver(cause) {
    if (!this.states.set(STATES.GAME_OVER)) return;
    this.input.enabled = false;
    this.audio.setMode('over');
    this.summary = this.score.finish(); this.cause = cause; this.overTimer = 1.25;
    if (this.summary.isRecord && this.summary.score > 0) this.audio.play('record');
    this.ui.hud.hide();
  }

  /** Show the saved runner and outfit. The latest choice wins if downloads finish out of order. */
  async applyRunner() {
    const { runner } = this.save.data, { id } = runner;
    try {
      const scene = await this.assets.loadRunner(id);
      if (runner.id !== id) return;
      this.player.setCharacter(id, scene, CHARACTERS[id].outfits[runner.outfits[id]]);
      this.shownRunner = id; this.ui.picker.message('');
    } catch (e) {
      if (!this.shownRunner) throw e; // nothing to fall back to: let the loading screen report it
      if (runner.id !== id) return;
      runner.id = this.shownRunner; this.ui.picker.sync();
      this.ui.picker.message(`${CHARACTERS[id].name} could not be loaded. Check your connection and try again.`);
    }
    this.save.save();
  }
  closePicker() { this.ui.picker.hide(); this.camera.closeUp = false; this.ui.menu.setRunner(CHARACTERS[this.save.data.runner.id].name); this.ui.menu.show(); }

  toggleView() {
    const { settings } = this.save.data;
    settings.view = settings.view === 'first' ? 'third' : 'first';
    this.save.save(); this.ui.settings.sync(); this.applySetting('view', settings.view);
    if (this.states.is(STATES.PLAYING)) document.activeElement?.blur(); // keep Space for jumping
  }

  applySetting(key, value) {
    if (key === 'quality') this.sm.setQuality(value);
    else if (key === 'shake') this.camera.shakeEnabled = value;
    else if (key === 'view') this.camera.firstPerson = value === 'first';
    else { this.audio.unlock(); this.audio.applyVolumes(); }
  }

  // --- events --------------------------------------------------------------------
  #onAction(action) {
    if (action === 'view') { if (this.states.is(STATES.PLAYING)) this.toggleView(); return; }
    if (action === 'pause') {
      if (this.ui.picker.isOpen) { this.closePicker(); return; }
      if (this.ui.settings.isOpen) { this.ui.settings.hide(); (this.ui.pause.isOpen ? this.ui.pause : this.ui.menu).show(); return; }
      if (this.states.is(STATES.PLAYING)) this.pause(); else this.resume();
      return;
    }
    if (this.states.is(STATES.PLAYING)) this.controller.input(action);
  }

  /** Turn the main screen's view. A drag across the short side of the screen is about half a turn. */
  #onLook(phase, dx, dy) {
    if (phase === 'end') { this.camera.release(dx * this.#lookScale); return; }
    if (!this.states.is(STATES.MENU) || this.ui.settings.isOpen) return;
    if (phase === 'start') { this.camera.hold(); return; }
    if (phase === 'key') this.camera.look(dx * KEY_TURN, dy * KEY_TURN); else this.camera.look(dx * this.#lookScale, dy * this.#lookScale);
    this.ui.menu.looked();
  }
  get #lookScale() { return Math.PI / Math.min(innerWidth, innerHeight, 900); }

  #onPlayerEvent(e) {
    const pos = this.player.object.position;
    switch (e) {
      case 'land': this.fx.dust(pos, 9, 1.5); this.audio.play('land'); break;
      case 'stumble': this.camera.shake(0.55); this.fx.dust(pos, 10, 1.6); this.audio.play('stumble'); break;
      case 'fall':
        if (this.#spendWard()) { this.controller.rescue(); return 'rescued'; }
        this.audio.play('fall'); break;
      case 'missedTurn':
        if (this.#spendWard()) return 'rescued';
        this.#crash('The guardian caught you'); break;
      default: this.audio.play(e);
    }
    return undefined;
  }

  /** Use up the jade ward, if there is one. */
  #spendWard() {
    if (!this.powers.has('shield')) return false;
    this.powers.end('shield');
    this.player.invulnerable = PLAYER.invulnerableTime;
    this.fx.ward(this.player.object.position); this.audio.play('ward'); this.camera.shake(0.4);
    return true;
  }

  #crash(cause) {
    this.controller.die();
    this.fx.smash(this.player.object.position); this.audio.play('crash'); this.camera.shake(1);
    this.#gameOver(cause);
  }

  #resolveCollision(hit) {
    const { obstacle, kind } = hit;
    if (this.powers.has('boost')) { this.#smash(obstacle); return; }
    if (kind === 'side' && this.controller.stumble()) return;
    if (this.#spendWard()) { this.#smash(obstacle); return; }
    this.#crash(obstacle.type === 'fire' ? 'Burned by the temple' : 'The temple keeps you');
  }
  #smash(o) {
    this.obstacles.smash(o);
    this.track.toWorld(o.s, o.x, 0, _v); this.fx.smash(_v, o.type === 'barrier' || o.def.prop.includes('log') ? 0x9a7148 : 0xb0a488);
    this.audio.play('smash'); this.camera.shake(0.35);
  }

  // --- per frame --------------------------------------------------------------------
  #frame(dt, raw) {
    if (this.states.is(STATES.PAUSED)) { this.#tickResume(raw); this.sm.render(); return; }
    if (this.states.is(STATES.PLAYING)) { this.#updateGameplay(dt); this.sm.adapt(raw); }
    this.#updatePresentation(dt);
    this.sm.render();
  }

  /** Everything that affects the outcome of a run. Called only in the PLAYING state. */
  #updateGameplay(dt) {
    const p = this.player, { powers, track } = this;
    this.time += dt;
    const boost = powers.has('boost');
    this.controller.update(dt, { targetSpeed: speedAt(this.score.distance) * (boost ? BOOST_SPEED_FACTOR : 1), hovering: boost, autoTurn: boost });
    if (p.state === PLAYER_STATE.FALLING) {
      if (p.y < WATER_LEVEL + 0.1) { this.fx.splash(p.object.position); this.audio.play('splash'); p.object.visible = false; this.#gameOver('Lost to the deep'); }
      return;
    }
    if (!p.alive) return;
    this.score.addDistance(p.speed * dt);
    this.obstacles.update(track.segments, p.s, this.time);

    const hit = this.collisions.check(p, track.segments);
    if (hit) { this.#resolveCollision(hit); if (!p.alive) return; }

    track.toWorld(p.prevS, p.x, p.y + REACH, _from); track.toWorld(p.s, p.x, p.y + (p.state === PLAYER_STATE.SLIDING ? 0.5 : REACH), _to);
    this.coins.collect(dt, _from, _to, powers.has('magnet'), (x, y, z) => { this.score.addCoin(); this.fx.coin(x, y, z); this.audio.play('coin'); });
    powers.collect(track.segments, p, _to, (type, at) => {
      this.fx.relic(at, POWERUPS[type].color); this.audio.play('relic', type);
      this.ui.hud.toast(POWERUPS[type].label, `#${POWERUPS[type].color.toString(16).padStart(6, '0')}`);
    });
    powers.tick(dt, (type) => { if (type === 'boost') p.invulnerable = PLAYER.invulnerableTime; this.audio.play('expire'); });
    this.score.multiplier = powers.has('multiplier') ? 2 : 1;

    track.update(p.s, p.object.position);
    this.#runDetails(dt, boost);
  }

  /** Footsteps, dust, trails, hints and HUD. */
  #runDetails(dt, boost) {
    const p = this.player, pos = p.object.position;
    if (p.state === PLAYER_STATE.RUNNING || p.state === PLAYER_STATE.TURNING) {
      const half = Math.floor(p.animation.runPhase * 2 + 0.2) % 2;
      if (half !== this.stepPhase) { this.stepPhase = half; this.audio.play('step'); this.fx.dust(pos, 2, 0.8); }
    } else if (p.state === PLAYER_STATE.SLIDING && Math.random() < 0.6) this.fx.dust(pos, 1, 1.3);
    if (boost) this.fx.trail(pos, POWERUPS.boost.color);
    else if (this.powers.has('multiplier') && Math.random() < 0.4) this.fx.trail(pos, POWERUPS.multiplier.color);
    else if (this.powers.has('magnet') && Math.random() < 0.3) this.fx.trail(pos, POWERUPS.magnet.color);

    if (this.score.distance > this.milestone) { this.ui.hud.toast(`${this.milestone.toLocaleString('en-US')} m`, '#efe4c8'); this.milestone += 1000; }
    if (this.hintTime > 0 && (this.hintTime -= dt) <= 0) this.ui.hud.hint('');

    const j = this.track.junction;
    const turn = j && !this.controller.turnIntent && !boost && j.centerS - p.s < Math.max(16, p.speed * 1.3) ? j.exits : 0;
    this.ui.hud.update({ score: this.score, active: this.powers.active, turn, danger: p.sinceStumble < PLAYER.stumbleMemory, boost });
    this.audio.intensity = difficultyAt(this.score.distance); this.audio.night = shared.uNight.value;
  }

  /** Purely visual: animation, camera, sky, particles. Runs in every state except PAUSED. */
  #updatePresentation(dt) {
    const p = this.player, now = shared.uTime.value, playing = this.states.is(STATES.PLAYING);
    if (p.state === PLAYER_STATE.DEAD && p.y > 0) p.y = Math.max(0, p.y - 7 * dt);
    const sunk = this.states.is(STATES.GAME_OVER) && p.state === PLAYER_STATE.FALLING;
    p.setWard(this.powers.has('shield') ? 1 : 0, dt, now);
    p.sync(dt, this.track, now);
    if (sunk) p.object.visible = false;
    this.camera.update(dt, p, this.track, playing || this.states.is(STATES.GAME_OVER), playing && this.powers.has('boost') ? 1 : 0);
    this.env.update(dt, p.object.position, this.score.distance);
    this.flames.update(p.object.position, this.sm.fireLights, now);
    this.coins.draw(now, p.object.position, this.sm.camera.position);
    this.powers.animate(this.track.segments, now);
    this.#waterfallMist(dt);
    this.particles.update(dt, this.sm.renderer.domElement.height);
    if (this.overTimer > 0 && (this.overTimer -= dt) <= 0) this.ui.over.present(this.summary, this.cause);
  }

  #waterfallMist(dt) {
    this.mistTime = (this.mistTime ?? 0) + dt;
    if (this.mistTime < 0.09) return;
    this.mistTime = 0;
    const s = this.player.s;
    for (const seg of this.track.segments) {
      if (seg.endS < s || seg.startS > s + 55) continue;
      for (const f of seg.scenery.falls) { seg.toWorld(seg.startS - f.z, f.x * 0.95, WATER_LEVEL + 0.5, _v); this.fx.mist(_v.x, _v.y, _v.z); }
    }
  }

  dispose() {
    this.loop?.stop(); this.input?.dispose(); this.audio.dispose();
    for (const s of ['track', 'obstacles', 'coins', 'powers', 'player', 'flames', 'particles', 'env', 'builder', 'assets', 'sm']) this[s]?.dispose();
  }

  /** Dev only: advance the simulation without waiting for real time. */
  debugStep(dt, render = false) {
    if (this.states.is(STATES.PLAYING)) this.#updateGameplay(dt);
    this.#updatePresentation(dt);
    if (render) this.sm.render();
  }
}
