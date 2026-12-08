// Pocket Strikers — shared tuning for the 5v5 arcade soccer match.
// One place for every number the other modules read: pitch size, team kits,
// match length, speeds and stamina. Change a value here and the whole game
// follows it; no other file hard-codes a dimension.
export const PITCH = {
  width: 1120,
  height: 640,
  marginX: 80,
  marginY: 80,
  goalWidth: 170,
  goalDepth: 34,
};

export const MATCH_SECONDS = 120; // a full match lasts 2 real minutes
export const MATCH_MINUTES = 90; // shown on the clock as a 90-minute game

export const TEAMS = {
  home: {
    name: 'Crimson Foxes',
    short: 'FOX',
    shirt: '#e5484d',
    shorts: '#ffffff',
    socks: '#e5484d',
    trim: '#7a1013',
    attackRight: true,
  },
  away: {
    name: 'Azure Sharks',
    short: 'SHK',
    shirt: '#2f7fe0',
    shorts: '#0b2a52',
    socks: '#2f7fe0',
    trim: '#0b2a52',
    attackRight: false,
  },
};

export const PLAYER = {
  radius: 15,
  walkSpeed: 205,
  sprintSpeed: 285,
  accel: 1400,
  staminaMax: 100,
  sprintDrain: 26, // per second while sprinting
  staminaRegen: 15, // per second while not sprinting
  kickPower: 560,
  passPower: 420,
  shootPower: 780,
  controlRadius: 26, // how close the ball must be to trap it
};

export const BALL = {
  radius: 9,
  friction: 0.62, // velocity kept per second (exponential damp)
  maxSpeed: 900,
  minControlSpeed: 320, // below this the ball can be trapped
};

export const AI = {
  thinkEvery: 0.12, // seconds between decisions
  pressDistance: 260, // chase the ball inside this range
  shootDistance: 240, // shoot when closer than this to goal
  passChance: 0.55,
  dribbleJitter: 0.35,
};

export const CROWD = {
  rows: 5,
  cols: 46,
  excitement: 1, // rises after a goal, decays back
};
