import { Screen, ICONS, fmt } from './dom.js';

export class MainMenu extends Screen {
  constructor(root, { onPlay, onSettings, onMute, onRunner }) {
    super(root, `
      <section class="screen menu" aria-label="Main menu">
        <div class="menu-head">
          <h1>Emberroot</h1>
          <p>The drowned temple is waking. Run.</p>
        </div>
        <p class="look-hint">Drag to look around</p>
        <div class="menu-actions">
          <button class="stone primary" data-play data-focus>Play</button>
          <button class="stone" data-runner>Runner: <b data-runner-name></b></button>
          <div class="row">
            <button class="stone" data-settings>Settings</button>
            <button class="stone icon" data-mute></button>
          </div>
          <p class="best">High score <b data-best>0</b></p>
        </div>
      </section>`);
    this.$('[data-play]').onclick = onPlay;
    this.$('[data-runner]').onclick = onRunner;
    this.$('[data-settings]').onclick = onSettings;
    this.$('[data-mute]').onclick = onMute;
  }
  /** The player has found the drag control, so stop advertising it. */
  looked() { this.$('.look-hint').classList.add('done'); }
  setBest(n) { this.$('[data-best]').textContent = fmt(n); }
  setRunner(name) { this.$('[data-runner-name]').textContent = name; }
  setMuted(m) { const b = this.$('[data-mute]'); b.innerHTML = m ? ICONS.muted : ICONS.sound; b.setAttribute('aria-label', m ? 'Turn sound on' : 'Turn sound off'); }
}
