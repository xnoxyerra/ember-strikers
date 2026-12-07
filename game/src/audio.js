// Synthesised sound only — no audio files, no network. A whistle (two tones),
// a kick thump, and a crowd cheer made of filtered noise. The context is created
// on the first user gesture; before that every call is a safe no-op.
let ctx = null;
let crowdGain = null;
let crowdOn = false;

function ensure() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a user gesture (kickoff click / keypress) so the browser allows sound. */
export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

function tone(freq, start, duration, type, volume) {
  const c = ensure();
  if (!c) return;
  try {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, c.currentTime + start);
    gain.gain.setValueAtTime(0, c.currentTime + start);
    gain.gain.linearRampToValueAtTime(volume, c.currentTime + start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + start + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(c.currentTime + start);
    osc.stop(c.currentTime + start + duration + 0.05);
  } catch {
    // Sound is garnish: never let it break the game.
  }
}

/** The referee's whistle: one blast, or two short blasts for half/full time. */
export function whistle(blasts = 1) {
  for (let i = 0; i < blasts; i += 1) {
    tone(2350, i * 0.28, 0.22, 'square', 0.08);
    tone(2480, i * 0.28, 0.22, 'sine', 0.05);
  }
}

/** A boot on the ball: a low thump whose pitch follows the shot power. */
export function kick(power = 0.5) {
  const c = ensure();
  if (!c) return;
  try {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 + power * 60, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(48, c.currentTime + 0.12);
    gain.gain.setValueAtTime(0.22 + power * 0.15, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.16);
  } catch {}
}

/** The crowd roars: a swell of filtered noise that fades over a few seconds. */
export function cheer() {
  const c = ensure();
  if (!c) return;
  try {
    const length = Math.floor(c.sampleRate * 2.2);
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.6;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.28, c.currentTime + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 2.2);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start();
  } catch {}
}

/** Low crowd bed under play: a quiet looped noise wash, started once. */
export function startCrowdBed() {
  const c = ensure();
  if (!c || crowdOn) return;
  try {
    const length = Math.floor(c.sampleRate * 2);
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * 0.35;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    crowdGain = c.createGain();
    crowdGain.gain.value = 0.035;
    src.connect(filter);
    filter.connect(crowdGain);
    crowdGain.connect(c.destination);
    src.start();
    crowdOn = true;
  } catch {}
}

/** The crowd bed follows the excitement: louder after a goal, quieter in a lull. */
export function setCrowdLevel(level) {
  if (crowdGain && ctx) crowdGain.gain.linearRampToValueAtTime(0.02 + level * 0.06, ctx.currentTime + 0.5);
}
