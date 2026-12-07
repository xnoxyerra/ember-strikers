// Deterministic screenshot scenes: each one plays the real match forward from a
// fresh world with the autopilot steering, so every frame is what a short game
// really looks like and the same seed always gives the same frame.
//   ?shot=kickoff — the opening whistle, teams set, ball on the spot
//   ?shot=play    — mid-match, ball moving up the pitch
//   ?shot=goal    — the moment a goal goes in: banner, confetti, jumping crowd
//   ?shot=fulltime — the final whistle and the result
import { STEP } from './config.js';
import { autopilotInput } from './ai.js';
import { createWorld, PHASE_FULLTIME, PHASE_GOAL, startMatch, updateWorld } from './world.js';

const SAMPLE = STEP;

function stepFor(state, seconds, inputFn) {
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    updateWorld(state, inputFn(state), SAMPLE);
  }
}

/** Play forward until `cond(state)` is true, at most `maxSeconds`. Returns true if met. */
function stepUntil(state, cond, maxSeconds) {
  const steps = Math.round(maxSeconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    updateWorld(state, autopilotInput(state), SAMPLE);
    if (cond(state)) return true;
  }
  return false;
}

/**
 * Build the world for a named shot. Returns the state, already advanced to the
 * frame the screenshot should show.
 */
export function stageShot(name, seed) {
  const state = createWorld(seed);
  if (name === 'kickoff') {
    startMatch(state);
    stepFor(state, 1.2, () => ({ move: { x: 0, y: 0 }, sprint: false, passPressed: false, shootReleased: false, shotPower: 0, passAim: null }));
    return state;
  }
  if (name === 'play') {
    startMatch(state);
    stepFor(state, 24, autopilotInput);
    return state;
  }
  if (name === 'goal') {
    startMatch(state);
    // Play until a goal goes in (either side — the crowd reacts the same), then
    // hold the celebration frame while the banner and confetti are at their best.
    const scored = stepUntil(state, (s) => s.phase === PHASE_GOAL, 150);
    if (!scored) {
      // Fallback: put the ball on the edge of the box rolling at the far corner,
      // away from the keeper, then let the real goal detection fire — the frame
      // is still the game's own code scoring.
      state.ball.x = 1060;
      state.ball.y = 355;
      state.ball.z = 0;
      state.ball.vx = 680;
      state.ball.vy = -40;
      state.ball.vz = 0;
      for (const p of state.players) p.hasBall = false;
      stepUntil(state, (s) => s.phase === PHASE_GOAL, 2);
    }
    stepFor(state, 1.4, () => ({ move: { x: 0, y: 0 }, sprint: false, passPressed: false, shootReleased: false, shotPower: 0, passAim: null }));
    return state;
  }
  if (name === 'fulltime') {
    startMatch(state);
    stepUntil(state, (s) => s.phase === PHASE_FULLTIME, 400);
    return state;
  }
  return stageShot('kickoff', seed);
}
