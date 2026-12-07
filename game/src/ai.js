// Decisions: teammates making runs, opponents pressing and marking, goalkeepers
// holding their line, and the autopilot that plays the game for screenshots.
// Every move is a target point plus sprint/pass/shoot — physics.js does the rest.
import { FIELD, GOAL, GOAL_Y, PASS_COOLDOWN, TEAMS } from './config.js';
import { clamp } from './random.js';
import { MOVE_PASS, MOVE_SHOOT } from './physics.js';

const NO_ACTION = { action: null, actionTarget: null, actionPower: 0 };

function goalCentre(team) {
  return team === 0
    ? { x: FIELD.x + FIELD.width, y: GOAL_Y }
    : { x: FIELD.x, y: GOAL_Y };
}

function ownGoalCentre(team) {
  return team === 0 ? { x: FIELD.x, y: GOAL_Y } : { x: FIELD.x + FIELD.width, y: GOAL_Y };
}

/** The best teammate to pass to: open, ahead of the ball, and up the pitch. */
export function bestPassTarget(state, passer, minDist = 30) {
  const mates = state.players.filter((p) => p.team === passer.team && p !== passer && p.role !== 'GK');
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - passer.x;
    const dy = m.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < minDist || dist > 620) continue;
    // Openness: how far the nearest opponent is from the passing lane's end.
    let nearestFoe = Infinity;
    for (const f of state.players) {
      if (f.team === passer.team) continue;
      nearestFoe = Math.min(nearestFoe, Math.hypot(f.x - m.x, f.y - m.y));
    }
    const forward = TEAMS[passer.team].attacksRight ? dx : -dx;
    const score = forward * 1.1 + nearestFoe * 1.4 - dist * 0.25 + (m.role === 'FW' ? 30 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/** Aim a shot: pick a corner of the goal the keeper is not covering. */
function shotTarget(state, shooter) {
  const gk = state.players[(1 - shooter.team) * 5];
  const goalX = goalCentre(shooter.team).x;
  const farCorner = gk.y > GOAL_Y ? GOAL_Y - GOAL.mouthHalf + 16 : GOAL_Y + GOAL.mouthHalf - 16;
  const nearCorner = gk.y > GOAL_Y ? GOAL_Y + GOAL.mouthHalf - 16 : GOAL_Y - GOAL.mouthHalf + 16;
  // Shoot far corner when the keeper is off-centre, near corner otherwise.
  const useFar = Math.abs(gk.y - GOAL_Y) > 22;
  return { x: goalX, y: useFar ? farCorner : nearCorner };
}

/** A support spot for a teammate: formation home, shifted toward the ball, pushed up when we attack. */
function supportSpot(state, p) {
  const ball = state.ball;
  const attackDir = TEAMS[p.team].attacksRight ? 1 : -1;
  const push = clamp((ball.x - (FIELD.x + FIELD.width / 2)) / (FIELD.width / 2), -1, 1) * 0.36 * attackDir;
  const lane = p.role === 'FW' ? 0.42 : p.role === 'MF' ? 0.3 : 0.18;
  let x = p.homeX + push * FIELD.width * lane;
  let y = p.homeY + (ball.y - GOAL_Y) * 0.28;
  // Make a run: if the lane ahead is open, burst forward into it.
  if (p.role === 'FW' || p.role === 'MF') {
    let foeAhead = Infinity;
    for (const f of state.players) {
      if (f.team === p.team) continue;
      if (Math.abs(f.y - p.y) < 90) foeAhead = Math.min(foeAhead, (f.x - p.x) * attackDir);
    }
    if (foeAhead > 130) x += attackDir * 60;
  }
  return { x: clamp(x, FIELD.x + 24, FIELD.x + FIELD.width - 24), y: clamp(y, FIELD.y + 24, FIELD.y + FIELD.height - 24) };
}

/** Where the goalkeeper stands: on the line between the ball and their goal's centre. */
function keeperSpot(state, p) {
  const ball = state.ball;
  const goal = ownGoalCentre(p.team);
  const t = 0.16;
  const x = goal.x + (ball.x - goal.x) * t;
  const y = goal.y + (ball.y - goal.y) * t * 1.4;
  const toward = TEAMS[p.team].attacksRight ? 1 : -1;
  return {
    x: clamp(x, Math.min(goal.x, goal.x + toward * 46), Math.max(goal.x, goal.x + toward * 46)),
    y: clamp(y, GOAL_Y - 92, GOAL_Y + 92),
  };
}

/**
 * A shot is flying at the keeper's goal: where it will cross the goal line,
 * so the keeper can dive there. Null when no shot is incoming.
 */
function shotIntercept(state, p) {
  const ball = state.ball;
  if (state.players.some((q) => q.hasBall)) return null;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < 380) return null;
  const goal = ownGoalCentre(p.team);
  const towardGoal = p.team === 0 ? ball.vx < -50 : ball.vx > 50;
  if (!towardGoal) return null;
  const dist = Math.abs(goal.x - ball.x);
  if (dist > 300) return null;
  const t = dist / Math.max(1, Math.abs(ball.vx));
  const yAtGoal = ball.y + ball.vy * t;
  if (Math.abs(yAtGoal - GOAL_Y) > GOAL.mouthHalf + 30) return null;
  const toward = TEAMS[p.team].attacksRight ? 1 : -1;
  // A keeper guesses: the dive lands near the shot's line, not on it.
  const guess = yAtGoal + (state.rng() - 0.5) * 150;
  return {
    x: goal.x + toward * 14,
    y: clamp(guess, GOAL_Y - GOAL.mouthHalf + 8, GOAL_Y + GOAL.mouthHalf - 8),
  };
}

