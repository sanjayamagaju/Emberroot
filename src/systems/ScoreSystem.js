import { COIN_VALUE } from '../utils/Constants.js';

/** Score = metres run plus coins, both doubled while Sun Double is active. */
export class ScoreSystem {
  constructor(save) { this.save = save; this.reset(); }
  reset() { this.points = 0; this.distance = 0; this.coins = 0; this.multiplier = 1; }
  get score() { return Math.floor(this.points); }
  addDistance(m) { this.distance += m; this.points += m * this.multiplier; }
  addCoin() { this.coins++; this.points += COIN_VALUE * this.multiplier; }

  /** Record the run. Returns the summary shown on the game over screen. */
  finish() {
    const d = this.save.data, isRecord = this.score > d.highScore;
    d.highScore = Math.max(d.highScore, this.score);
    d.bestDistance = Math.max(d.bestDistance, Math.floor(this.distance));
    d.runs++;
    this.save.save();
    return { score: this.score, distance: Math.floor(this.distance), coins: this.coins, highScore: d.highScore, isRecord };
  }
}
