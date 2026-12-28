import '@fontsource/metamorphous/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-800.css';
import '../styles/ui.css';
import { CHARACTERS } from '../player/Characters.js';
import { el } from './dom.js';
import { GameHUD } from './GameHUD.js';
import { GameOver } from './GameOver.js';
import { MainMenu } from './MainMenu.js';
import { PauseMenu } from './PauseMenu.js';
import { RunnerPicker } from './RunnerPicker.js';
import { SettingsPanel } from './SettingsPanel.js';

/** Creates every screen and exposes them to the game. */
export class UIManager {
  constructor(root, save, actions) {
    this.root = root;
    this.loading = el('<div class="loading"><h1>Emberroot</h1><div class="bar"><i></i></div><p></p></div>');
    root.appendChild(this.loading);
    this.menu = new MainMenu(root, actions);
    this.hud = new GameHUD(root, actions);
    this.pause = new PauseMenu(root, actions);
    this.over = new GameOver(root, actions);
    this.picker = new RunnerPicker(root, save, { onChange: actions.onRunnerChange, onClose: actions.onRunnerClose });
    this.menu.setRunner(CHARACTERS[save.data.runner.id].name);
    this.settings = new SettingsPanel(root, save, { onChange: actions.onSettingChange, onClose: actions.onSettingsClose });
    this.count = el('<div class="countdown" aria-hidden="true"></div>'); root.appendChild(this.count);
    this.setMuted(save.data.muted);
    root.addEventListener('click', (e) => { if (e.target.closest('button')) actions.onClick(); });
  }
  progress(f, label) { this.loading.querySelector('i').style.transform = `scaleX(${f})`; if (label) this.loading.querySelector('p').textContent = label; }
  ready() { this.loading.classList.add('done'); setTimeout(() => this.loading.remove(), 700); }
  fail(message) { this.loading.querySelector('p').textContent = message; this.loading.classList.add('failed'); }
  setMuted(m) { this.menu.setMuted(m); this.pause.setMuted(m); }
  countdown(n) { this.count.textContent = n || ''; this.count.classList.remove('tick'); if (n) { void this.count.offsetWidth; this.count.classList.add('tick'); } }
  hideAll() { for (const s of [this.menu, this.hud, this.pause, this.over, this.picker, this.settings]) s.hide(); }
}
