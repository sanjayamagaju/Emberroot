import {
  JUNCTION_LENGTH, JUNCTION_TILES, LANES, LANE_WIDTH, POWERUP_TYPES, SEGMENT_LENGTH, TILE_LENGTH, TILES_PER_SEGMENT, TRACK,
} from '../utils/Constants.js';
import { airTimeAt, difficultyAt, speedAt } from '../utils/difficulty.js';
import { lerp, smoothstep } from '../utils/math.js';

const FREE = 'free', JUMP = 'jump', SLIDE = 'slide', BLOCK = 'dodge';
const lanesShuffled = (r) => { const l = [0, 1, 2]; for (let i = 2; i > 0; i--) { const j = r.int(0, i); [l[i], l[j]] = [l[j], l[i]]; } return l; };

/**
 * Obstacle rows. `build` returns { items: [{type, x}], req: [action per lane], mask? }.
 * Every pattern leaves at least one lane that can be cleared.
 *   from  = distance at which it starts to appear
 *   wood  = allowed on bridges
 */
const PATTERNS = [
  { id: 'rock', from: 0, weight: 8, wood: true, build: (r) => fill(r, 1, ['rock', 'pillar']) },
  { id: 'rocks', from: 180, weight: 9, wood: true, build: (r) => fill(r, 2, ['rock', 'pillar', 'rock']) },
  { id: 'log', from: 0, weight: 8, build: () => ({ items: [{ type: 'log', x: 0 }], req: [JUMP, JUMP, JUMP] }) },
  { id: 'overhang', from: 60, weight: 9, build: (r) => ({ items: [{ type: r.chance(0.5) ? 'logHigh' : 'lintel', x: 0 }], req: [SLIDE, SLIDE, SLIDE] }) },
  { id: 'barrier', from: 0, weight: 7, wood: true, build: (r) => combine(r, 'barrier', r.int(1, 2), 0) },
  { id: 'barrierWall', from: 350, weight: 8, wood: true, build: (r) => combine(r, 'barrier', 1 + (r.chance(0.5) ? 1 : 0), 3) },
  { id: 'fire', from: 220, weight: 8, build: (r) => combine(r, 'fire', r.int(1, 2), r.chance(0.4) ? 3 : 0) },
  { id: 'fireWall', from: 700, weight: 5, build: (r) => combine(r, 'fire', 3, 0) },
  { id: 'columnDown', from: 260, weight: 7, build: (r) => {
    const left = r.chance(0.5), other = r.chance(0.35);
    const req = left ? [BLOCK, BLOCK, FREE] : [FREE, BLOCK, BLOCK], items = [{ type: 'pillarFallen', x: (left ? -0.5 : 0.5) * LANE_WIDTH }];
    if (other) { const l = left ? 2 : 0; items.push({ type: 'barrier', x: LANES[l] }); req[l] = JUMP; }
    return { items, req };
  } },
  { id: 'gap', from: 120, weight: 8, wood: true, build: () => ({ items: [], req: [JUMP, JUMP, JUMP], mask: 7 }) },
  { id: 'broken', from: 100, weight: 11, wood: true, build: (r) => {
    const mask = r.pick([1, 2, 4, 3, 6, 5]);
    return { items: [], req: [0, 1, 2].map((l) => ((mask >> l) & 1 ? JUMP : FREE)), mask };
  } },
  { id: 'boulder', from: 480, weight: 9, wood: true, clearBefore: 2, build: (r) => {
    const [a, b] = lanesShuffled(r), req = [FREE, FREE, FREE], items = [{ type: 'boulder', x: LANES[a] }]; req[a] = BLOCK;
    if (r.chance(0.35)) { items.push({ type: 'boulder', x: LANES[b] }); req[b] = BLOCK; }
    return { items, req };
  } },
  { id: 'blade', from: 760, weight: 7, build: (r) => ({ items: [{ type: 'blade', x: 0, phase: r.range(0, 6.28) }], req: [FREE, FREE, FREE], timed: true }) },
];
function fill(r, count, types) {
  const req = [FREE, FREE, FREE], items = [];
  for (const l of lanesShuffled(r).slice(0, count)) { items.push({ type: r.pick(types), x: LANES[l] }); req[l] = BLOCK; }
  return { items, req };
}
/** `count` clearable obstacles, padded with rocks until `total` lanes are occupied. */
function combine(r, type, count, total) {
  const req = [FREE, FREE, FREE], items = [], l = lanesShuffled(r);
  for (let i = 0; i < Math.max(count, total); i++) {
    const t = i < count ? type : 'rock'; items.push({ type: t, x: LANES[l[i]] }); req[l[i]] = i < count ? JUMP : BLOCK;
  }
  return { items, req };
}

const BIOME_WEIGHTS = [{ id: 'jungle', weight: 4, run: [2, 4], n: 3 }, { id: 'temple', weight: 4, run: [2, 4], n: 3 }, { id: 'ruins', weight: 3, run: [1, 3], n: 2 }, { id: 'river', weight: 3, run: [1, 3], n: 2 }];

/**
 * Decides what the path contains. Pure logic: knows nothing about Three.js, so it
 * can be tested by generating thousands of segments in Node.
 */
export class TrackPlanner {
  constructor(rng) { this.rng = rng; }

