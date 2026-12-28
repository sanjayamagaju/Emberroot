import { STATES } from '../utils/Constants.js';

const ALLOWED = {
  [STATES.LOADING]: [STATES.MENU],
  [STATES.MENU]: [STATES.PLAYING],
  [STATES.PLAYING]: [STATES.PAUSED, STATES.GAME_OVER],
  [STATES.PAUSED]: [STATES.PLAYING, STATES.MENU],
  [STATES.GAME_OVER]: [STATES.PLAYING, STATES.MENU],
};

/** The only place the game's state lives. Illegal transitions are refused. */
export class StateManager {
  constructor() { this.current = STATES.LOADING; this.listeners = new Set(); }
  is(state) { return this.current === state; }
  onChange(fn) { this.listeners.add(fn); }
  set(next) {
    if (!ALLOWED[this.current].includes(next)) return false;
    const previous = this.current;
    this.current = next;
    for (const fn of this.listeners) fn(next, previous);
    return true;
  }
}
