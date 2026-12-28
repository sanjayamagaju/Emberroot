import { PLAYER } from '../utils/Constants.js';

const GRAZE = 0.16; // overlap narrower than this counts as a glancing blow

/**
 * Swept box tests in path space. Because every segment is straight, obstacles and runner
 * are axis-aligned boxes in (s, x, y) regardless of which way the path faces.
 */
export class CollisionSystem {
  /** @returns {null | { kind: 'hit'|'side', obstacle }} */
  check(player, segments) {
    if (player.invulnerable > 0 || !player.alive) return null;
    const { halfWidth: w, halfDepth: d } = PLAYER;
    const s0 = player.prevS - d, s1 = player.s + d, y0 = player.y, y1 = player.y + player.height;
    for (const seg of segments) {
      if (seg.endS < s0 - 13) continue;
      if (seg.startS > s1 + 13) break;
      for (const o of seg.obstacles) {
        if (o.broken) continue;
        for (const b of o.def.boxes) {
          if (s1 < o.s + b.s0 || s0 > o.s + b.s1) continue;
          const overlap = Math.min(player.x + w, o.x + b.x1) - Math.max(player.x - w, o.x + b.x0);
          if (overlap <= 0 || y1 <= b.y0 || y0 >= b.y1) continue;
          if (o.def.action === 'jump' && y0 > b.y1 - 0.25) continue; // toes over the top
          const alongside = player.prevS + d > o.s + b.s0 + 0.2;     // already level with it when contact began
          const swerving = Math.abs(player.lateral) > 1.2;
          return { kind: swerving && (alongside || overlap < GRAZE) ? 'side' : 'hit', obstacle: o };
        }
      }
    }
    return null;
  }
}
