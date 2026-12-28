import { Screen } from './dom.js';

/** Settings dialog, reachable from the main menu and the pause screen. */
export class SettingsPanel extends Screen {
  constructor(root, save, { onChange, onClose }) {
    super(root, `
      <section class="screen overlay" role="dialog" aria-modal="true" aria-label="Settings">
        <div class="tablet">
          <h2>Settings</h2>
          <label class="field"><span>Music</span><input type="range" min="0" max="1" step="0.05" name="music"></label>
          <label class="field"><span>Effects</span><input type="range" min="0" max="1" step="0.05" name="sfx"></label>
          <fieldset class="field"><legend>Graphics</legend><div class="segments">
            ${['auto', 'low', 'medium', 'high'].map((q) => `<label><input type="radio" name="quality" value="${q}"><span>${q[0].toUpperCase()}${q.slice(1)}</span></label>`).join('')}
          </div></fieldset>
          <fieldset class="field"><legend>View</legend><div class="segments">
            <label><input type="radio" name="view" value="third"><span>Behind</span></label><label><input type="radio" name="view" value="first"><span>First person</span></label>
          </div></fieldset>
          <label class="field"><span>Camera shake</span><input type="checkbox" name="shake"></label>
          <dl class="keys">
            <div><dt>Change lane, turn</dt><dd><kbd>A</kbd><kbd>D</kbd> or <kbd>&larr;</kbd><kbd>&rarr;</kbd></dd></div>
            <div><dt>Jump</dt><dd><kbd>W</kbd><kbd>&uarr;</kbd> or <kbd>Space</kbd></dd></div>
            <div><dt>Slide</dt><dd><kbd>S</kbd> or <kbd>&darr;</kbd></dd></div>
            <div><dt>Change view</dt><dd><kbd>C</kbd></dd></div>
            <div><dt>On a touchscreen</dt><dd>Swipe that way</dd></div>
          </dl>
          <button class="stone primary" data-close data-focus>Done</button>
        </div>
      </section>`);
    const s = this.settings = save.data.settings;
    this.sync();
    for (const input of this.el.querySelectorAll('input')) {
      input.addEventListener('input', () => {
        s[input.name] = input.type === 'range' ? +input.value : input.type === 'checkbox' ? input.checked : input.value;
        save.save(); onChange(input.name, s[input.name]);
      });
    }
    this.$('[data-close]').onclick = onClose;
  }
  /** Match the controls to the saved settings. */
  sync() {
    for (const input of this.el.querySelectorAll('input')) {
      if (input.type === 'range') input.value = this.settings[input.name];
      else if (input.type === 'checkbox') input.checked = this.settings[input.name];
      else input.checked = this.settings[input.name] === input.value;
    }
  }
}
