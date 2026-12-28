import * as THREE from 'three';
import { JUNCTION_CENTER, JUNCTION_TILES, PATH_HALF_WIDTH, TILES_PER_SEGMENT, TILE_LENGTH, TRACK } from '../utils/Constants.js';
import { Random } from '../utils/math.js';
import { ObjectPool } from '../utils/ObjectPool.js';
import { floorKey } from './SceneryBuilder.js';
import { TrackPlanner } from './TrackPlanner.js';
import { TrackSegment } from './TrackSegment.js';

const _v = new THREE.Vector3();

/**
 * Endless path. Keeps a chain of live segments ahead of the runner, builds the exits of
 * the next junction before it is reached, and recycles everything left behind.
 * Segments, floor tiles and scenery all come from pools.
 */
export class TrackGenerator {
  /** @param {{spawn:(seg,plan)=>void, clear:(seg)=>void}} contents places obstacles and pickups */
  constructor(scene, builder, flames, contents) {
    this.scene = scene; this.builder = builder; this.flames = flames; this.contents = contents;
    this.root = new THREE.Group(); scene.add(this.root);
    this.rng = new Random(1);
    this.planner = new TrackPlanner(this.rng);
    this.segmentPool = new ObjectPool(() => new TrackSegment(), {
      onAcquire: (s) => this.root.add(s.group), onRelease: (s) => s.group.removeFromParent(),
    });
    this.sceneryPools = new Map();
    this.floorPools = new Map();
    this.path = null;       // chain the runner is on
    this.branches = null;   // { left?, right? } chains after the pending junction
    this.retired = [];      // segments off the path, waiting to leave the screen
    this.detail = 2;
  }

  prewarm() {
    for (const id of this.builder.templates.keys()) this.#scenery(id).prewarm(id.startsWith('gate') ? 5 : 2);
    for (const key of this.builder.floors.keys()) this.#floor(key).prewarm(key.includes(':0:') ? 18 : 2);
    this.segmentPool.prewarm(20);
  }

