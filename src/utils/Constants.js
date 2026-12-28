/** Central tuning values. Distances are metres, times are seconds. */
export const LANE_WIDTH = 2.2;
export const LANES = [-LANE_WIDTH, 0, LANE_WIDTH];
export const PATH_HALF_WIDTH = 3.6;

export const TILE_LENGTH = 6;
export const TILES_PER_SEGMENT = 5;
export const SEGMENT_LENGTH = TILE_LENGTH * TILES_PER_SEGMENT;

/** Junction segment = 3 straight tiles, then a square platform. */
export const JUNCTION_TILES = 3;
export const JUNCTION_CENTER = JUNCTION_TILES * TILE_LENGTH + PATH_HALF_WIDTH;
export const JUNCTION_LENGTH = JUNCTION_CENTER + PATH_HALF_WIDTH;

/** Part of a tile that is missing where the path is broken (tile-local metres). */
export const HOLE_START = 1.0;
export const HOLE_END = 5.0;

export const WATER_LEVEL = -5;

export const TRACK = {
  viewDistance: 135,     // keep this much path generated ahead
  keepBehind: 14,        // recycle a segment once it is this far behind
  branchSegments: 4,     // segments built past each junction exit
  minStraight: 5,        // segments between junctions
  maxStraight: 9,
};

export const PLAYER = {
  startSpeed: 11.5,
  maxSpeed: 24,
  rampDistance: 3800,    // distance over which speed climbs to max
  acceleration: 9,
  laneSmoothing: 15,     // exponential rate of lane changes
  jumpHeight: 2.05,
  airTimeSlow: 0.74,     // air time at start speed
  airTimeFast: 0.58,     // air time at max speed
  slideTime: 0.72,
  fastFall: 30,
  halfWidth: 0.34,
  halfDepth: 0.26,
  standHeight: 1.65,
  slideHeight: 0.75,
  inputBuffer: 0.16,
  stumbleTime: 0.55,
  stumbleMemory: 4.5,    // a second stumble inside this window ends the run
  invulnerableTime: 1.3,
};

export const POWERUPS = {
  magnet: { duration: 9, label: 'Lodestone', color: 0xff5a3c },
  shield: { duration: 14, label: 'Jade Ward', color: 0x3fe0b0 },
  boost: { duration: 4.5, label: 'Gale Sprint', color: 0x6cc8ff },
  multiplier: { duration: 11, label: 'Sun Double', color: 0xffc93c },
};
export const POWERUP_TYPES = Object.keys(POWERUPS);
export const BOOST_SPEED_FACTOR = 1.65;
export const MAGNET_RADIUS = 9;
export const COIN_VALUE = 10;

export const STATES = Object.freeze({
  LOADING: 'LOADING',
  MENU: 'MENU',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  GAME_OVER: 'GAME_OVER',
});

/** Direction *towards* the sun, in world space (constant so it can be baked into shaders). */
export const SUN_DIR = [0.42, 0.52, -0.744];

export const STORAGE_KEY = 'emberroot.save.v1';
