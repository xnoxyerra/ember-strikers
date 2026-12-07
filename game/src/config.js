// Ember Strikers — every tunable number for the game lives here and nowhere else.
export const VIEW = { width: 1280, height: 800 };

// The pitch sits inside the stands: crowd on all four sides.
export const FIELD = { x: 150, y: 110, width: 980, height: 580 };
export const GOAL = { mouthHalf: 75, depth: 30, postRadius: 5, crossbarZ: 42 };
export const GOAL_Y = FIELD.y + FIELD.height / 2; // 400

export const MATCH = {
  halfSeconds: 90, // two 90-second halves: a full match lasts 3 minutes
  goalCelebrateSeconds: 2.6,
  halftimeSeconds: 3.5,
};

export const BALL = {
  radius: 7,
  friction: 0.55, // per-second velocity retention while rolling (e-folding)
  stopSpeed: 12,
  passSpeed: 540,
  shotMinSpeed: 520,
  shotMaxSpeed: 980,
  liftMin: 60, // shot rise: vertical speed at kick (low enough to stay under the bar)
  liftMax: 200,
  gravityZ: 520, // shot rise falls back at this rate
  dribbleOffset: 19,
};

export const PLAYER = {
  radius: 13,
  baseSpeed: 172,
  sprintSpeed: 248,
  accel: 1400,
  staminaMax: 100,
  staminaDrain: 24, // per second while sprinting
  staminaRegen: 13, // per second while not sprinting
  staminaRegenIdle: 20, // per second while standing still
  tiredBelow: 22, // stamina under this caps speed at tiredSpeedFactor
  tiredSpeedFactor: 0.78,
  tackleRadius: 30, // wider than the 24px players are pushed apart to, so a press can win it
  stealCooldown: 0.6,
};

// Seconds between one pass and the next: a pass must be a decision, not a twitch.
export const PASS_COOLDOWN = 1.2;

export const TEAMS = [
  {
    id: 0,
    name: 'EMBER FC',
    short: 'EMB',
    shirt: '#ff7a1a',
    shirtDark: '#c85a08',
    shorts: '#2b2b33',
    sock: '#ffffff',
    attacksRight: true,
  },
  {
    id: 1,
    name: 'TEAL TIDE',
    short: 'TEA',
    shirt: '#0fb5a6',
    shirtDark: '#078a7d',
    shorts: '#12333a',
    sock: '#e8fffb',
    attacksRight: false,
  },
];

// Home-base formation spots (x, y) on the pitch, team 0 attacks right.
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5 },
  { role: 'DF', x: 0.24, y: 0.22 },
  { role: 'DF', x: 0.24, y: 0.78 },
  { role: 'MF', x: 0.42, y: 0.5 },
  { role: 'FW', x: 0.6, y: 0.5 },
];

export const CROWD = {
  dotRadius: 3,
  rowsTop: 3,
  rowsBottom: 3,
  rowsSide: 4,
};

// Fixed step so a match plays the same way every run and screenshots reproduce.
export const STEP = 1 / 60;
