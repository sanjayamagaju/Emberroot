/** Generates long runs without a renderer and proves the path is always survivable. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TrackPlanner, REQUIREMENTS as R } from '../src/environment/TrackPlanner.js';
import { OBSTACLES } from '../src/obstacles/ObstacleTypes.js';
import { LANES, PLAYER, TILE_LENGTH } from '../src/utils/Constants.js';
import { airTimeAt, speedAt } from '../src/utils/difficulty.js';
import { Random } from '../src/utils/math.js';

const LANE_CHANGE = 0.17; // seconds for the smoothing to carry the runner most of a lane

function* runs(count, segments) {
  for (let seed = 1; seed <= count; seed++) {
    const planner = new TrackPlanner(new Random(seed * 7919));
    let chain = planner.newChain({ calm: 1 }), s = 0, turns = [];
    const plans = [];
    for (let i = 0; i < segments; i++) {
      const plan = planner.plan(chain, s);
      plans.push({ ...plan, startS: s });
      s += plan.length;
      if (plan.kind === 'junction') {
        const bit = plan.exits === 3 ? (seed + i) % 2 + 1 : plan.exits;
        turns = [...turns, bit].slice(-2);
        chain = planner.newChain({ calm: 1, turns, nextPower: chain.nextPower }); chain.nextRow = s + 24;
      }
    }
    yield plans;
  }
}
/** Which action a lane really needs, worked out from collision boxes and floor holes. */
function laneNeeds(row, lane) {
  const need = new Set();
  if (((row.mask ?? 0) >> lane) & 1) need.add('jump');
  for (const it of row.items) {
    const d = OBSTACLES[it.type];
    if (it.type === 'blade') continue;
    for (const b of d.boxes) if (LANES[lane] + PLAYER.halfWidth > it.x + b.x0 && LANES[lane] - PLAYER.halfWidth < it.x + b.x1) need.add(d.action);
  }
  return need;
}

test('every row has a lane that one action clears', () => {
  let rows = 0; const seen = new Set();
  for (const plans of runs(60, 260)) for (const p of plans) for (const row of p.rows) {
    rows++; seen.add(row.id);
    const ok = [0, 1, 2].filter((l) => { const n = laneNeeds(row, l); return n.size <= 1 && !n.has('dodge'); });
    assert.ok(ok.length, `impossible ${row.id} at ${row.s}`);
    for (const l of [0, 1, 2]) { // declared requirements match the real geometry
      const n = [...laneNeeds(row, l)];
      assert.equal(row.req[l], n[0] ?? R.FREE, `${row.id} lane ${l}`);
    }
  }
  assert.ok(rows > 10000); assert.equal(seen.size, 13, 'all patterns occur');
});

test('there is time to cross two lanes and land a jump between rows', () => {
  for (const plans of runs(40, 260)) {
    let last = null;
    for (const p of plans) {
      if (p.kind === 'junction') { last = null; continue; }
      for (const row of p.rows) {
        if (last) {
          const speed = speedAt(row.s), gap = row.s - last.s, half = speed * airTimeAt(speed) / 2;
          assert.ok(gap / speed > 2 * LANE_CHANGE + 0.3, `rows too close at ${row.s}: ${gap / speed}s`);
          assert.ok(gap > half + 3, `jump lands on the next row at ${row.s}`);
        }
        last = row;
      }
    }
  }
});

test('every jump clears the obstacle and the gap at any speed', () => {
  for (let d = 0; d <= 6000; d += 200) {
    const speed = speedAt(d), air = airTimeAt(speed), g = 8 * PLAYER.jumpHeight / air ** 2;
    for (const o of Object.values(OBSTACLES)) if (o.action === 'jump') for (const b of o.boxes) {
      const above = Math.sqrt(8 * (PLAYER.jumpHeight - b.y1) / g) * speed; // metres spent above the box
      assert.ok(above > b.s1 - b.s0 + PLAYER.halfDepth * 2 + 1.5, `no margin at ${speed}`);
    }
    assert.ok(speed * air > 5.5, 'jump longer than a hole');
  }
});

test('coins never sit inside an obstacle and junctions stay clear', () => {
  for (const plans of runs(30, 200)) for (const p of plans) {
    if (p.kind === 'junction') { assert.equal(p.rows.length, 0); assert.ok(p.masks.every((m) => !m)); }
    const items = p.rows.flatMap((r) => r.items.filter((i) => i.type !== 'blade' && i.type !== 'boulder').map((i) => ({ ...i, s: r.s })));
    for (const c of p.coins) for (const it of items) for (const b of OBSTACLES[it.type].boxes) {
      const inside = c.s > it.s + b.s0 && c.s < it.s + b.s1 && c.x > it.x + b.x0 && c.x < it.x + b.x1 && c.y > b.y0 && c.y < b.y1;
      assert.ok(!inside, `coin inside ${it.type} at ${c.s}`);
    }
  }
});

test('never three turns the same way, and gaps stay off tile boundaries', () => {
  for (const plans of runs(60, 260)) {
    for (const p of plans) for (const r of p.rows) assert.ok(Math.abs((r.s - p.startS) % TILE_LENGTH - TILE_LENGTH / 2) < 1e-6);
  }
  const planner = new TrackPlanner(new Random(5));
  for (let i = 0; i < 500; i++) for (const t of [1, 2]) {
    const c = planner.newChain({ turns: [t, t] }); c.untilJunction = 0;
    assert.equal(planner.plan(c, 0).exits, t === 1 ? 2 : 1);
  }
});
