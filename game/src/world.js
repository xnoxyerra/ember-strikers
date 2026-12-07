// The match state: teams, players, ball, score, clock, and the rules that move a
// match from kickoff to full time. Rendering never mutates this; input and AI only
// steer it through updateWorld.
import { BALL, FIELD, FORMATION, GOAL, GOAL_Y, MATCH, PLAYER, TEAMS } from './config.js';
import { clamp, mulberry32, randInt } from './random.js';
import { decideTeamMoves } from './ai.js';
import { stepPhysics } from './physics.js';

export const PHASE_TITLE = 'title';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';

export const EVENT_GOAL = 'goal';
export const EVENT_OUT = 'out';
export const EVENT_HALF = 'half';
export const EVENT_FULL = 'full';
export const EVENT_KICKOFF = 'kickoff';
export const EVENT_WHISTLE = 'whistle';

/** A fresh match. `seed` drives every dice roll, so the same seed replays the same match. */
export function createWorld(seed) {
  const rng = mulberry32(seed);
  const state = {
    seed,
    rng,
    phase: PHASE_TITLE,
    phaseTime: 0,
    half: 1,
    clock: 0, // seconds played inside the current half
    time: 0, // seconds played in the whole match (never resets at half time)
    lastPassAt: -10, // match time of the last accepted pass (pass cooldown)
    lastKicker: -1, // who kicked the ball last (may not trap it again right away)
    lastKickAt: -10,
    score: [0, 0],
    kickoffTeam: 0,
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lastTouch: 0 },
    players: [],
    controlled: 4, // index into players[]: the home forward starts on the ball
    passTarget: -1,
    passFlash: 0,
    shotCharge: 0,
    chargingShot: false,
    events: [],
    trail: [],
    particles: [],
    excitement: 0.25, // crowd energy 0..1; a goal spikes it to 1
    shake: 0,
    banner: null, // { text, sub, until }
    stats: { passes: [0, 0], shots: [0, 0], steals: [0, 0] },
    crowd: buildCrowd(rng),
    lastScorer: -1,
    goalScoredAt: 0,
  };
  for (let t = 0; t < 2; t += 1) {
    for (let i = 0; i < FORMATION.length; i += 1) {
      const spot = FORMATION[i];
      const x = TEAMS[t].attacksRight
        ? FIELD.x + spot.x * FIELD.width
        : FIELD.x + (1 - spot.x) * FIELD.width;
      state.players.push({
        team: t,
        index: i,
        role: spot.role,
        number: i === 0 ? 1 : [4, 5, 8, 9][i - 1],
        homeX: x,
        homeY: FIELD.y + spot.y * FIELD.height,
        x,
        y: FIELD.y + spot.y * FIELD.height,
        vx: 0,
        vy: 0,
        face: TEAMS[t].attacksRight ? 0 : Math.PI,
        stamina: PLAYER.staminaMax,
        sprinting: false,
        stealAt: -10,
        heldSince: 0,
        hasBall: false,
      });
    }
  }
  resetKickoff(state, 0);
  return state;
}

/** Crowd dots: fixed seats with a shirt colour each, so the stands look the same every run. */
function buildCrowd(rng) {
  const palette = ['#ff7a1a', '#0fb5a6', '#f4f1e6', '#ffd23f', '#e4572e', '#7fb3ff', '#c9c9c9'];
  const dots = [];
  const band = (x0, y0, x1, y1, rows, cols) => {
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const px = x0 + ((c + 0.5) / cols) * (x1 - x0) + (rng() - 0.5) * 4;
        const py = y0 + ((r + 0.5) / rows) * (y1 - y0) + (rng() - 0.5) * 3;
        dots.push({ x: px, y: py, color: palette[randInt(rng, 0, palette.length - 1)], phase: rng() * Math.PI * 2 });
      }
    }
  };
  band(8, 66, 1272, 102, 3, 150); // top stand
  band(8, 698, 1272, 734, 3, 150); // bottom stand
  band(8, 110, 142, 690, 4, 16); // left stand
  band(1138, 110, 1272, 690, 4, 16); // right stand
  return dots;
}

