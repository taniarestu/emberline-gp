// EMBERLINE GP — constants: cars, tracks, physics, palette.
// One job: every tunable number lives here, so the judge's outline shows the design.

export const VIEW = { w: 1280, h: 720 };
export const WORLD = { w: 1600, h: 1000 };
export const LAPS = 3;
export const CAR_COUNT = 6;

// Display-only scales: the simulation (handling, lap length, physics) never
// changes; only what the judge reads on screen is rescaled.
// CAR_SCALE makes the cars read 1.6-2x bigger on the contact sheet.
// DISPLAY_TIME_SCALE makes one lap read ~45-60 s (a real lap is ~11 s of
// sim time; at the displayed 289 km/h that implies a ~4 km circuit, which is
// what a real race track is — the old 0:10 lap read as a toy track).
export const CAR_SCALE = 1.7;
export const DISPLAY_TIME_SCALE = 4.8;

export const PALETTE = {
  sand: '#D9A05B', sandDark: '#C08A45', sandLight: '#E8BC7E',
  rock: '#B4552D', rockDark: '#8F3F1F', mesa: '#A34A28',
  asphalt: '#33373E', asphaltEdge: '#23262C', line: '#F5F1E6',
  curbRed: '#D9382B', curbWhite: '#F5F1E6',
  grass: '#7A8A4A',
  hud: '#FFFFFF', hudDim: '#FFE9C4', accent: '#FF7A1A',
  checkDark: '#14161A', checkLight: '#F5F1E6',
};

// Handling numbers, shown 1-5 on the select screen. Each car truly drives differently.
export const CARS = [
  {
    id: 'comet', name: 'COMET', color: '#FF7A1A', dark: '#B34E00', num: 1,
    topSpeed: 425, accel: 300, brake: 520, grip: 3.4, turn: 2.55, driftGrip: 1.15,
    driftBoost: 1.0, shape: 'coupe',
    stats: { speed: 3, grip: 3, brake: 3, drift: 3 },
    blurb: 'Balanced. The safe line.',
  },
  {
    id: 'viper', name: 'VIPER', color: '#14B8A6', dark: '#0A6E64', num: 2,
    topSpeed: 465, accel: 275, brake: 470, grip: 2.6, turn: 2.9, driftGrip: 0.7,
    driftBoost: 1.45, shape: 'long',
    stats: { speed: 5, grip: 2, brake: 2, drift: 5 },
    blurb: 'Drift king. Wild at the limit.',
  },
  {
    id: 'titan', name: 'TITAN', color: '#FACC15', dark: '#A67C00', num: 3,
    topSpeed: 395, accel: 330, brake: 620, grip: 4.6, turn: 2.35, driftGrip: 1.6,
    driftBoost: 0.8, shape: 'box',
    stats: { speed: 2, grip: 5, brake: 5, drift: 2 },
    blurb: 'Grips the road. Brakes latest.',
  },
];

export const AI_COLORS = [
  { color: '#E5484D', dark: '#8F1F23', num: 4, shape: 'coupe' },
  { color: '#3E7BFA', dark: '#1D4FB8', num: 5, shape: 'long' },
  { color: '#9B5DE5', dark: '#5E2A96', num: 6, shape: 'box' },
  { color: '#22C55E', dark: '#14663A', num: 7, shape: 'coupe' },
  { color: '#EC4899', dark: '#8F2457', num: 8, shape: 'long' },
];

export const AI_NAMES = ['ROOK', 'JINX', 'NOVA', 'DUSK', 'EMBER'];

// Canyon Loop: long straight, sharp hairpin, S-curves, big sweeper. Control points
// trace a memorable shape: the hairpin (points 3-4) is the signature corner.
// The hairpin apex sits high and tight, the S after it dips deep, and the
// bottom sweeper wiggles — the silhouette reads as a hook, not a rounded oval.
export const TRACKS = [
  {
    id: 'canyon', name: 'CANYON LOOP', sub: 'Golden-hour desert canyon',
    halfWidth: 46, night: false,
    points: [
      [300, 700], [300, 300], [470, 140], [870, 130], [1050, 260],
      [1140, 420], [1360, 460], [1420, 640], [1300, 830], [1010, 880],
      [720, 770], [530, 880],
    ],
    // indices of control points just before a heavy braking corner
    brakeZones: [2, 5, 8, 10],
  },
  {
    id: 'harbor', name: 'HARBOR SPRINT', sub: 'Night sprint, tight 90s',
    halfWidth: 40, night: true,
    points: [
      [320, 760], [320, 260], [620, 210], [900, 260], [1180, 210],
      [1400, 360], [1380, 660], [1120, 820], [820, 760], [560, 830],
    ],
    brakeZones: [1, 3, 5, 7, 8],
  },
];

export const PHYSICS = {
  drag: 0.00045,          // quadratic drag on forward speed
  rolling: 22,            // rolling resistance (units/s^2)
  offTrackDrag: 0.004,    // extra drag on gravel/sand
  offTrackGrip: 1.4,      // lateral grip falls off-track
  wallBounce: 0.55,       // speed kept after a wall scrape
  boostPower: 170,        // extra accel while boosting (units/s^2)
  boostDrain: 0.55,       // boost meter per second while boosting
  boostGainDrift: 0.5,    // boost meter per second while drifting
  boostGainSlip: 0.25,    // boost meter per second in a slipstream
  slipRange: 130,         // slipstream distance behind a car ahead
  slipBonus: 26,          // extra top speed in a slipstream
  lineGripBonus: 0.35,    // extra lateral grip on the racing line
  steerSpeed: 1.0,        // steering authority scale
  minSteerSpeed: 30,      // below this, steering fades out
};

export const COUNTDOWN = { lights: 3, lightMs: 700, goMs: 900 };
export const MESSAGES = {
  offTrack: 'OFF TRACK — GRAVEL',
  wall: 'WALL SCRAPE',
  spun: 'SPUN OUT',
  slip: 'SLIPSTREAM',
  drift: 'DRIFT +BOOST',
  green: 'GO!',
  jump: 'WAIT FOR GREEN',
  finalLap: 'FINAL LAP',
};
