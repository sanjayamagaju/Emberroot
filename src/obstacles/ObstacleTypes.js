/**
 * Obstacle catalogue: model, collision boxes and the action that clears it.
 * Boxes are relative to the obstacle: x across, y up, s along the path (negative = nearer).
 * Boxes are slightly smaller than the art so near misses feel fair.
 */
const box = (x0, x1, y0, y1, s0, s1) => ({ x0, x1, y0, y1, s0, s1 });

export const OBSTACLES = {
  rock: { prop: 'ob_rock', action: 'dodge', boxes: [box(-0.85, 0.85, 0, 2.2, -0.8, 0.8)] },
  pillar: { prop: 'ob_pillar', action: 'dodge', boxes: [box(-0.7, 0.7, 0, 3, -0.7, 0.7)] },
  pillarFallen: { prop: 'ob_pillar_fallen', action: 'dodge', boxes: [box(-1.95, 1.95, 0, 2.4, -0.7, 0.7)] },
  log: { prop: 'ob_log', action: 'jump', boxes: [box(-4.2, 4.2, 0, 0.78, -0.36, 0.36)] },
  logHigh: { prop: 'ob_log_high', action: 'slide', boxes: [box(-4.4, 4.4, 1.14, 2.6, -0.38, 0.38)] },
  lintel: { prop: 'ob_lintel', action: 'slide', boxes: [box(-4.4, 4.4, 1.16, 2.8, -0.4, 0.4)] },
  barrier: { prop: 'ob_barrier', action: 'jump', boxes: [box(-0.98, 0.98, 0, 0.95, -0.16, 0.16)] },
  fire: { prop: 'ob_fire', action: 'jump', boxes: [box(-0.75, 0.75, 0, 0.95, -0.5, 0.5)] },
  boulder: { prop: 'ob_boulder', action: 'dodge', moving: true, boxes: [box(-0.82, 0.82, 0, 2.2, -0.75, 0.75)] },
  blade: { prop: 'ob_blade', action: 'dodge', moving: true, boxes: [box(-0.72, 0.72, 0.2, 3.2, -0.2, 0.2)] },
};

/** How far the boulder rolls toward the runner, and how the blade swings. */
export const BOULDER = { travel: 11, trigger: 42, radius: 1.0 };
export const BLADE = { pivot: 5.75, length: 5.05, amplitude: 0.5, rate: 2.1 };
export const bladeX = (time, phase) => Math.sin(BLADE.amplitude * Math.sin(time * BLADE.rate + phase)) * BLADE.length;
