// Ember Strikers — entry point. Owns the game loop, the screens, and the
// ?shot= deterministic screenshot mode. The match itself lives in world.js.
import { STEP, VIEW } from './config.js';
import { consumeInput, createInput } from './input.js';
import { cheer, kick, setCrowdLevel, startCrowdBed, unlockAudio, whistle } from './audio.js';
import { draw } from './render.js';
import { stageShot } from './shots.js';
import {
  EVENT_FULL,
  EVENT_GOAL,
  EVENT_HALF,
  EVENT_KICKOFF,
  EVENT_WHISTLE,
  PHASE_FULLTIME,
  PHASE_TITLE,
  createWorld,
  startMatch,
  updateWorld,
} from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const status = document.getElementById('status');

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 1) || 1;

let state;
let last = performance.now();
let acc = 0;

function announce(text) {
  if (status) status.textContent = text;
}

function handleEvents(events) {
  for (const ev of events) {
    if (ev.type === EVENT_GOAL) {
      cheer();
      announce(`Goal! ${ev.team === 0 ? 'Ember FC' : 'Teal Tide'} score.`);
    } else if (ev.type === EVENT_HALF || ev.type === EVENT_FULL) {
      whistle(2);
      announce(ev.type === EVENT_HALF ? 'Half time.' : 'Full time.');
    } else if (ev.type === EVENT_KICKOFF) {
      whistle(1);
      announce('Kick off.');
    } else if (ev.type === EVENT_WHISTLE) {
      whistle(1);
    }
  }
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  while (acc >= STEP) {
    acc -= STEP;
    if (state.phase === PHASE_TITLE) {
      if (input.enterPressed || input.clickStart) {
        unlockAudio();
        startCrowdBed();
        startMatch(state);
        whistle(1);
        announce('Kick off. Ember FC versus Teal Tide.');
      }
    } else if (state.phase === PHASE_FULLTIME) {
      if (input.enterPressed) {
        startMatch(state);
        whistle(1);
      }
    } else {
      // Charge the shot while Space is held; release fires it.
      if (input.charging) {
        const held = (performance.now() - input.chargeStart) / 1000;
        state.shotCharge = Math.min(1, 0.25 + held * 0.55);
        state.chargingShot = true;
      } else {
        state.shotCharge = 0;
        state.chargingShot = false;
      }
      const hadPass = input.passPressed;
      const hadShot = input.shootReleased;
      const events = updateWorld(state, input, STEP);
      if (hadPass) kick(0.4);
      if (hadShot) kick(input.shotPower);
      handleEvents(events);
      setCrowdLevel(state.excitement);
    }
    consumeInput(input);
  }
  draw(ctx, state, now);
  requestAnimationFrame(frame);
}

const input = createInput(canvas);

// Read-only handle for automated play-testing (never used by the game itself).
Object.defineProperty(window, '__ember', {
  value: { get state() { return state; }, get input() { return input; } },
});

// Screenshot mode: stage the named scene and draw one frame — no loop, no input.
if (shotName) {
  state = stageShot(shotName, seed);
  draw(ctx, state, 1200);
  document.title = `Ember Strikers — ${shotName}`;
} else {
  state = createWorld(20261207);
  requestAnimationFrame(frame);
}