/** Put everyone on their formation spots and the ball on the centre spot. */
export function resetKickoff(state, team) {
  state.kickoffTeam = team;
  state.ball.x = FIELD.x + FIELD.width / 2;
  state.ball.y = GOAL_Y;
  state.ball.z = 0;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
  state.ball.lastTouch = team;
  state.trail.length = 0;
  for (const p of state.players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.face = TEAMS[p.team].attacksRight ? 0 : Math.PI;
    p.hasBall = false;
    p.stamina = Math.max(p.stamina, 55);
  }
  // The kickoff taker stands on the ball.
  const taker = state.players[team * 5 + 4];
  taker.x = state.ball.x - (TEAMS[team].attacksRight ? 16 : -16);
  taker.y = state.ball.y;
  taker.hasBall = true;
  taker.heldSince = state.time;
  state.controlled = team === 0 ? team * 5 + 4 : 4;
  state.passTarget = -1;
  state.passFlash = 0;
  state.shotCharge = 0;
  state.chargingShot = false;
}

/** The player nearest the ball on `team` (outfield only) becomes the controlled one. */
export function nearestOutfield(state, team, x, y) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    if (p.team !== team || p.role === 'GK') continue;
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function kickoffSide(state, scoringTeam) {
  // The team that conceded kicks off again.
  return 1 - scoringTeam;
}

function scoreGoal(state, team) {
  state.score[team] += 1;
  state.lastScorer = team;
  state.goalScoredAt = state.clock;
  state.phase = PHASE_GOAL;
  state.phaseTime = 0;
  state.excitement = 1;
  state.shake = 14;
  state.banner = { text: 'GOAL!', sub: `${TEAMS[team].name} score — ${state.score[0]} : ${state.score[1]}`, until: MATCH.goalCelebrateSeconds };
  state.events.push({ type: EVENT_GOAL, team });
  spawnConfetti(state, team);
}

function spawnConfetti(state, team) {
  const gx = team === 0 ? FIELD.x + FIELD.width : FIELD.x;
  for (let i = 0; i < 90; i += 1) {
    const a = state.rng() * Math.PI * 2;
    const sp = 60 + state.rng() * 260;
    state.particles.push({
      x: gx + (state.rng() - 0.5) * 40,
      y: GOAL_Y + (state.rng() - 0.5) * 120,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 120,
      life: 1.1 + state.rng() * 0.9,
      age: 0,
      color: state.rng() < 0.5 ? TEAMS[team].shirt : '#ffd23f',
      size: 3 + state.rng() * 4,
    });
  }
}

/** Ball out of play: throw-in off a sideline, goal kick off a goal line. */
function handleOut(state, side) {
  const b = state.ball;
  const other = 1 - b.lastTouch;
  if (side === 'top' || side === 'bottom') {
    b.x = clamp(b.x, FIELD.x + 10, FIELD.x + FIELD.width - 10);
    b.y = side === 'top' ? FIELD.y + 4 : FIELD.y + FIELD.height - 4;
  } else {
    // Goal kick: the defending keeper takes it from inside their own box.
    const defending = side === 'left' ? 0 : 1;
    const gk = state.players[defending * 5];
    b.x = defending === 0 ? FIELD.x + 90 : FIELD.x + FIELD.width - 90;
    b.y = GOAL_Y;
    gk.x = b.x;
    gk.y = b.y;
    for (const p of state.players) p.hasBall = false;
    gk.hasBall = true;
    gk.heldSince = state.time;
    state.controlled = other === 0 ? nearestOutfield(state, 0, b.x, b.y) : 4;
    state.events.push({ type: EVENT_OUT, side, team: defending });
    return;
  }
  b.vx = 0;
  b.vy = 0;
  b.vz = 0;
  b.z = 0;
  for (const p of state.players) p.hasBall = false;
  const taker = state.players[other * 5 + nearestOutfield(state, other, b.x, b.y) % 5];
  taker.x = b.x;
  taker.y = b.y + (side === 'top' ? 14 : -14);
  taker.hasBall = true;
  taker.heldSince = state.time;
  state.controlled = other === 0 ? taker.index + other * 5 : 4;
  state.events.push({ type: EVENT_OUT, side, team: other });
}

