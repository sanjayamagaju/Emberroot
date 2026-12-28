import * as THREE from 'three';
import { PATH_HALF_WIDTH, TILE_LENGTH } from '../utils/Constants.js';

/**
 * One reusable stretch of path. A segment owns no geometry: it borrows floor tiles
 * and a scenery set from pools, and records what was placed on it so that all of
 * it can be returned in one go.
 *
 * Path space: `s` metres along the run, `x` metres to the right, `y` up.
 */
export class TrackSegment {
  constructor() {
    this.group = new THREE.Group();
    this.origin = this.group.position;
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.tiles = [];       // { object, key }
    this.masks = [];       // missing-lane bitmask per tile
    this.obstacles = [];
    this.powerups = [];
    this.flames = [];
    this.scenery = null;
    this.branches = null;  // { left?: TrackSegment[], right?: TrackSegment[] }
  }

  place(origin, heading, startS, length) {
    this.origin.copy(origin);
    this.heading = heading;
    this.startS = startS;
    this.length = length;
    this.group.rotation.y = -heading * Math.PI / 2;
    const a = heading * Math.PI / 2;
    this.forward.set(Math.round(Math.sin(a)), 0, -Math.round(Math.cos(a)));
    this.right.set(Math.round(Math.cos(a)), 0, Math.round(Math.sin(a)));
    this.group.updateMatrixWorld(true);
  }

  get endS() { return this.startS + this.length; }

  toWorld(s, x, y, out) {
    const d = s - this.startS;
    return out.set(
      this.origin.x + this.forward.x * d + this.right.x * x, y,
      this.origin.z + this.forward.z * d + this.right.z * x);
  }

  /** Missing-lane mask at distance `s`, plus where in the tile that is. */
  floorAt(s) {
    const d = s - this.startS, i = Math.floor(d / TILE_LENGTH);
    return { mask: this.masks[i] ?? 0, local: d - i * TILE_LENGTH };
  }

  /** Distance from the platform centre exits begin at. */
  static get exitOffset() { return PATH_HALF_WIDTH; }
}
