const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'slide', KeyS: 'slide', Escape: 'pause', KeyC: 'view', KeyV: 'view',
};
const SWIPE = 26; // px before a drag counts as a swipe

/** Turns keyboard and touch into actions: left, right, jump, slide, view, pause. */
export class InputManager {
  constructor(surface, onAction) {
    this.onAction = onAction;
    this.enabled = false; // gameplay capture; pause always gets through
    this.touch = null;
    this.abort = new AbortController();
    const opt = { signal: this.abort.signal }, hot = { ...opt, passive: false };

    addEventListener('keydown', (e) => {
      const action = KEYS[e.code];
      if (!action || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (action === 'pause') { this.onAction('pause'); return; }
      if (!this.enabled) return;
      e.preventDefault();
      this.onAction(action);
    }, opt);

    surface.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      const t = e.changedTouches[0];
      this.touch = { id: t.identifier, x: t.clientX, y: t.clientY };
    }, hot);
    surface.addEventListener('touchmove', (e) => {
      if (!this.enabled) return;
      e.preventDefault(); // stop scrolling and pull-to-refresh
      if (!this.touch) return;
      const t = [...e.changedTouches].find((c) => c.identifier === this.touch.id);
      if (!t) return;
      const dx = t.clientX - this.touch.x, dy = t.clientY - this.touch.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      // fire mid-gesture for responsiveness, then re-arm so one finger can chain swipes
      this.onAction(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'jump' : 'slide'));
      this.touch = null;
    }, hot);
    const end = (e) => { if (this.enabled) e.preventDefault(); this.touch = null; };
    surface.addEventListener('touchend', end, hot);
    surface.addEventListener('touchcancel', end, hot);
    surface.addEventListener('contextmenu', (e) => e.preventDefault(), opt);
  }
  dispose() { this.abort.abort(); }
}