/**
 * Decide every player's move this step. `input` is the human control (see input.js);
 * the away team and the home team's off-ball players are all AI.
 * Returns moves parallel to state.players.
 */
export function decideTeamMoves(state, input, carrier) {
  const ball = state.ball;
  const moves = state.players.map(() => ({ tx: 0, ty: 0, sprint: false, ...NO_ACTION }));
  const ourBall = carrier && carrier.team === 0;
  const theirBall = carrier && carrier.team === 1;

  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    const m = moves[i];
    if (p.role === 'GK') {
      // A keeper with the ball distributes it: a short pass after a brief hold,
      // or a punt upfield to the forward. A keeper must never sit on the ball.
      if (carrier === p && state.time - p.heldSince > 0.7 && state.time - state.lastPassAt >= PASS_COOLDOWN) {
        // Clear it upfield: a keeper's distribution is a long ball to a mate
        // 250px or more away, never a short pass a presser can steal at once.
        const mate = bestPassTarget(state, p, 250) ?? state.players[p.team * 5 + 4];
        m.action = MOVE_PASS;
        m.actionTarget = mate;
        m.tx = p.x;
        m.ty = p.y;
        continue;
      }
      const spot = keeperSpot(state, p);
      m.tx = spot.x;
      m.ty = spot.y;
      // Dive: a shot is flying at this goal — sprint to where it will cross.
      const dive = shotIntercept(state, p);
      if (dive) {
        m.tx = dive.x;
        m.ty = dive.y;
        m.sprint = true;
      }
      // A keeper rushes a loose ball rolling at their feet.
      if (!carrier && Math.hypot(ball.x - p.x, ball.y - p.y) < 90 && ball.z < 20) {
        m.tx = ball.x;
        m.ty = ball.y;
      }
      continue;
    }

    if (carrier === p) {
      if (p.team === 1) {
        // AI carrier: dribble at goal, pass when pressed, shoot when in range.
        const goal = goalCentre(1);
        const distGoal = Math.hypot(goal.x - p.x, goal.y - p.y);
        const press = nearestFoeDistance(state, p);
        const canPass = state.time - state.lastPassAt >= PASS_COOLDOWN;
        // Shoot from range: dribbling to the goal line only walks into the keeper,
        // who already stands between the ball and the goal.
        if (distGoal < 300 && Math.abs(p.y - GOAL_Y) < 210) {
          m.action = MOVE_SHOOT;
          m.actionTarget = shotTarget(state, p);
          m.actionPower = clamp(0.55 + (300 - distGoal) / 400, 0.3, 1);
          m.tx = p.x;
          m.ty = p.y;
        } else if (press < 45 && canPass) {
          const mate = bestPassTarget(state, p);
          if (mate) {
            m.action = MOVE_PASS;
            m.actionTarget = mate;
            m.tx = p.x;
            m.ty = p.y;
          } else {
            m.tx = goal.x;
            m.ty = clamp(p.y + (GOAL_Y - p.y) * 0.2, FIELD.y + 40, FIELD.y + FIELD.height - 40);
            m.sprint = p.stamina > 30;
          }
        } else {
          // Dribble at goal, veering away from the nearest presser.
          const foe = nearestFoe(state, p);
          let vy = (GOAL_Y - p.y) * 0.25;
          if (foe) vy += (p.y - foe.y) * 0.6;
          m.tx = goal.x;
          m.ty = clamp(p.y + vy, FIELD.y + 40, FIELD.y + FIELD.height - 40);
          m.sprint = distGoal > 420 && p.stamina > 45;
        }
      } else {
        // Human carrier: the human's keys steer; the AI only picks the pass target.
        m.tx = p.x + input.move.x * 60;
        m.ty = p.y + input.move.y * 60;
        m.sprint = input.sprint;
        if (input.passPressed) {
          const mate = input.passAim ? passTowardPoint(state, p, input.passAim) : bestPassTarget(state, p);
          if (mate) {
            m.action = MOVE_PASS;
            m.actionTarget = mate;
          }
        }
        if (input.shootReleased) {
          m.action = MOVE_SHOOT;
          m.actionTarget = shotTarget(state, p);
          m.actionPower = input.shotPower;
        }
      }
      continue;
    }

    // Off the ball.
    if (p.team === 0) {
      if (i === state.controlled) {
        // The human's controlled player chases the play.
        if (!carrier || carrier.team === 1) {
          if (carrier && carrier.role === 'GK') {
            // Don't crowd the keeper: hold a pressing position off the ball
            // so the keeper has to play it out instead of being swarmed.
            const dx = p.x - ball.x;
            const dy = p.y - ball.y;
            const d = Math.hypot(dx, dy) || 1;
            m.tx = ball.x + (dx / d) * 170;
            m.ty = ball.y + (dy / d) * 170;
            m.sprint = false;
          } else {
            // Jockey: hold goalside of the ball instead of running onto the carrier.
            const j = pressTarget(state, p, carrier);
            m.tx = j.x;
            m.ty = j.y;
            m.sprint = false;
          }
        } else {
          const spot = supportSpot(state, p);
          m.tx = spot.x;
          m.ty = spot.y;
        }
        if (input.move.x !== 0 || input.move.y !== 0) {
          m.tx = p.x + input.move.x * 60;
          m.ty = p.y + input.move.y * 60;
          m.sprint = input.sprint;
        }
      } else if (ourBall) {
        const spot = supportSpot(state, p);
        m.tx = spot.x;
        m.ty = spot.y;
        m.sprint = false;
      } else {
        // Defending: the nearest outfield player presses, the rest go goalside.
        const presser = nearestOutfieldPresser(state, 0);
        if (presser === i) {
          const pt = pressTarget(state, p, carrier);
          m.tx = pt.x;
          m.ty = pt.y;
          m.sprint = Math.hypot(ball.x - p.x, ball.y - p.y) > 150;
        } else {
          const mark = markingSpot(state, p);
          m.tx = mark.x;
          m.ty = mark.y;
        }
      }
    } else {
      if (theirBall) {
        const spot = supportSpot(state, p);
        m.tx = spot.x;
        m.ty = spot.y;
      } else if (!carrier) {
        // Loose ball: the nearest away player hunts it.
        const hunter = nearestOutfieldHunter(state, 1);
        if (hunter === i) {
          m.tx = ball.x;
          m.ty = ball.y;
          m.sprint = true;
        } else {
          const mark = markingSpot(state, p);
          m.tx = mark.x;
          m.ty = mark.y;
        }
      } else {
        const presser = nearestOutfieldPresser(state, 1);
        if (presser === i) {
          const pt = pressTarget(state, p, carrier);
          m.tx = pt.x;
          m.ty = pt.y;
          m.sprint = Math.hypot(ball.x - p.x, ball.y - p.y) > 150;
        } else {
          const mark = markingSpot(state, p);
          m.tx = mark.x;
          m.ty = mark.y;
        }
      }
    }
  }
  return moves;
}

