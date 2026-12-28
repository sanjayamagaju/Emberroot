import { CHARACTERS, CHARACTER_IDS } from '../player/Characters.js';
import { Screen } from './dom.js';

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

/** Choose a runner and outfit. The 3D scene behind shows the choice live. */
export class RunnerPicker extends Screen {
  constructor(root, save, { onChange, onClose }) {
    super(root, `
      <section class="screen menu picker" role="dialog" aria-label="Choose your runner">
        <form class="picker-body">
          <h2>Choose your runner</h2>
          <fieldset class="runners"><legend class="sr">Runner</legend>
            ${CHARACTER_IDS.map((id) => `<label><input type="radio" name="runner" value="${id}"><span><b>${CHARACTERS[id].name}</b>${CHARACTERS[id].about}</span></label>`).join('')}
          </fieldset>
          <fieldset class="outfits"><legend>Outfit: <b data-outfit></b></legend><div data-swatches></div></fieldset>
          <p class="picker-note" role="status" data-note></p>
          <button type="button" class="stone primary" data-close>Done</button>
        </form>
      </section>`);
    this.choice = save.data.runner;
    this.el.addEventListener('input', (e) => {
      const { name, value } = e.target;
      if (name === 'runner') { this.choice.id = value; this.message(''); } else this.choice.outfits[this.choice.id] = +value;
      this.sync(); onChange();
    });
    this.$('form').onsubmit = (e) => { e.preventDefault(); onClose(); };
    this.$('[data-close]').onclick = onClose;
    this.sync();
  }
  /** Match the controls to the saved choice. */
  sync() {
    const { id, outfits } = this.choice, list = CHARACTERS[id].outfits;
    for (const i of this.el.querySelectorAll('[name=runner]')) i.checked = i.value === id;
    if (this.shown !== id) {
      this.shown = id;
      this.$('[data-swatches]').innerHTML = list.map((o, i) => `<label title="${o.name}"><input type="radio" name="outfit" value="${i}" aria-label="${o.name}"><span style="--a:${hex(o.cloth)};--b:${hex(o.accent)}"></span></label>`).join('');
    }
    for (const i of this.el.querySelectorAll('[name=outfit]')) i.checked = +i.value === outfits[id];
    this.$('[data-outfit]').textContent = list[outfits[id]].name;
  }
  message(text) { this.$('[data-note]').textContent = text; }
  show() { super.show({ focus: false }); this.$('[name=runner]:checked').focus({ preventScroll: true, focusVisible: false }); }
}
