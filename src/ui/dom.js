/** Tiny DOM helpers shared by the screens. */
export function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
export const ICONS = {
  coin: svg('<polygon points="12.0,1.2 15.3,8.1 22.8,9.1 17.3,14.3 18.7,21.8 12.0,18.2 5.3,21.8 6.7,14.3 1.2,9.1 8.7,8.1" fill="#f09a1c" stroke="#8a5200" stroke-width="1" stroke-linejoin="round"/><polygon points="12.0,5.0 14.1,9.7 19.2,10.3 15.4,13.7 16.5,18.7 12.0,16.2 7.5,18.7 8.6,13.7 4.8,10.3 9.9,9.7" fill="#ffd75e"/>'),
  view: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.3" fill="currentColor"/>'),
  pause: svg('<path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor"/>'),
  sound: svg('<path d="M4 9.5v5h3.6L12 18.5v-13L7.6 9.5z" fill="currentColor"/><path d="M15 9.2a4 4 0 0 1 0 5.6M17.4 6.8a7.4 7.4 0 0 1 0 10.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  muted: svg('<path d="M4 9.5v5h3.6L12 18.5v-13L7.6 9.5z" fill="currentColor"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  magnet: svg('<path d="M5 4h4.4v8a2.6 2.6 0 0 0 5.2 0V4H19v8a7 7 0 0 1-14 0z" fill="#ff5a3c"/><path d="M5 4h4.4v3H5zM14.6 4H19v3h-4.4z" fill="#f4efe2"/>'),
  shield: svg('<path d="M12 2.8l7.4 2.6c0 7.4-2.4 12.4-7.4 15.8-5-3.4-7.4-8.4-7.4-15.8z" fill="#3fe0b0"/><path d="M12 7.2l2.6 4-2.6 4-2.6-4z" fill="#0d4a3a"/>'),
  boost: svg('<path d="M13.6 2.5L5 13.4h5.4L9.2 21.5 19 10.2h-6z" fill="#6cc8ff"/>'),
  multiplier: svg('<circle cx="12" cy="12" r="5" fill="#ffc93c"/><path d="M12 1.8v3.4M12 18.8v3.4M1.8 12h3.4M18.8 12h3.4M4.8 4.8l2.4 2.4M16.8 16.8l2.4 2.4M19.2 4.8l-2.4 2.4M7.2 16.8l-2.4 2.4" stroke="#ff9a2e" stroke-width="2.2" stroke-linecap="round"/>'),
  arrow: svg('<path d="M14.5 4L6.5 12l8 8M20 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="bevel"/>'),
};
export const fmt = (n) => Math.floor(n).toLocaleString('en-US');

/** A full-screen layer that can be shown and hidden, and moves focus when it opens. */
export class Screen {
  constructor(root, html) { this.el = el(html); this.el.inert = true; root.appendChild(this.el); }
  $(sel) { return this.el.querySelector(sel); }
  show({ focus = true } = {}) { this.el.classList.add('open'); this.el.inert = false; if (focus) this.el.querySelector('[data-focus]')?.focus({ preventScroll: true, focusVisible: false }); }
  hide() { this.el.classList.remove('open'); this.el.inert = true; }
  get isOpen() { return this.el.classList.contains('open'); }
}
