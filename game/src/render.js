// Everything the eye sees: the striped pitch and its markings, the stands and the
// crowd, the goals, the players and the ball, the scoreboard, and the banners.
// Drawing never mutates the world; it reads state and the clock.
import { BALL, FIELD, GOAL, GOAL_Y, PLAYER, TEAMS, VIEW } from './config.js';
import { clamp } from './random.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME, PHASE_TITLE } from './world.js';

const STRIPE_A = '#3da35a';
const STRIPE_B = '#35944f';
const LINE = 'rgba(255,255,255,0.92)';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPitch(ctx) {
  // Mowing stripes.
  const stripes = 12;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? STRIPE_A : STRIPE_B;
    ctx.fillRect(FIELD.x + (i * FIELD.width) / stripes, FIELD.y, FIELD.width / stripes + 1, FIELD.height);
  }
  ctx.strokeStyle = LINE;
  ctx.fillStyle = LINE;
  ctx.lineWidth = 3;
  // Boundary, halfway line, centre circle and spot.
  ctx.strokeRect(FIELD.x, FIELD.y, FIELD.width, FIELD.height);
  ctx.beginPath();
  ctx.moveTo(FIELD.x + FIELD.width / 2, FIELD.y);
  ctx.lineTo(FIELD.x + FIELD.width / 2, FIELD.y + FIELD.height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(FIELD.x + FIELD.width / 2, GOAL_Y, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(FIELD.x + FIELD.width / 2, GOAL_Y, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes, six-yard boxes, penalty spots, corner arcs.
  const boxW = 132;
  const boxH = 330;
  const sixW = 52;
  const sixH = 200;
  for (const side of [0, 1]) {
    const x0 = side === 0 ? FIELD.x : FIELD.x + FIELD.width - boxW;
    ctx.strokeRect(x0, GOAL_Y - boxH / 2, boxW, boxH);
    const sx0 = side === 0 ? FIELD.x : FIELD.x + FIELD.width - sixW;
    ctx.strokeRect(sx0, GOAL_Y - sixH / 2, sixW, sixH);
    const spotX = side === 0 ? FIELD.x + 96 : FIELD.x + FIELD.width - 96;
    ctx.beginPath();
    ctx.arc(spotX, GOAL_Y, 4, 0, Math.PI * 2);
    ctx.fill();
    const cx = side === 0 ? FIELD.x : FIELD.x + FIELD.width;
    const cyTop = FIELD.y;
    const cyBot = FIELD.y + FIELD.height;
    ctx.beginPath();
    ctx.arc(cx, cyTop, 18, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cyBot, 18, side === 0 ? -Math.PI / 2 : Math.PI, side === 0 ? 0 : Math.PI * 1.5);
    ctx.stroke();
  }
  // Penalty arcs outside the boxes.
  for (const side of [0, 1]) {
    const cx = side === 0 ? FIELD.x + 96 : FIELD.x + FIELD.width - 96;
    ctx.beginPath();
    ctx.arc(cx, GOAL_Y, 62, side === 0 ? -0.93 : Math.PI - 0.93, side === 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
  }
}

function drawGoals(ctx) {
  for (const side of [0, 1]) {
    const x0 = side === 0 ? FIELD.x - GOAL.depth : FIELD.x + FIELD.width;
    // Net: a pale mesh inside the mouth.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x0, GOAL_Y - GOAL.mouthHalf, GOAL.depth, GOAL.mouthHalf * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i += 1) {
      const y = GOAL_Y - GOAL.mouthHalf + (i * GOAL.mouthHalf * 2) / 6;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x0 + GOAL.depth, y);
      ctx.stroke();
    }
    for (let i = 1; i < 3; i += 1) {
      const x = x0 + (i * GOAL.depth) / 3;
      ctx.beginPath();
      ctx.moveTo(x, GOAL_Y - GOAL.mouthHalf);
      ctx.lineTo(x, GOAL_Y + GOAL.mouthHalf);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side === 0 ? FIELD.x : FIELD.x + FIELD.width, GOAL_Y - GOAL.mouthHalf);
    ctx.lineTo(side === 0 ? FIELD.x : FIELD.x + FIELD.width, GOAL_Y + GOAL.mouthHalf);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const py of [GOAL_Y - GOAL.mouthHalf, GOAL_Y + GOAL.mouthHalf]) {
      ctx.beginPath();
      ctx.arc(side === 0 ? FIELD.x : FIELD.x + FIELD.width, py, GOAL.postRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawStands(ctx, state, now) {
  ctx.fillStyle = '#1d2b33';
  ctx.fillRect(0, 64, VIEW.width, 42);
  ctx.fillRect(0, 696, VIEW.width, 42);
  ctx.fillRect(0, 110, 144, 580);
  ctx.fillRect(1136, 110, 144, 580);
  // The crowd: dots that bob with the excitement — they jump when a goal goes in.
  const jump = state.excitement;
  for (const dot of state.crowd) {
    const bob = Math.sin(now / 260 + dot.phase) * (1 + jump * 7);
    ctx.fillStyle = dot.color;
    ctx.fillRect(dot.x - 2.5, dot.y - 2.5 + bob * jump * 0.9, 5, 5);
  }
}

function drawScoreboard(ctx, state) {
  const w = 560;
  const h = 48;
  const x = (VIEW.width - w) / 2;
  const y = 8;
  ctx.fillStyle = 'rgba(10,16,12,0.88)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();
  const mins = Math.floor(state.clock / 60);
  const secs = Math.floor(state.clock % 60);
  const clock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const halfLabel = state.phase === PHASE_FULLTIME ? 'FT' : state.half === 1 ? '1ST' : '2ND';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = TEAMS[0].shirt;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('EMBER FC', x + 92, y + h / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`${state.score[0]}  –  ${state.score[1]}`, x + w / 2, y + h / 2 + 1);
  ctx.fillStyle = TEAMS[1].shirt;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('TEAL TIDE', x + w - 92, y + h / 2);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText(`${clock}  ${halfLabel}`, x + w / 2, y + h - 2);
  // Thin stamina bar for the controlled player, bottom-left over the stands.
  const me = state.players[state.controlled];
  if (me && state.phase !== PHASE_TITLE) {
    const bx = 16;
    const by = 756;
    const bw = 170;
    ctx.fillStyle = 'rgba(10,16,12,0.8)';
    roundRect(ctx, bx, by, bw + 64, 26, 8);
    ctx.fill();
    ctx.fillStyle = me.stamina > 40 ? '#7ee787' : me.stamina > 20 ? '#ffd23f' : '#ff6b5e';
    roundRect(ctx, bx + 66, by + 9, bw * (me.stamina / 100), 8, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    roundRect(ctx, bx + 66, by + 9, bw, 8, 4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`STAMINA #${me.number}`, bx + 8, by + 14);
  }
}

function drawPlayers(ctx, state) {
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    const team = TEAMS[p.team];
    const isControlled = state.players.indexOf(p) === state.controlled && p.team === 0;
    // Ring under the controlled player, arrow to the pass target.
    if (isControlled && state.phase !== PHASE_TITLE) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER.radius - 14);
      ctx.lineTo(p.x - 5, p.y - PLAYER.radius - 22);
      ctx.lineTo(p.x + 5, p.y - PLAYER.radius - 22);
      ctx.closePath();
      ctx.fill();
    }
    // Shadow, body, shirt stripe, number.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + PLAYER.radius - 2, PLAYER.radius, PLAYER.radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.shirtDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius - 1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - PLAYER.radius + 3, p.y);
    ctx.lineTo(p.x + PLAYER.radius - 3, p.y);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y - 1);
    // Facing tick: which way the player is running.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(p.face) * (PLAYER.radius - 2), p.y + Math.sin(p.face) * (PLAYER.radius - 2));
    ctx.lineTo(p.x + Math.cos(p.face) * (PLAYER.radius + 5), p.y + Math.sin(p.face) * (PLAYER.radius + 5));
    ctx.stroke();
    // Sprinting players puff a little dust.
    if (p.sprinting) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(p.x - Math.cos(p.face) * 14, p.y - Math.sin(p.face) * 14, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Pass target flash: a ring on the receiver while the ball travels.
  if (state.passFlash > 0 && state.passTarget >= 0) {
    const t = state.players[state.passTarget];
    if (t) {
      ctx.strokeStyle = `rgba(255,210,63,${clamp(state.passFlash, 0, 1)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(t.x, t.y, PLAYER.radius + 9, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  // Trail: the pass that travels and the shot that rises both leave one.
  for (let i = 0; i < state.trail.length; i += 1) {
    const t = state.trail[i];
    const a = (i / state.trail.length) * 0.4;
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - (t.z || 0), 3 + (i / state.trail.length) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Ground shadow, then the ball lifted by its height.
  const lift = b.z;
  const scale = 1 + lift / 220;
  ctx.fillStyle = `rgba(0,0,0,${(0.35 - lift / 900).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + 4, BALL.radius * (1 - lift / 800), BALL.radius * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  const by = b.y - lift;
  ctx.fillStyle = '#f8f8f2';
  ctx.beginPath();
  ctx.arc(b.x, by, BALL.radius * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(b.x, by, BALL.radius * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#222222';
  ctx.beginPath();
  ctx.arc(b.x, by, 2.4 * scale, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 + 0.6;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * BALL.radius * 0.62 * scale, by + Math.sin(a) * BALL.radius * 0.62 * scale, 1.4 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles(ctx, state) {
  for (const pt of state.particles) {
    ctx.globalAlpha = clamp(1 - pt.age / pt.life, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
}

function drawBanner(ctx, state) {
  // Full time has its own screen; the banner would print the title twice.
  if (!state.banner || state.phase === PHASE_FULLTIME) return;
  const { text, sub } = state.banner;
  const cx = VIEW.width / 2;
  const cy = 300;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,14,10,0.55)';
  roundRect(ctx, cx - 330, cy - 78, 660, 156, 18);
  ctx.fill();
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 74px system-ui, sans-serif';
  ctx.fillText(text, cx, cy - 18);
  if (sub) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(sub, cx, cy + 42);
  }
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(6,12,8,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('EMBER STRIKERS', VIEW.width / 2, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('Passing, stamina tactics & a roaring crowd — 5-a-side soccer', VIEW.width / 2, 272);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#d8e6da';
  ctx.fillText('EMBER FC  vs  TEAL TIDE  •  2 halves × 90 seconds  •  first to the final whistle wins', VIEW.width / 2, 316);
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillText('Move  WASD / arrows      Pass  X or click      Shoot  hold SPACE, release to strike', VIEW.width / 2, 392);
  ctx.fillText('Sprint  SHIFT (drains stamina)      Switch player happens automatically', VIEW.width / 2, 424);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 26px system-ui, sans-serif';
  const blink = Math.floor(performance.now() / 500) % 2 === 0;
  if (blink) ctx.fillText('Press ENTER or click to kick off', VIEW.width / 2, 500);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('Shape the move: pass to space, sprint only when it matters, shoot from the edge of the box.', VIEW.width / 2, 560);
}

function drawFulltime(ctx, state) {
  ctx.fillStyle = 'rgba(6,12,8,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const winner = state.score[0] === state.score[1] ? -1 : state.score[0] > state.score[1] ? 0 : 1;
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 72px system-ui, sans-serif';
  ctx.fillText('FULL TIME', VIEW.width / 2, 240);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.fillText(`${TEAMS[0].name}  ${state.score[0]}  –  ${state.score[1]}  ${TEAMS[1].name}`, VIEW.width / 2, 320);
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillStyle = '#d8e6da';
  ctx.fillText(
    winner === -1 ? 'Honours even — a draw after two hard halves.' : `${TEAMS[winner].name} take the match.`,
    VIEW.width / 2,
    372,
  );
  ctx.fillText(
    `Passes  ${state.stats.passes[0]} – ${state.stats.passes[1]}      Shots  ${state.stats.shots[0]} – ${state.stats.shots[1]}      Steals  ${state.stats.steals[0]} – ${state.stats.steals[1]}`,
    VIEW.width / 2,
    420,
  );
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 24px system-ui, sans-serif';
  if (Math.floor(performance.now() / 500) % 2 === 0) ctx.fillText('Press ENTER to play again', VIEW.width / 2, 500);
}

function drawControlsHint(ctx, state) {
  if (state.phase !== PHASE_TITLE && state.clock < 6 && state.half === 1) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('WASD move   •   X / click pass   •   hold SPACE shoot   •   SHIFT sprint', VIEW.width / 2, 786);
  }
}

/** Draw one frame. `now` is a millisecond clock for crowd bobbing and blinking. */
export function draw(ctx, state, now) {
  ctx.save();
  if (state.shake > 0.5) {
    const s = state.shake;
    ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
  }
  ctx.fillStyle = '#0b1f14';
  ctx.fillRect(-20, -20, VIEW.width + 40, VIEW.height + 40);
  drawStands(ctx, state, now);
  drawPitch(ctx);
  drawGoals(ctx);
  drawPlayers(ctx, state);
  drawBall(ctx, state);
  drawParticles(ctx, state);
  ctx.restore();
  drawScoreboard(ctx, state);
  drawBanner(ctx, state);
  drawControlsHint(ctx, state);
  if (state.phase === PHASE_TITLE) drawTitle(ctx, state);
  if (state.phase === PHASE_FULLTIME) drawFulltime(ctx, state);
  if (state.phase === PHASE_HALFTIME) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Second half kicks off shortly — TEAL TIDE to kick off', VIEW.width / 2, 786);
  }
}
