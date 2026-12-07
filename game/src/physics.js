// Ball and player movement: friction, dribbling, passing, shooting, tackling,
// posts, and the goalmouth. Pure functions over the world state.
import { BALL, FIELD, GOAL, GOAL_Y, PASS_COOLDOWN, PLAYER } from './config.js';
import { clamp } from './random.js';

export const MOVE_PASS = 'pass';
export const MOVE_SHOOT = 'shoot';

/** Where a pass aimed at `target` should lead them, given their run. */
export function passLead(target, ballPos, speed) {
  const dist = Math.hypot(target.x - ballPos.x, target.y - ballPos.y);
  const t = Math.min(0.7, dist / Math.max(1, speed));
  return { x: target.x + target.vx * t, y: target.y + target.vy * t };
}

/** Kick the ball from `from` toward `to` at `speed`, with a rising shot when `lift` > 0. */
export function kickBall(state, from, to, speed, lift) {
  const b = state.ball;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  b.vx = (dx / d) * speed;
  b.vy = (dy / d) * speed;
  b.vz = lift;
  b.z = Math.max(b.z, 0);
  for (const p of state.players) p.hasBall = false;
  state.trail.length = 0;
}

/** A player's top speed right now: sprinting costs stamina, tired legs are slower. */
export function topSpeed(p, sprinting) {
  let top = sprinting ? PLAYER.sprintSpeed : PLAYER.baseSpeed;
  if (p.stamina < PLAYER.tiredBelow) top *= PLAYER.tiredSpeedFactor;
  return top;
}