/** Where a presser runs: the ball — or, when the keeper has it, a spot 170px off,
 * so the press never swarms the keeper in their own box. */
function pressTarget(state, p, carrier) {
  const ball = state.ball;
  if (carrier && carrier.role === 'GK') {
    const dx = p.x - ball.x;
    const dy = p.y - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: ball.x + (dx / d) * 170, y: ball.y + (dy / d) * 170 };
  }
  return jockeySpot(state, p);
}

/**
 * Jockeying: a defender holds a spot 40px goalside of the ball instead of running
 * onto the carrier. The carrier can dribble past — but the goal stays covered —
 * so pressing contains the attack instead of forcing a pass every time.
 */
function jockeySpot(state, p) {
  const ball = state.ball;
  const goal = ownGoalCentre(p.team);
  const dx = goal.x - ball.x;
  const dy = goal.y - ball.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: ball.x + (dx / d) * 40, y: ball.y + (dy / d) * 40 };
}

function nearestFoe(state, p) {
  let best = null;
  let bestD = Infinity;
  for (const f of state.players) {
    if (f.team === p.team) continue;
    const d = Math.hypot(f.x - p.x, f.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

function nearestFoeDistance(state, p) {
  let best = Infinity;
  for (const f of state.players) {
    if (f.team === p.team) continue;
    best = Math.min(best, Math.hypot(f.x - p.x, f.y - p.y));
  }
  return best;
}

function nearestOutfieldPresser(state, team) {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    if (p.team !== team || p.role === 'GK') continue;
    const d = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function nearestOutfieldHunter(state, team) {
  return nearestOutfieldPresser(state, team);
}

/** A goalside marking spot: between the opponent you mark and your own goal. */
function markingSpot(state, p) {
  const foes = state.players.filter((f) => f.team !== p.team && f.role !== 'GK');
  let mark = foes[0];
  let bestD = Infinity;
  for (const f of foes) {
    const d = Math.hypot(f.x - p.homeX, f.y - p.homeY);
    if (d < bestD) {
      bestD = d;
      mark = f;
    }
  }
  const goal = ownGoalCentre(p.team);
  const x = mark.x + (goal.x - mark.x) * 0.25;
  const y = mark.y + (goal.y - mark.y) * 0.25;
  return { x: clamp(x, FIELD.x + 24, FIELD.x + FIELD.width - 24), y: clamp(y, FIELD.y + 24, FIELD.y + FIELD.height - 24) };
}

/** Pass toward a clicked point: the teammate nearest that direction from the passer. */
function passTowardPoint(state, passer, point) {
  const dx = point.x - passer.x;
  const dy = point.y - passer.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  let best = null;
  let bestScore = -Infinity;
  for (const m of state.players) {
    if (m.team !== passer.team || m === passer || m.role === 'GK') continue;
    const mx = m.x - passer.x;
    const my = m.y - passer.y;
    const dist = Math.hypot(mx, my);
    if (dist < 20) continue;
    const along = (mx * ux + my * uy) / dist; // 1 = straight at the click
    const score = along * 2 - dist / 500;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

/**
 * Autopilot for screenshots and demos: plays the home team with the same rules a
 * human uses — chase the ball, pass when pressed, shoot in range — so a staged
 * frame is a real game played forward, never a posed picture.
 */
export function autopilotInput(state) {
  const carrier = state.players.find((p) => p.hasBall);
  const ball = state.ball;
  const input = { move: { x: 0, y: 0 }, sprint: false, passPressed: false, shootReleased: false, shotPower: 0.6, passAim: null };
  const me = state.players[state.controlled];
  if (!me) return input;
  if (carrier === me) {
    const goal = goalCentre(0);
    const distGoal = Math.hypot(goal.x - me.x, goal.y - me.y);
    const press = nearestFoeDistance(state, me);
    const canPass = state.time - state.lastPassAt >= PASS_COOLDOWN;
    if (distGoal < 300 && Math.abs(me.y - GOAL_Y) < 210) {
      input.shootReleased = true;
      input.shotPower = clamp(0.6 + (290 - distGoal) / 500, 0.3, 1);
    } else if (press < 45 && canPass) {
      input.passPressed = true;
    } else {
      const dx = goal.x - me.x;
      const dy = clamp(me.y * 0.7 + GOAL_Y * 0.3, FIELD.y + 40, FIELD.y + FIELD.height - 40) - me.y;
      const d = Math.hypot(dx, dy) || 1;
      input.move = { x: dx / d, y: dy / d };
      input.sprint = distGoal > 400 && me.stamina > 40;
    }
  } else if (!carrier || carrier.team === 1) {
    if (carrier && carrier.role === 'GK') {
      // Hold off the keeper: press from 170px, don't run into their arms.
      const dx = me.x - ball.x;
      const dy = me.y - ball.y;
      const d = Math.hypot(dx, dy) || 1;
      const tx = ball.x + (dx / d) * 170;
      const ty = ball.y + (dy / d) * 170;
      const ddx = tx - me.x;
      const ddy = ty - me.y;
      const dd = Math.hypot(ddx, ddy) || 1;
      input.move = { x: ddx / dd, y: ddy / dd };
      input.sprint = false;
    } else {
      // Defending: jockey goalside of the ball instead of running onto the carrier.
      const gdx = FIELD.x - ball.x;
      const gdy = GOAL_Y - ball.y;
      const gd = Math.hypot(gdx, gdy) || 1;
      const jx = ball.x + (gdx / gd) * 40;
      const jy = ball.y + (gdy / gd) * 40;
      const ddx = jx - me.x;
      const ddy = jy - me.y;
      const dd = Math.hypot(ddx, ddy) || 1;
      input.move = { x: ddx / dd, y: ddy / dd };
      input.sprint = false;
    }
  } else {
    const spot = supportSpot(state, me);
    const dx = spot.x - me.x;
    const dy = spot.y - me.y;
    const d = Math.hypot(dx, dy);
    if (d > 12) input.move = { x: dx / d, y: dy / d };
  }
  return input;
}