  #pool(map, id, create) {
    let p = map.get(id);
    if (!p) map.set(id, p = new ObjectPool(create));
    return p;
  }
  #scenery(id) { return this.#pool(this.sceneryPools, id, () => this.builder.createScenery(id)); }
  #floor(key) { return this.#pool(this.floorPools, key, () => this.builder.createFloor(key)); }

  reset(seed) {
    this.clear();
    this.rng.seed(seed);
    // two segments behind the start line so the opening shot has a world behind it
    this.path = { segments: [], state: this.planner.newChain({ calm: 4 }), origin: new THREE.Vector3(0, 0, 60), heading: 0, endS: -60, turns: [] };
    this.path.state.untilJunction += 2;
    while (this.#wantsMore(0)) this.#spawn(this.path);
    this.#growBranches(Infinity);
  }

  clear() {
    for (const seg of this.#all()) this.#release(seg);
    this.path = null; this.branches = null; this.retired.length = 0;
  }

  * #all() {
    if (this.path) yield* this.path.segments;
    if (this.branches) for (const b of Object.values(this.branches)) yield* b.segments;
    yield* this.retired;
  }

  #wantsMore(s) {
    const last = this.path.segments.at(-1);
    return !last || (!last.exits && last.endS < s + TRACK.viewDistance);
  }

  #spawn(chain) {
    const plan = this.planner.plan(chain.state, chain.endS);
    const seg = this.segmentPool.acquire();
    seg.place(chain.origin, chain.heading, chain.endS, plan.length);
    seg.exits = plan.kind === 'junction' ? plan.exits : 0;
    seg.masks = plan.masks;

    const tiles = seg.exits ? JUNCTION_TILES : TILES_PER_SEGMENT;
    for (let i = 0; i < tiles; i++) {
      const pool = this.#floor(floorKey(plan.style, plan.masks[i], plan.variants[i])), object = pool.acquire();
      object.position.z = -i * TILE_LENGTH;
      seg.group.add(object); seg.tiles.push({ object, pool });
    }
    const pool = this.#scenery(plan.template);
    seg.scenery = pool.acquire(); seg.sceneryPool = pool;
    seg.group.add(seg.scenery.group);
    seg.group.updateMatrixWorld(true);
    for (const f of seg.scenery.flames) {
      _v.set(f.x, f.y, f.z).applyMatrix4(seg.group.matrixWorld);
      seg.flames.push(this.flames.add({ x: _v.x, y: _v.y, z: _v.z, w: f.w, h: f.h }));
    }
    this.contents.spawn(seg, plan);

    chain.segments.push(seg);
    chain.endS += plan.length;
    chain.origin.addScaledVector(seg.forward, plan.length);
    if (seg.exits) this.#openBranches(chain, seg);
  }

  #openBranches(chain, seg) {
    this.branches = {};
    for (const [name, bit, dir] of [['left', 1, -1], ['right', 2, 1]]) {
      if (!(seg.exits & bit)) continue;
      const heading = chain.heading + dir, a = heading * Math.PI / 2;
      const origin = seg.origin.clone().addScaledVector(seg.forward, JUNCTION_CENTER);
      origin.x += Math.round(Math.sin(a)) * PATH_HALF_WIDTH; origin.z -= Math.round(Math.cos(a)) * PATH_HALF_WIDTH;
      const turns = [...chain.turns, bit].slice(-2);
      const state = this.planner.newChain({ calm: 1, turns, nextPower: chain.state.nextPower });
      state.untilJunction = Math.max(state.untilJunction, TRACK.branchSegments);
      state.nextRow = chain.endS + 24;
      this.branches[name] = { segments: [], state, origin, heading, endS: chain.endS, turns };
    }
  }

  /** Build out the exits a little at a time. */
  #growBranches(budget) {
    if (!this.branches) return;
    for (const b of Object.values(this.branches)) {
      while (budget > 0 && b.segments.length < TRACK.branchSegments) { this.#spawn(b); budget--; }
    }
  }

  /** Commit to an exit. Returns the path distance at which the new stretch begins. */
  takeBranch(name) {
    const chosen = this.branches[name];
    this.retireAt = this.path.segments.at(-1).endS + 22;
    this.retired.push(...this.path.segments);
    for (const [k, b] of Object.entries(this.branches)) if (k !== name) this.retired.push(...b.segments);
    this.path = chosen;
    this.branches = null;
    return chosen.segments[0].startS;
  }

  #release(seg) {
    this.contents.clear(seg);
    for (const f of seg.flames) this.flames.remove(f);
    for (const t of seg.tiles) { t.object.removeFromParent(); t.pool.release(t.object); }
    seg.scenery.group.removeFromParent(); seg.sceneryPool.release(seg.scenery);
    seg.flames.length = 0; seg.tiles.length = 0; seg.scenery = null;
    this.segmentPool.release(seg);
  }

  /** Once per frame: at most one new segment, so generation never causes a hitch. */
  update(s, focus) {
    if (this.#wantsMore(s)) this.#spawn(this.path); else this.#growBranches(1);
    while (this.path.segments.length > 1 && this.path.segments[0].endS < s - TRACK.keepBehind) this.#release(this.path.segments.shift());
    if (this.retired.length && s > this.retireAt) { this.retired.forEach((r) => this.#release(r)); this.retired.length = 0; }
    this.#levelOfDetail(focus);
  }

  /** Drop small plants and shadow casting with distance. */
  #levelOfDetail(focus) {
    const far = this.detail === 2 ? 78 : this.detail === 1 ? 52 : 34;
    for (const seg of this.#all()) {
      const half = seg.length / 2;
      const d = Math.hypot(seg.origin.x + seg.forward.x * half - focus.x, seg.origin.z + seg.forward.z * half - focus.z) - half;
      const near = d < far, shadow = d < 24;
      if (seg.scenery.near !== near) { seg.scenery.near = near; for (const m of seg.scenery.details) m.visible = near; }
      if (seg.scenery.shadow !== shadow) { seg.scenery.shadow = shadow; for (const m of seg.scenery.casters) m.castShadow = shadow; }
    }
  }

  /** The junction at the end of the current path, once it exists. */
  get junction() {
    const last = this.path.segments.at(-1);
    return last.exits ? { exits: last.exits, centerS: last.startS + JUNCTION_CENTER, segment: last } : null;
  }
  segmentAt(s) {
    const list = this.path.segments;
    for (const seg of list) if (s < seg.endS) return seg;
    return list[list.length - 1];
  }
  toWorld(s, x, y, out) { return this.segmentAt(s).toWorld(s, x, y, out); }
  floorAt(s) { return this.segmentAt(s).floorAt(s); }
  get segments() { return this.path.segments; }

  /** Put one of everything in front of the camera once so the GPU uploads happen while loading. */
  warmGroup() {
    const g = new THREE.Group();
    for (const id of this.builder.templates.keys()) g.add(this.builder.createScenery(id).group);
    for (const key of this.builder.floors.keys()) g.add(this.builder.createFloor(key));
    return g;
  }

  stats() {
    const sum = (m, k) => [...m.values()].reduce((n, p) => n + (k === 'live' ? p.live.size : p.created), 0);
    return {
      segments: [this.segmentPool.live.size, this.segmentPool.created],
      floors: [sum(this.floorPools, 'live'), sum(this.floorPools)], scenery: [sum(this.sceneryPools, 'live'), sum(this.sceneryPools)],
    };
  }
  dispose() { this.clear(); this.root.removeFromParent(); }
}
