import { Game } from './core/Game.js';

const game = new Game(document.getElementById('game'), document.getElementById('ui'));
game.init().then(async () => {
  if (import.meta.env.DEV) {
    const { Autopilot } = await import('./dev/autopilot.js');
    window.__game = game; window.__pilot = new Autopilot(game);
  }
}).catch((error) => {
  console.error(error);
  game.ui.fail('Emberroot could not start. It needs WebGL 2: try updating your browser or turning on hardware acceleration.');
});
