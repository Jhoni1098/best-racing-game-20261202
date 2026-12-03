// Every tuning number and colour in one place. The world is a fixed
// 2800x1800 logical area; the camera follows the player, so no rule below
// depends on the screen size. Speeds are px/s; the HUD shows km/h at
// 1 px/s = 0.9 km/h, so a 520 px/s top speed reads as ~470 km/h on a wet
// coastal circuit — quick, but this is arcade racing, not a simulator.

export const WORLD = { width: 2800, height: 1800 };

/** Fixed simulation step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** 3 laps of the Teluk Hujan coast road. */
export const LAPS = 3;

/** Cars on the grid, player included. */
export const FIELD_SIZE = 6;

/** Half the drivable width of the road, in px. */
export const TRACK_HALF = 82;

/** How far ahead (seconds of travel) each driver aims. */
export const LOOKAHEAD = 0.85;

export const CAR = {
  length: 46,
  width: 24,
  /** Engine force, px/s^2, on dry asphalt. */
  accel: 430,
  /** Braking force, px/s^2. */
  brake: 780,
  /** Top speed on asphalt, px/s. */
  topSpeed: 540,
  /** Top speed on the grass runoff, px/s. */
  grassTop: 230,
  /** Steering rate at standstill, rad/s; it falls as speed rises. */
  steerRate: 3.1,
  /** Grip: how fast sideways slide is scrubbed off. 1 = asphalt. */
  gripAsphalt: 8.5,
  gripPuddle: 2.6,
  gripGrass: 4.5,
  /** Nitro: extra accel and a higher top speed while it lasts. */
  nitroAccel: 320,
  nitroTop: 640,
  nitroSeconds: 3.0,
  nitroRefillPerLap: 1.0,
};

/** The race clock only runs after the lights go out. */
export const COUNTDOWN = { lights: 3, lightSeconds: 0.7 };

export const PALETTE = {
  grass: '#14352a',
  grassDark: '#0f2a21',
  grassLight: '#1a4436',
  sand: '#8a6f4d',
  asphalt: '#2e3138',
  asphaltEdge: '#454a55',
  kerbRed: '#d8443c',
  kerbWhite: '#f2ede2',
  lineWhite: '#e8e6df',
  lineYellow: '#e8c33c',
  water: '#1d5f7a',
  spray: 'rgba(200, 225, 235, 0.5)',
  rain: 'rgba(190, 215, 230, 0.35)',
  hudPanel: 'rgba(8, 16, 20, 0.72)',
  hudText: '#f4f1e6',
  hudMuted: '#9fb3ad',
  hudAccent: '#ffb03a',
  hudNitro: '#37c8e8',
  title: '#ffd76a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Best lap is kept between visits, this browser only. */
export const BEST_KEY = 'teluk-hujan-gp.best-lap-ms';
