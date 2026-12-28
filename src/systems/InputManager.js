const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'slide', KeyS: 'slide', Escape: 'pause', KeyC: 'view', KeyV: 'view',
};
const SWIPE = 26; // px before a drag counts as a swipe

const TURN_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

/**
 * Turns keyboard and touch into actions: left, right, jump, slide, view, pause.
 * Outside a run, dragging or the arrow keys turn the view instead: `onLook(phase, dx, dy)` gets
 * 'start', 'move' (pixels), 'end' (pixels per second) or 'key' (steps).
 */
export class InputManager {
  constructor(surface, onAction, onLook = () => {}) {
    this.onAction = onAction;
    this.enabled = false; // gameplay capture; pause always gets through
    this.touch = null;
    this.abort = new AbortController();
    const opt = { signal: this.abort.signal }, hot = { ...opt, passive: false };

    addEventListener('keydown', (e) => {
      const turn = TURN_KEYS[e.code];
      if (turn && !this.enabled && !e.target.closest?.('input')) { onLook('key', ...turn); return; }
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

    // drag to look around; one pointer at a time
    let drag = null;
    surface.addEventListener('pointerdown', (e) => {
      if (this.enabled || drag || e.button) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, vx: 0 };
      surface.setPointerCapture(e.pointerId); onLook('start', 0, 0);
    }, opt);
    surface.addEventListener('pointermove', (e) => {
      if (e.pointerId !== drag?.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(1, e.timeStamp - drag.t) / 1000;
      drag.vx += (dx / dt - drag.vx) * 0.4;
      drag.x = e.clientX; drag.y = e.clientY; drag.t = e.timeStamp;
      onLook('move', dx, dy);
    }, opt);
    const drop = (e) => {
      if (e.pointerId !== drag?.id) return;
      const resting = e.timeStamp - drag.t > 80; // paused before letting go: stay put
      onLook('end', resting ? 0 : drag.vx, 0); drag = null;
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) surface.addEventListener(type, drop, opt);
    surface.addEventListener('contextmenu', (e) => e.preventDefault(), opt);
  }
  dispose() { this.abort.abort(); }
}
