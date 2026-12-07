# Ember Strikers — NOTES

Entry title: **Ember Strikers — Passing, Stamina Tactics & Roaring Crowd Soccer**

A complete 5-a-side soccer game: Ember FC (ember-orange) vs Teal Tide (teal),
2 halves × 90 seconds, keyboard (WASD/arrows, X pass, hold Space to shoot,
Shift sprint) and mouse (click to pass toward the click). All code, art, names
and sounds are original and written in this session. No commercial game's
names, characters, art, music or levels are copied.

## Judge criteria (in order, verbatim from the bounty)

1. A complete soccer game, shown in screenshots of the game itself: a pitch,
   two goals, two teams, a ball, a scoreboard and a clock, with a match that
   can end.
2. Fun and depth: passing, pressing, shooting and stamina that reward shaping
   a move rather than chasing the ball.
3. Feel and polish: a pass that travels, a shot that rises, and a crowd that
   reacts to the ball crossing the line.
4. Look and originality: a pitch with marked areas, readable kits, a ball
   that reads at speed, and a scoreboard. Original names/art — never copy a
   commercial game.
5. Structure: the game's own source split into files with one clear job each,
   named for what they do.

## 10 candidate screenshot compositions (scored 1–5 per criterion, in order)

Criterion 5 is scored 3 for every shot: structure is judged from the source
outline, which is the same whichever frame is shown.

| # | Composition | C1 | C2 | C3 | C4 | C5 | Total |
|---|-------------|----|----|----|----|----|-------|
| 1 | Kickoff formation, ball on the spot, 0:00 | 5 | 3 | 3 | 5 | 3 | 19 |
| 2 | Open-play midfield pass with ball trail | 5 | 4 | 3 | 4 | 3 | 19 |
| 3 | GOAL! banner, confetti, jumping crowd | 5 | 4 | 5 | 5 | 3 | 22 |
| 4 | Full-time result screen with match stats | 5 | 3 | 3 | 4 | 3 | 18 |
| 5 | Title screen (name + controls) | 2 | 3 | 2 | 4 | 3 | 14 |
| 6 | Shot rising toward the top corner | 4 | 4 | 5 | 4 | 3 | 20 |
| 7 | Throw-in restart on the touchline | 4 | 3 | 2 | 4 | 3 | 16 |
| 8 | Half-time banner, 1st half score shown | 4 | 3 | 3 | 4 | 3 | 17 |
| 9 | Goalkeeper parry, rebound scramble | 4 | 5 | 4 | 4 | 3 | 20 |
| 10 | Sprint duel down the wing, stamina bar lit | 4 | 5 | 3 | 4 | 3 | 19 |

Captured (best 4 by what they prove, not only by total): **1-kickoff** (the
cover — the whole game at a glance: pitch, both goals, both teams, ball,
scoreboard, clock), **2-play** (depth: a pass travelling with its trail while
both teams shape up), **3-goal** (feel: the GOAL! banner, confetti, the crowd
jumping, ball in the net), **4-fulltime** (the match can end: result, stats,
restart). Candidates 6 and 9 scored well but show moments the goal frame
already covers; candidate 4 was picked over them because criterion 1
explicitly asks for a match that can end, and only the full-time frame proves
it. Every screenshot is a real render of the game's own code in a browser
(`?shot=kickoff|play|goal|fulltime&seed=1`, staged by playing the match
forward with the autopilot — never posed, never edited).

## Design decisions

- **Depth before chasing.** Passing leads the receiver's run; a pass is a
  decision (1.2 s cooldown) and the passer cannot trap it straight back.
  Defenders jockey goalside instead of swarming the carrier, so a dribble can
  beat a man; tackles are a real chance while tight, not a certainty.
  Sprint drains stamina and tired legs are slower (×0.78 under 22), so a
  sprint is spent, not held.
- **Shooting is a choice.** Hold Space to charge (power 0.25–1): a harder
  shot flies faster and rises higher; a shot from range is the right call,
  dribbling to the goal line walks into the keeper. Keepers read the shot,
  dive at a guessed point on its line, catch weak balls and parry rockets —
  and a parried ball is a live rebound, not a dead save.
- **Feel.** Every pass and shot leaves a trail; a shot rises with a shadow
  that stays on the ground; a goal shakes the screen, fires confetti, spikes
  the crowd (the stands jump), and sounds a synthesised cheer and whistle
  (WebAudio, no files). Throw-ins and goal kicks restart play; a shot over
  the bar is a goal kick, never a dead ball.
- **The match ends.** 2 × 90 s halves, half-time, kickoff after every goal,
  full-time screen with the result and match stats (passes, shots, steals),
  Enter to play again.
- **Determinism.** All play logic runs on a seeded RNG (mulberry32) at a
  fixed 1/60 s step; the same seed replays the same match. Screenshots are
  reproducible from `?shot=…&seed=1`.

## Structure (criterion 5)

```
game/index.html        the page: canvas + module entry point
game/src/config.js     every tunable number (pitch, teams, speeds, stamina)
game/src/random.js     seeded RNG and small helpers
game/src/world.js      match state, kickoff, goals, outs, clock, halves
game/src/input.js      keyboard + mouse, shot charging
game/src/physics.js    ball, dribbling, passing, shooting, tackling, posts
game/src/ai.js         support runs, pressing, marking, keepers, autopilot
game/src/audio.js      synthesised whistle, kick, crowd (WebAudio, no files)
game/src/render.js     pitch, stands, crowd, players, ball, scoreboard
game/src/shots.js      deterministic screenshot scenes (?shot=…)
game/src/main.js       game loop, screens, shot mode
main.ts                hands the entry in (copies game/ + screenshots/, writes dossier.json)
vendor/makefun-game.ts the kit's library, unchanged
```

## Verification (7 Dec 2026, headless Chrome 159)

- Play-test (CDP, 12 s of live play with keys): PASS — no console errors,
  no failed requests, no external requests; clock advances; passes, shots
  and steals happen; the game runs from `node serve.ts` at localhost:8080.
- Balance sim (Node, 8 autopilot matches, seed 1–8): ~2.1 goals/match,
  ~29 shots, ~105 passes, ~21 steals per match; both teams score.
- Screenshots verified by eye: all four show the pitch, both goals, both
  teams, the ball, the scoreboard and the clock. JPEG 1280×800, each
  141–175 KiB (cap 256 KiB).
- `main.ts` run twice (MAKEFUN_OUTPUT_DIR=out): byte-identical output
  (see BUILD-LOG.md). Kit `check` run: see BUILD-LOG.md — transcript
  checks are the parent's step (bundle + submit), not this build's.
- No network requests: every script is a relative file under game/,
  no libraries, no fonts, no audio files (WebAudio synthesis only).
