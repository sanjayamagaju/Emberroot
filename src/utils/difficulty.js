import { PLAYER } from './Constants.js';
import { clamp, lerp } from './math.js';

/** 0 at the start of a run, 1 once the game is at full tilt. */
export const difficultyAt = (distance) => clamp(distance / PLAYER.rampDistance, 0, 1);
export const speedAt = (distance) => lerp(PLAYER.startSpeed, PLAYER.maxSpeed, 1 - (1 - difficultyAt(distance)) ** 1.6);
export const airTimeAt = (speed) =>
  lerp(PLAYER.airTimeSlow, PLAYER.airTimeFast, clamp((speed - PLAYER.startSpeed) / (PLAYER.maxSpeed - PLAYER.startSpeed), 0, 1));
