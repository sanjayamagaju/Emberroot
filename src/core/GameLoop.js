/** requestAnimationFrame driver with a clamped delta so a hitch never teleports the player. */
export class GameLoop {
  constructor(tick) {
    this.tick = tick;
    this.last = 0;
    this.frame = (now) => {
      this.handle = requestAnimationFrame(this.frame);
      const raw = (now - this.last) / 1000;
      this.last = now;
      this.tick(Math.min(raw, 0.05), raw);
    };
  }
  start() { this.last = performance.now(); this.handle = requestAnimationFrame(this.frame); }
  stop() { cancelAnimationFrame(this.handle); }
}
