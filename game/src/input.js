// Keyboard and mouse: WASD/arrows to move, Shift to sprint, X/K to pass,
// hold Space to charge a shot and release to shoot, click to pass toward the
// click, Enter to start. All state is plain data; main.js reads it each step.
import { clamp } from './random.js';

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    move: { x: 0, y: 0 },
    sprint: false,
    passPressed: false, // consumed by the game step that reads it
    shootReleased: false, // consumed by the game step that reads it
    shotPower: 0,
    passAim: null, // {x, y} in canvas pixels when the last click said where to pass
    charging: false,
    chargeStart: 0,
    enterPressed: false,
    clickStart: false,
  };

  const updateMove = () => {
    const k = input.keys;
    let x = 0;
    let y = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    const d = Math.hypot(x, y) || 1;
    input.move = { x: x / d, y: y / d };
    input.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
  };

  window.addEventListener('keydown', (ev) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) ev.preventDefault();
    if (ev.repeat) return;
    input.keys.add(ev.code);
    if (ev.code === 'Space') {
      input.charging = true;
      input.chargeStart = performance.now();
    }
    if (ev.code === 'KeyX' || ev.code === 'KeyK') input.passPressed = true;
    if (ev.code === 'Enter') input.enterPressed = true;
    updateMove();
  });
  window.addEventListener('keyup', (ev) => {
    input.keys.delete(ev.code);
    if (ev.code === 'Space' && input.charging) {
      input.charging = false;
      const held = (performance.now() - input.chargeStart) / 1000;
      input.shotPower = clamp(0.25 + held * 0.55, 0.25, 1);
      input.shootReleased = true;
    }
    updateMove();
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.charging = false;
    updateMove();
  });

  canvas.addEventListener('pointerdown', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    input.passAim = { x: (ev.clientX - rect.left) * scaleX, y: (ev.clientY - rect.top) * scaleY };
    input.passPressed = true;
    input.clickStart = true;
  });
  return input;
}

/** Clear the one-shot flags after the game step has read them. */
export function consumeInput(input) {
  input.passPressed = false;
  input.shootReleased = false;
  input.enterPressed = false;
  input.clickStart = false;
  input.passAim = null;
}
