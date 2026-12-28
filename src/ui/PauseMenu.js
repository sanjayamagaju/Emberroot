import { Screen, ICONS } from './dom.js';

export class PauseMenu extends Screen {
  constructor(root, { onResume, onRestart, onMenu, onSettings, onMute }) {
    super(root, `
      <section class="screen overlay" role="dialog" aria-modal="true" aria-label="Paused">
        <div class="tablet narrow">
          <h2>Paused</h2>
          <button class="stone primary" data-resume data-focus>Resume</button>
          <button class="stone" data-restart>Restart</button>
          <button class="stone" data-menu>Main menu</button>
          <div class="row"><button class="stone" data-settings>Settings</button><button class="stone icon" data-mute></button></div>
        </div>
      </section>`);
    for (const [k, fn] of Object.entries({ resume: onResume, restart: onRestart, menu: onMenu, settings: onSettings, mute: onMute })) this.$(`[data-${k}]`).onclick = fn;
  }
  setMuted(m) { const b = this.$('[data-mute]'); b.innerHTML = m ? ICONS.muted : ICONS.sound; b.setAttribute('aria-label', m ? 'Turn sound on' : 'Turn sound off'); }
}
