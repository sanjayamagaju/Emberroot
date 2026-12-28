/** Development aid: plays the game through the same input path as a person, for soak tests. */
import { OBSTACLES, bladeX } from '../obstacles/ObstacleTypes.js';
import { LANES, PLAYER, TILE_LENGTH } from '../utils/Constants.js';
import { airTimeAt } from '../utils/difficulty.js';

export class Autopilot {
  constructor(game) { this.game = game; }

  /** Hazards per lane at the next row ahead: { s, need: [action|null x3] } */
  nextRow() {
    const { player: p, track, time } = this.game;
    let best = null;
    for (const seg of track.segments) {
      seg.masks.forEach((mask, i) => { const s = seg.startS + (i + 0.5) * TILE_LENGTH; if (mask && s > p.s - 1.6) best = pick(best, s, { mask }); });
      for (const o of seg.obstacles) if (!o.broken && o.homeS > p.s - 0.9) best = pick(best, o.homeS, { o });
      if (best) break;
    }
    if (!best) return null;
    const need = [null, null, null], eta = Math.max(0, best.s - p.s) / Math.max(p.speed, 1);
    for (let l = 0; l < 3; l++) for (const h of best.items) {
      if (h.mask) { if ((h.mask >> l) & 1) need[l] = 'jump'; continue; }
      const x = h.o.type === 'blade' ? bladeX(time + eta, h.o.phase) : h.o.x, margin = h.o.type === 'blade' ? 0.75 : 0;
      for (const b of OBSTACLES[h.o.type].boxes) if (LANES[l] + PLAYER.halfWidth + margin > x + b.x0 && LANES[l] - PLAYER.halfWidth - margin < x + b.x1) need[l] = h.o.def.action;
    }
    return { s: best.s, need };
  }

  act() {
    const { player: p, track, controller: c, powers } = this.game;
    const j = track.junction;
    if (j && !c.turnIntent && j.centerS - p.s < 7) c.input(j.exits === 1 ? 'left' : j.exits === 2 ? 'right' : Math.random() < 0.5 ? 'left' : 'right');
    if (powers.has('boost')) return;
    const row = this.nextRow(); if (!row) return;
    const d = row.s - p.s; if (d > p.speed * 1.3) return;
    const cost = row.need.map((n, l) => (n === 'dodge' ? 99 : n ? 1 : 0) + Math.abs(l - p.lane) * 0.4);
    const target = cost.indexOf(Math.min(...cost));
    if (target !== p.lane) { c.input(target < p.lane ? 'left' : 'right'); return; }
    if (row.need[p.lane] === 'jump' && p.grounded && d > 0 && d < p.speed * airTimeAt(p.speed) * 0.5) c.input('jump');
    if (row.need[p.lane] === 'slide' && p.grounded && p.state !== 'SLIDING' && d > 0 && d < p.speed * 0.34) c.input('slide');
  }

  /** Simulate `seconds` as fast as possible; stops early if the run ends. */
  soak(seconds, dt = 1 / 60) {
    const g = this.game; g.loop.stop();
    let worst = 0, coins = 0, maxObstacles = 0;
    for (let t = 0; t < seconds && g.states.is('PLAYING'); t += dt) {
      this.act(); const t0 = performance.now(); g.debugStep(dt); worst = Math.max(worst, performance.now() - t0);
      coins = Math.max(coins, g.coins.pool.live.size);
      maxObstacles = Math.max(maxObstacles, Object.values(g.obstacles.pools).reduce((n, q) => n + q.live.size, 0));
    }
    return { state: g.states.current, cause: g.cause, distance: Math.floor(g.score.distance), score: g.score.score, coins: g.score.coins, speed: +g.player.speed.toFixed(1), worstStepMs: +worst.toFixed(1), liveCoins: coins, liveObstacles: maxObstacles, pools: g.track.stats() };
  }
}
function pick(best, s, item) {
  if (!best || s < best.s - 0.01) return { s, items: [item] };
  if (Math.abs(s - best.s) < 0.01) best.items.push(item);
  return best;
}