  /** State carried along one continuous stretch of path. */
  newChain({ calm = 1, turns = [], nextPower = 160 } = {}) {
    return {
      calm, turns, nextPower,                       // segments with no obstacles; recent turn directions
      untilJunction: this.rng.int(TRACK.minStraight, TRACK.maxStraight),
      biome: null, biomeLeft: 0, variant: -1,
      lastRow: null, nextRow: 0, lastPattern: null, lane: 1,
    };
  }

  plan(chain, startS) {
    const r = this.rng;
    if (chain.untilJunction <= 0) return this.#junction(chain);
    chain.untilJunction--;
    const calm = chain.calm > 0;
    let template = 'gate:0', biome = 'gate';
    if (calm) chain.calm--;
    else {
      if (chain.biomeLeft <= 0) {
        const previous = chain.biome;
        chain.biome = r.weighted(BIOME_WEIGHTS.filter((b) => b.id !== previous?.id));
        chain.biomeLeft = r.int(...chain.biome.run);
      }
      chain.biomeLeft--;
      biome = chain.biome.id;
      chain.variant = (chain.variant + r.int(1, chain.biome.n)) % chain.biome.n;
      template = `${biome}:${chain.variant}`;
    }
    const style = biome === 'river' ? 'wood' : 'stone';
    const plan = {
      kind: 'straight', template, style, length: SEGMENT_LENGTH, masks: new Array(TILES_PER_SEGMENT).fill(0),
      variants: Array.from({ length: TILES_PER_SEGMENT }, () => r.int(0, 2)), rows: [], coins: [], powerups: [],
    };
    for (let t = 0; t < TILES_PER_SEGMENT; t++) {
      const s = startS + (t + 0.5) * TILE_LENGTH;
      if (calm || s < chain.nextRow) continue;
      const row = this.#row(chain, s, style);
      if (!row) continue;
      plan.masks[t] = row.mask ?? 0;
      plan.rows.push(row);
      this.#reward(chain, row, plan);
      chain.lastRow = row;
      chain.nextRow = s + this.#spacing(row, s);
    }
    return plan;
  }

  /** Room between rows, long enough to react, cross two lanes and finish a jump. */
  #spacing(row, s) {
    const d = difficultyAt(s), speed = speedAt(s);
    const seconds = lerp(1.25, 0.86, d);
    let tiles = Math.max(3, Math.ceil((speed * seconds) / TILE_LENGTH));
    if (this.rng.chance(lerp(0.6, 0.15, d))) tiles++;
    if (row.timed) tiles++;
    return tiles * TILE_LENGTH;
  }

  #row(chain, s, style) {
    const r = this.rng;
    const options = PATTERNS.filter((p) => s >= p.from && (style === 'stone' || p.wood) && p.id !== chain.lastPattern
      && (!p.clearBefore || !chain.lastRow || s - chain.lastRow.s >= p.clearBefore * TILE_LENGTH + 9));
    const pattern = r.weighted(options);
    chain.lastPattern = pattern.id;
    return { id: pattern.id, s, ...pattern.build(r) };
  }

  /** Coin trails lead to a lane that works; arcs show where to jump. */
  #reward(chain, row, plan) {
    const r = this.rng, from = (chain.lastRow?.s ?? row.s - 20) + 5, to = row.s - 4.5;
    const open = [0, 1, 2].filter((l) => row.req[l] !== BLOCK);
    const free = open.filter((l) => row.req[l] === FREE);
    const start = chain.lane, target = free.length && r.chance(0.6) ? r.pick(free) : r.pick(open);
    chain.lane = target;
    const span = to - from;

    if (row.s > chain.nextPower && span > 5) {
      plan.powerups.push({ type: r.pick(POWERUP_TYPES), s: from + span * 0.45, x: LANES[target] });
      chain.nextPower = row.s + r.range(190, 340);
      return;
    }
    if (span < 5 || !r.chance(0.8)) return;
    const n = Math.min(9, Math.floor(span / 1.7));
    for (let i = 0; i < n; i++) {
      const s = to - (n - 1 - i) * 1.7, t = smoothstep(0, 0.65, i / Math.max(1, n - 1));
      plan.coins.push({ s, x: lerp(LANES[start], LANES[target], t), y: 0.95 });
    }
    const speed = speedAt(row.s), half = speed * airTimeAt(speed) * 0.5;
    if (row.timed) return;
    if (row.req[target] === JUMP) {
      for (let i = -2; i <= 2; i++) { const o = i * half * 0.3; plan.coins.push({ s: row.s + o, x: LANES[target], y: 0.95 + 2.05 * (1 - (o / half) ** 2) }); }
    } else {
      const y = row.req[target] === SLIDE ? 0.5 : 0.95;
      for (const o of [-2, 0, 2]) plan.coins.push({ s: row.s + o, x: LANES[target], y });
    }
  }

  #junction(chain) {
    const r = this.rng, [a, b] = chain.turns.slice(-2);
    let exits = r.weighted([{ e: 1, weight: 3 }, { e: 2, weight: 3 }, { e: 3, weight: 4 }]).e;
    if (a && a === b) exits = a === 1 ? 2 : 1; // never three turns the same way: the path would cross itself
    return {
      kind: 'junction', exits, template: `junction:${exits}`, style: 'stone', length: JUNCTION_LENGTH,
      masks: new Array(JUNCTION_TILES + 2).fill(0), variants: [0, 1, 2], rows: [], coins: [], powerups: [],
    };
  }
}
export const REQUIREMENTS = { FREE, JUMP, SLIDE, BLOCK };