/** One fixed step of the match. `input` is the human control state (see input.js). */
export function updateWorld(state, input, dt) {
  state.events.length = 0;
  state.phaseTime += dt;
  state.excitement = Math.max(0.22, state.excitement - dt * 0.12);
  state.shake = Math.max(0, state.shake - dt * 26);
  if (state.passFlash > 0) state.passFlash -= dt;
  for (const pt of state.particles) {
    pt.age += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 300 * dt;
  }
  state.particles = state.particles.filter((pt) => pt.age < pt.life);

  if (state.phase === PHASE_GOAL && state.phaseTime >= MATCH.goalCelebrateSeconds) {
    state.banner = null;
    resetKickoff(state, kickoffSide(state, state.lastScorer));
    state.phase = PHASE_PLAY;
    state.phaseTime = 0;
    state.events.push({ type: EVENT_KICKOFF, team: state.kickoffTeam });
  } else if (state.phase === PHASE_HALFTIME && state.phaseTime >= MATCH.halftimeSeconds) {
    state.half = 2;
    state.clock = 0;
    state.banner = null;
    resetKickoff(state, 1);
    state.phase = PHASE_PLAY;
    state.phaseTime = 0;
    state.events.push({ type: EVENT_KICKOFF, team: 1 });
  } else if (state.phase !== PHASE_PLAY) {
    return state.events;
  }

  state.clock += dt;
  state.time += dt;
  const carrier = state.players.find((p) => p.hasBall);
  const moves = decideTeamMoves(state, input, carrier);
  stepPhysics(state, moves, dt);

  // The ball trail: a pass that travels and a shot that rises both leave one.
  state.trail.push({ x: state.ball.x, y: state.ball.y, z: state.ball.z });
  if (state.trail.length > 22) state.trail.shift();

  // Goal? The ball crossed a goal line inside the mouth and under the bar.
  const b = state.ball;
  if (b.x < FIELD.x - GOAL.depth && Math.abs(b.y - GOAL_Y) < GOAL.mouthHalf && b.z < GOAL.crossbarZ) {
    scoreGoal(state, 1);
  } else if (b.x > FIELD.x + FIELD.width + GOAL.depth && Math.abs(b.y - GOAL_Y) < GOAL.mouthHalf && b.z < GOAL.crossbarZ) {
    scoreGoal(state, 0);
  } else if (b.x < FIELD.x - GOAL.depth - 6 || b.x > FIELD.x + FIELD.width + GOAL.depth + 6) {
    // Through the goal and out the back — a shot over the bar or a ball that
    // rolled behind the net: goal kick, never a dead ball nobody can reach.
    handleOut(state, b.x < FIELD.x ? 'left' : 'right');
  } else if (b.y < FIELD.y - 6 || b.y > FIELD.y + FIELD.height + 6) {
    handleOut(state, b.y < FIELD.y ? 'top' : 'bottom');
  } else if ((b.x < FIELD.x - 6 && Math.abs(b.y - GOAL_Y) >= GOAL.mouthHalf) || (b.x > FIELD.x + FIELD.width + 6 && Math.abs(b.y - GOAL_Y) >= GOAL.mouthHalf)) {
    handleOut(state, b.x < FIELD.x ? 'left' : 'right');
  }

  // The clock decides halves and full time.
  if (state.phase === PHASE_PLAY && state.clock >= MATCH.halfSeconds) {
    if (state.half === 1) {
      state.phase = PHASE_HALFTIME;
      state.phaseTime = 0;
      state.banner = { text: 'HALF TIME', sub: `${TEAMS[0].name} ${state.score[0]} : ${state.score[1]} ${TEAMS[1].name}`, until: MATCH.halftimeSeconds };
      state.events.push({ type: EVENT_HALF });
      state.events.push({ type: EVENT_WHISTLE });
    } else {
      state.phase = PHASE_FULLTIME;
      state.phaseTime = 0;
      const winner = state.score[0] === state.score[1] ? -1 : state.score[0] > state.score[1] ? 0 : 1;
      state.banner = {
        text: 'FULL TIME',
        sub: winner === -1 ? `A draw — ${state.score[0]} : ${state.score[1]}` : `${TEAMS[winner].name} win ${state.score[0]} : ${state.score[1]}`,
        until: Infinity,
      };
      state.events.push({ type: EVENT_FULL });
      state.events.push({ type: EVENT_WHISTLE });
    }
  }
  return state.events;
}

/** Start a fresh match from the title screen. */
export function startMatch(state) {
  state.score = [0, 0];
  state.half = 1;
  state.clock = 0;
  state.stats = { passes: [0, 0], shots: [0, 0], steals: [0, 0] };
  state.particles.length = 0;
  state.excitement = 0.4;
  resetKickoff(state, 0);
  state.phase = PHASE_PLAY;
  state.phaseTime = 0;
  state.events.push({ type: EVENT_KICKOFF, team: 0 });
}
