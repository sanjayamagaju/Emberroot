import { Screen, ICONS, fmt } from './dom.js';

export class GameOver extends Screen {
  constructor(root, { onReplay, onMenu }) {
    super(root, `
      <section class="screen overlay" role="dialog" aria-modal="true" aria-label="Run over">
        <div class="tablet narrow">
          <h2 data-title>The temple keeps you</h2>
          <div class="final"><span data-score>0</span><small data-label>Final score</small></div>
          <dl class="results">
            <div><dt>Distance</dt><dd><span data-distance>0</span> m</dd></div>
            <div><dt>Coins</dt><dd>${ICONS.coin}<span data-coins>0</span></dd></div>
            <div><dt>High score</dt><dd data-best>0</dd></div>
          </dl>
          <button class="stone primary" data-replay data-focus>Play again</button>
          <button class="stone" data-menu>Main menu</button>
        </div>
      </section>`);
    this.$('[data-replay]').onclick = onReplay; this.$('[data-menu]').onclick = onMenu;
  }
  present({ score, distance, coins, highScore, isRecord }, cause) {
    this.$('[data-title]').textContent = cause;
    this.$('[data-label]').textContent = isRecord ? 'New high score' : 'Final score';
    this.el.classList.toggle('record', isRecord);
    this.$('[data-distance]').textContent = fmt(distance); this.$('[data-coins]').textContent = fmt(coins); this.$('[data-best]').textContent = fmt(highScore);
    const node = this.$('[data-score]'), t0 = performance.now();
    const tick = (now) => { // count the score up
      const k = Math.min(1, (now - t0) / 700); node.textContent = fmt(score * (1 - (1 - k) ** 3));
      if (k < 1 && this.isOpen) requestAnimationFrame(tick); else node.textContent = fmt(score);
    };
    this.show();
    requestAnimationFrame(tick);
  }
}