function movePlayer(p, tx, ty, sprinting, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  const top = topSpeed(p, sprinting);
  if (d > 2) {
    const want = Math.min(top, (d / dt) * 0.5);
    p.vx += ((dx / d) * want - p.vx) * Math.min(1, (PLAYER.accel / top) * dt * 4);
    p.vy += ((dy / d) * want - p.vy) * Math.min(1, (PLAYER.accel / top) * dt * 4);
    p.face = Math.atan2(dy, dx);
  } else {
    p.vx *= 0.8;
    p.vy *= 0.8;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.sprinting = sprinting && d > 4;
  if (p.sprinting) p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
  else p.stamina = Math.min(PLAYER.staminaMax, p.stamina + (d > 4 ? PLAYER.staminaRegen : PLAYER.staminaRegenIdle) * dt);
}

/** Keep every player inside the pitch (goalkeepers may step into their goalmouth). */
function clampToPitch(p) {
  p.x = clamp(p.x, FIELD.x - GOAL.depth, FIELD.x + FIELD.width + GOAL.depth);
  p.y = clamp(p.y, FIELD.y, FIELD.y + FIELD.height);
}

/** Push overlapping players apart so the pack never stacks on one spot. */
function separatePlayers(players) {
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER.radius * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

/**
 * One physics step. `moves` is an array parallel to state.players:
 * { tx, ty, sprint, action, actionTarget, actionPower } — see ai.js.
 * Returns nothing; goals and outs are read by world.js from the ball afterwards.
 */
export function stepPhysics(state, moves, dt) {
  const b = state.ball;
  const carrier = state.players.find((p) => p.hasBall);

  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    const m = moves[i];
    if (p.hasBall && carrier === p) {
      // Dribbling: the ball rides just ahead of the carrier's run.
      movePlayer(p, m.tx, m.ty, m.sprint, dt);
      const fx = Math.cos(p.face);
      const fy = Math.sin(p.face);
      b.x = p.x + fx * BALL.dribbleOffset;
      b.y = p.y + fy * BALL.dribbleOffset;
      b.z = 0;
      b.vx = p.vx;
      b.vy = p.vy;
      b.vz = 0;
    } else {
      movePlayer(p, m.tx, m.ty, m.sprint, dt);
    }
    clampToPitch(p);
  }
  separatePlayers(state.players);

  // A pass or a shot from the carrier, decided this step by the human or the AI.
  // The cooldown makes a pass a decision: the same carrier cannot ping-pong it.
  if (carrier) {
    const m = moves[state.players.indexOf(carrier)];
    if (m.action === MOVE_PASS && m.actionTarget && state.time - state.lastPassAt >= PASS_COOLDOWN) {
      const lead = passLead(m.actionTarget, b, BALL.passSpeed);
      kickBall(state, carrier, lead, BALL.passSpeed, 0);
      state.lastPassAt = state.time;
      state.lastKicker = state.players.indexOf(carrier);
      state.lastKickAt = state.time;
      state.stats.passes[carrier.team] += 1;
      state.passTarget = state.players.indexOf(m.actionTarget);
      state.passFlash = 0.9;
      carrier.hasBall = false;
      b.lastTouch = carrier.team;
    } else if (m.action === MOVE_SHOOT && m.actionTarget) {
      const power = clamp(m.actionPower ?? 0.5, 0.15, 1);
      const speed = BALL.shotMinSpeed + (BALL.shotMaxSpeed - BALL.shotMinSpeed) * power;
      const lift = BALL.liftMin + (BALL.liftMax - BALL.liftMin) * power;
      kickBall(state, carrier, m.actionTarget, speed, lift);
      state.lastKicker = state.players.indexOf(carrier);
      state.lastKickAt = state.time;
      state.stats.shots[carrier.team] += 1;
      carrier.hasBall = false;
      b.lastTouch = carrier.team;
    }
  }

  // A loose ball: roll it, let it rise and fall, and let a player trap it.
  if (!state.players.some((p) => p.hasBall)) {
    const retain = Math.exp(-BALL.friction * dt);
    b.vx *= retain;
    b.vy *= retain;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.z > 0 || b.vz > 0) {
      b.vz -= 520 * dt;
      b.z += b.vz * dt;
      if (b.z <= 0) {
        b.z = 0;
        b.vz = Math.abs(b.vz) > 90 ? -b.vz * 0.35 : 0; // a small bounce, then it settles
      }
    }
    if (Math.hypot(b.vx, b.vy) < BALL.stopSpeed && b.z === 0) {
      b.vx = 0;
      b.vy = 0;
    }

    // Posts: the ball pings off them instead of passing through.
    for (const postY of [GOAL_Y - GOAL.mouthHalf, GOAL_Y + GOAL.mouthHalf]) {
      for (const postX of [FIELD.x, FIELD.x + FIELD.width]) {
        const dx = b.x - postX;
        const dy = b.y - postY;
        const d = Math.hypot(dx, dy);
        if (d < BALL.radius + GOAL.postRadius && d > 0.01) {
          const nx = dx / d;
          const ny = dy / d;
          const dot = b.vx * nx + b.vy * ny;
          if (dot < 0) {
            b.vx -= 2 * dot * nx;
            b.vy -= 2 * dot * ny;
          }
          b.x = postX + nx * (BALL.radius + GOAL.postRadius + 0.5);
          b.y = postY + ny * (BALL.radius + GOAL.postRadius + 0.5);
        }
      }
    }

    // Trapping: the nearest player inside the trap radius takes the ball.
    // A fast ball can only be trapped by the goalkeeper or a player facing it —
    // and a rocket at the keeper is parried more often than caught: a parry
    // deflects the ball back into play for a rebound instead of a clean save.
    // The player who just kicked it cannot trap it straight back: a pass must
    // travel before anyone can take it.
    const speed = Math.hypot(b.vx, b.vy);
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < state.players.length; i += 1) {
      const p = state.players[i];
      if (i === state.lastKicker && state.time - state.lastKickAt < 0.5) continue;
      // A keeper who just parried a shot is still recovering: the rebound is live.
      if (p.role === 'GK' && p.parryAt !== undefined && state.time - p.parryAt < 0.6) continue;
      const d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    const trapRadius = b.z > 26 ? 10 : PLAYER.radius + BALL.radius + 7;
    if (best && bestD < trapRadius && (speed < 640 || best.role === 'GK')) {
      if (best.role === 'GK' && speed > 640 && state.rng() >= 0.25) {
        // A rocket at the keeper is parried, not caught: the ball is cleared
        // hard back into play, and the keeper needs a moment to recover.
        const away = best.team === 0 ? 1 : -1; // parry back out into the field
        const ang = (state.rng() - 0.5) * 1.6;
        const sp = speed * 0.75;
        b.vx = Math.cos(ang) * sp * away;
        b.vy = Math.sin(ang) * sp;
        b.vz = 120;
        b.lastTouch = best.team;
        best.parryAt = state.time;
      } else {
        best.hasBall = true;
        best.heldSince = state.time;
        b.vx = 0;
        b.vy = 0;
        b.vz = 0;
        b.z = 0;
        b.lastTouch = best.team;
        state.trail.length = 0;
        if (best.team === 0) {
          const gi = state.players.indexOf(best);
          if (best.role !== 'GK') state.controlled = gi;
        }
      }
    }
  }

  // Tackles run every step against the live carrier, loose ball or not.
  const liveCarrier = state.players.find((p) => p.hasBall);
  if (liveCarrier) {
    for (const p of state.players) {
      if (p.team === liveCarrier.team || p.role === 'GK') continue;
      const d = Math.hypot(p.x - liveCarrier.x, p.y - liveCarrier.y);
      if (d < PLAYER.tackleRadius && state.clock - p.stealAt > PLAYER.stealCooldown) {
        const winChance = 0.5 + (p.stamina > liveCarrier.stamina ? 0.2 : 0);
        // About a 35%-per-second steal chance while tight on the carrier:
        // pressing must win the ball back, or keep-ball lasts forever.
        if (state.rng() < winChance * dt * 0.6) {
          p.stealAt = state.clock;
          liveCarrier.hasBall = false;
          p.hasBall = true;
          p.heldSince = state.time;
          state.ball.lastTouch = p.team;
          state.stats.steals[p.team] += 1;
          if (p.team === 0 && p.role !== 'GK') state.controlled = state.players.indexOf(p);
          break;
        }
      }
    }
  }
}
