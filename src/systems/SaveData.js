import { validChoice } from '../player/Characters.js';
import { STORAGE_KEY } from '../utils/Constants.js';

const DEFAULTS = { highScore: 0, bestDistance: 0, runs: 0, muted: false, settings: { music: 0.7, sfx: 0.85, quality: 'auto', shake: true, view: 'third' } };

/** Settings and records in localStorage. Works (without persistence) when storage is blocked. */
export class SaveData {
  constructor() {
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}; } catch { /* private mode or corrupt data */ }
    this.data = { ...DEFAULTS, ...stored, settings: { ...DEFAULTS.settings, ...stored.settings } };
    this.data.runner = validChoice(stored.runner);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches && !stored.settings) this.data.settings.shake = false;
  }
  save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data)); } catch { /* ignore */ } }
}
