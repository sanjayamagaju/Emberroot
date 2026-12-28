import { POWERUPS, POWERUP_TYPES } from '../utils/Constants.js';
import { Screen, ICONS, el, fmt } from './dom.js';

/** In-run display. Writes to the DOM only when a shown value actually changes. */
export class GameHUD extends Screen {
  constructor(root, { onPause, onView }) {
    super(root, `
      <section class="screen hud" aria-label="Run status">
        <div class="hud-left">
          <div class="score"><span data-score>0</span><em data-mult>&times;2</em></div>
          <div class="distance"><span data-distance>0</span> m</div>
          <div class="powers" data-powers></div>
        </div>
        <div class="hud-right">
          <div class="coins">${ICONS.coin}<span data-coins>0</span></div>
          <button class="stone icon" data-view aria-label="Change view">${ICONS.view}</button>
          <button class="stone icon" data-pause aria-label="Pause">${ICONS.pause}</button>
        </div>
        <div class="turn left" data-turn-left>${ICONS.arrow}</div>
        <div class="turn right" data-turn-right>${ICONS.arrow}</div>
        <div class="toast" data-toast role="status"></div>
        <div class="hint" data-hint></div>
        <div class="vignette" data-danger></div>
        <div class="gale" data-gale></div>
      </section>`);
    this.$('[data-pause]').onclick = onPause; this.$('[data-view]').onclick = onView;
    this.cache = {};
    this.nodes = Object.fromEntries(['score', 'distance', 'coins', 'mult', 'turn-left', 'turn-right', 'toast', 'hint', 'danger', 'gale'].map((k) => [k, this.$(`[data-${k}]`)]));
    this.powers = {};
    for (const type of POWERUP_TYPES) {
      const n = this.powers[type] = el(`<div class="power" style="--c:#${POWERUPS[type].color.toString(16).padStart(6, '0')}" aria-label="${POWERUPS[type].label}">${ICONS[type]}</div>`);
      this.$('[data-powers]').appendChild(n);
    }
  }
  #text(key, value) { if (this.cache[key] !== value) { this.cache[key] = value; this.nodes[key].textContent = value; } }
  #flag(node, key, on, cls = 'on') { if (this.cache[key] !== on) { this.cache[key] = on; node.classList.toggle(cls, on); } }

  update({ score, active, turn, danger, boost }) {
    this.#text('score', fmt(score.score)); this.#text('distance', fmt(score.distance)); this.#text('coins', fmt(score.coins));
    this.#flag(this.nodes.mult, 'mult-on', score.multiplier > 1);
    for (const type of POWERUP_TYPES) {
      const t = active.get(type), n = this.powers[type];
      this.#flag(n, type, !!t);
      if (!t) continue;
      const pct = Math.ceil((t.left / t.duration) * 50) * 2; // 2% steps
      if (this.cache[`${type}%`] !== pct) { this.cache[`${type}%`] = pct; n.style.setProperty('--left', `${pct}%`); }
      this.#flag(n, `${type}!`, t.left < 2, 'ending');
    }
    this.#flag(this.nodes['turn-left'], 'tl', !!(turn & 1)); this.#flag(this.nodes['turn-right'], 'tr', !!(turn & 2));
    this.#flag(this.nodes.danger, 'dg', danger); this.#flag(this.nodes.gale, 'gl', boost);
  }
  toast(text, color) {
    const n = this.nodes.toast; n.textContent = text; n.style.color = color; n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop');
  }
  hint(html) { this.nodes.hint.innerHTML = html; this.nodes.hint.classList.toggle('on', !!html); }
}
