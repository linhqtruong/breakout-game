# Breakout

A neon Breakout in **one self-contained HTML file** — vanilla JavaScript and
Canvas 2D, zero dependencies, zero external requests. Bounce the ball off the
paddle, smash a 10-column brick wall of one-, two- and three-hit bricks plus
indestructible steel plates, explosive bricks and 400-point gem bricks, and
catch falling capsules for eight timed power-ups. The interesting part is who
holds the paddle when you don't: a **strategic Auto-AI** that predicts exactly
where the ball will cross the paddle line — wall bounces included, in closed
form — picks the most valuable brick on the wall, and *aims* each return at it
by inverting the paddle's own bounce-angle formula. The same AI runs the
attract mode that plays by itself on load, chases the power-ups it can
actually reach in the lulls, and parks under its target brick when the laser
cannons are live so the auto-fire does the work.

![Gameplay](gameplay.gif)

*Attract mode: the Auto-AI plays alone, forecasting the ball's intercept point
and steering returns toward the highest-value bricks.*

## How to run

- **Local:** open `index.html` (a redirect) or `Breakout.html` directly in any
  modern browser. No build step, no server, no install.
- **Live:** <https://linhtruong.com/game/breakout>

The game starts in attract mode with the AI playing. Click, tap or press
Space to reach the menu, choose a ball speed and start level, and play.

## Design & architecture

Everything lives in a single `Breakout.html`: a strict-mode IIFE in a
deliberately widely-compatible dialect (`var`, function declarations, no
transpile step), organised in banner-commented sections — utils, audio, DOM,
state, levels, run control, physics, power-ups, AI, update, background,
render, HUD, input, resize, main loop. Two canvases run side by side: a
background canvas (starfield, drifting nebula blobs, an aurora band, shooting
stars) and the game canvas, which fills the entire viewport — the logical
world `W × H` *is* the window size, and a resize rescales every entity.

```mermaid
graph TD
    subgraph Shell["Browser shell"]
        LOOP["Main loop<br/>requestAnimationFrame · dt clamped to 1/30 s<br/>× timeScale (slow-mo on life lost)"]
        INPUT["Input<br/>keyboard · mouse · touch"]
        RENDER["Canvas renderer<br/>bricks · paddle · balls · particles<br/>background starfield canvas"]
        AUDIO["WebAudio synth<br/>ADSR voices · noise sweeps · ambient pad"]
        STORE["localStorage<br/>per-speed records · achievements · settings"]
    end
    subgraph Core["Game core — single G state object"]
        PHYS["Ball physics<br/>substepped integration · circle-vs-AABB bricks"]
        WALL["Brick wall<br/>8 handcrafted patterns · seeded generator"]
        POW["Power-ups<br/>weighted drops · timed fx timers"]
        SCORE["Scoring<br/>tier points × level × combo × x2"]
    end
    subgraph AI["Auto-AI"]
        PRED["predictX<br/>closed-form trajectory forecast"]
        THREAT["aiThreatBall<br/>min time-to-paddle"]
        AIM["aiAimX + aiPickTarget<br/>brick valuation · inverted bounce math"]
        MOVE["aiMove<br/>0.1 s decisions · humanised error"]
    end
    INPUT --> LOOP
    LOOP --> PHYS
    PHYS --> WALL
    WALL --> POW
    WALL --> SCORE
    LOOP --> PRED
    PRED --> THREAT
    THREAT --> AIM
    AIM --> MOVE
    MOVE --> PHYS
    LOOP --> RENDER
    PHYS --> AUDIO
    SCORE --> STORE
```

### Game state flow

```mermaid
stateDiagram-v2
    [*] --> Attract : page load — AI demos the game
    Attract --> Menu : click / tap / Space
    Menu --> Playing : START (chosen speed + start level)
    Playing --> Paused : Space / P / Esc / pause button
    Paused --> Playing : resume
    Paused --> Menu : MENU
    Playing --> LevelClear : last breakable brick destroyed
    LevelClear --> Playing : 2.4 s banner, then next level
    Playing --> GameOver : last ball lost with lives counter at 0
    GameOver --> Playing : PLAY AGAIN
    GameOver --> Menu : MENU
    Playing --> Menu : M / menu button
    note right of Attract
        Demo AI never loses the run:
        a lost ball simply resets to the paddle.
        In a real run the Auto-AI is a toggle (O key)
        and plays under identical rules.
    end note
```

## Algorithms

### Trajectory prediction — `predictX`

The AI never chases the ball; it computes where the ball *will be*. For a
descending ball, `predictX` solves the intercept with the paddle line
(`py = paddle.y − 8`) analytically and folds the side walls in with the
classic mirror/unfold trick:

```text
t    = (py − ball.y) / ball.vy            (time to reach the paddle line)
span = W − 2·r                            (travel range between the walls)
px   = ball.x + ball.vx · t               (unfolded landing position)
m    = px − r  folded modulo 2·span
x    = r + (m > span ? 2·span − m : m)    (reflected back into the well)
```

One modulo replaces an arbitrary number of simulated wall bounces, so the
forecast is exact for the game's constant-velocity ball (there is no gravity
or drag) and costs O(1) per ball. Balls moving upward return their current
`x` — they are not yet a threat.

### Threat selection — `aiThreatBall`

With multiball in play the AI can only guard one landing spot, so every
decision tick it scores each descending ball by time-to-paddle,
`t = (py − y) / vy`, and defends against the **smallest** `t`. If that time
is under **0.55 s** the ball is *urgent* and the AI intercepts it; otherwise
it plays opportunistically (below).

### Aiming — `aiPickTarget` + `aiAimX`

Intercepting is not enough — the AI chooses where the return goes:

- `brickValue` ranks every live brick: **gem = 4**, **explosive = 3.2**,
  otherwise its tier (a 3-hit brick is worth 3, a 1-hit brick 1).
  Indestructible steel plates score −1 and are ignored. `aiPickTarget` takes
  the highest value, breaking ties by horizontal closeness to the ball.
- `aiAimX` then **inverts the paddle physics**. In `hitPaddle`, the contact
  offset `pos ∈ [−1, 1]` sets the launch angle to `pos × 1.05` rad. The AI
  computes the angle that sends the ball from the predicted intercept to the
  target brick's centre, `ang = clamp(atan2(tx − cx, py − ty), −1.0, 1.0)`,
  and solves back for the paddle position that produces exactly that contact
  offset: `px = cx − (ang / 1.05) × (paddleHalf + ball.r)`.

### Opportunistic play — power-ups and laser parking

When no ball is urgent, `aiMove` thinks about the next few seconds instead:

- **Power-up interception.** Each falling capsule is scored by a priority
  table (`life 6, multiball 5, laser / shield / fireball 4, x2 3,
  expand / slow 2`) and chased only if it is *reachable*: the paddle's run
  time at 560 px/s must beat the capsule's fall time with 0.12 s to spare
  (`tRun < tFall − 0.12`). Unreachable capsules are ignored rather than
  chased hopelessly.
- **Laser parking.** While the laser effect is live, the paddle parks
  centred under the most valuable brick so the twin auto-cannons (a bolt pair
  every 0.32 s) chew through it.
- **Ready stance.** Otherwise it waits centred over the best brick's column.

Decisions re-run every **0.1 s**. To keep the demo human, a random aim error
is re-rolled every 0.5 s: ±3 px in attract mode, and
`max(5, 20 − 1.5 × level)` px when the AI assists a real run — the AI
literally gets sharper as the levels climb. The paddle then chases its target
with a proportional controller, velocity `clamp(d × 11, −560, 560)`.

### Ball physics and collision

- **Substepped integration.** Each frame a ball advances in
  `ceil(distance / (r × 0.9))` substeps, capped at 8, so even a turbo ball
  (590 px/s base, up to ~1.9× that after level and clear-progress ramps)
  cannot tunnel through a 20–32 px brick in one frame. Collisions are tested
  discretely at each substep.
- **Paddle bounce.** The contact offset `pos` (clamped to [−1, 1]) sets the
  rebound angle `pos × 1.05` rad — up to ≈60° off vertical — and the paddle's
  own velocity bleeds in at 12% (`vx += paddle.vx × 0.12`) before the
  velocity is renormalised to the ball's current speed. A floor keeps the
  vertical component at ≥25% of speed, so returns never flatten into a
  horizontal loop.
- **Brick collision** is circle-vs-AABB: the closest point on the brick to
  the ball centre gives the overlap test, and the bounce axis is chosen by
  minimum penetration among the four faces. A fireball skips the bounce
  entirely and pierces, damaging every brick it passes through.
- **Explosive bricks** chain: destroying one damages all 8 neighbouring
  cells for their full remaining HP, which can detonate neighbouring
  explosives in turn. Steel plates (`hp = 9999`) absorb ball, laser and
  explosion hits with a *CLANG* and are excluded from the level-clear count.

### Level generation

Levels 1–8 use handcrafted patterns from the `PATTERNS` table (strings over
a 10-column grid: digits = brick tier, `X` = steel, `E` = explosive,
`G` = gem, `.` = empty). From level 9, `genPattern` builds 6–8 rows with a
seeded `mulberry32(level × 7919 + 13)` PRNG — the same level always generates
the same wall — with level-gated specials (steel from level 4, explosives
from 5, gems from 6) and a toughness probability that rises with level and
favours the top rows. Clearing a level unlocks it in the menu's start-level
picker, up to level 8.

## Mechanics

### Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Move paddle | `←` `→` / `A` `D`, or mouse move | Touch drag on the canvas |
| Launch ball | `Space` | Tap (also launches) |
| Pause | `Space` (ball in play) / `P` / `Esc` / pause button | Pause button |
| Auto-AI toggle | `O` or the **AI** button | **AI** button |
| Restart run | `R` | Restart in the pause menu |
| Menu | `M` or the **M** button | **M** button |
| Sound on/off | Sound button (volume slider in Help) | Sound button |

Keyboard moves the paddle at a flat 560 px/s; mouse and touch set a target
position the paddle tracks at up to 900 px/s. The AI button stays available
mid-run — hand the paddle over, or take it back, at any moment.

### Scoring

Points per brick are multiplied by three stacking factors before they land:
a **level multiplier** `1 + (level − 1) × 0.25`, a **combo multiplier**
`1 + floor(combo / 8)`, and the **Score x2** power-up when active.

| Event | Base points |
| --- | --- |
| Tier-1 brick (cyan) | 50 |
| Tier-2 brick (amber) | 110 |
| Tier-3 brick (pink) | 180 |
| Explosive brick | 150 |
| Gem brick | 400 |
| Level clear bonus | 250 × level |
| Multiball caught with the 5-ball cap already full | 500 |

The **combo** counter increments for every brick broken and resets the moment
the ball touches the paddle — long rallies *through* the wall are what pay.
Combo announcements fire at ×8 (RAMPAGE), ×16 (UNSTOPPABLE) and ×24
(GODLIKE).

### Bricks

| Brick | Hits | Notes |
| --- | --- | --- |
| Tier 1 / 2 / 3 | 1 / 2 / 3 | Crack visibly as they take damage |
| Steel plate `X` | Indestructible | Not required to clear the level |
| Explosive `E` | 1 | Detonates its 8 neighbours at full damage, chaining |
| Gem `G` | 1 | Worth 400 base points |

### Power-ups

Every broken brick has a **20% chance** to drop a capsule, which falls at
150 px/s and must be caught on the paddle. The type is drawn from a weighted
table (weights of 116 total):

| Power-up | Weight | Effect |
| --- | --- | --- |
| Expand | 20 | Paddle width ×1.52 for 20 s |
| Score x2 | 18 | All points doubled for 20 s |
| Multiball | 16 | Each ball splits into two more at ±0.45 rad (max 5 balls) |
| Slow | 14 | All balls ×0.72 speed (floor 220 px/s) for 15 s |
| Laser | 14 | Twin auto-cannons for 12 s / 30 shots, one pair per 0.32 s |
| Shield | 13 | For 25 s, saves one ball that would fall, then is consumed |
| Fireball | 13 | Balls pierce bricks without bouncing for 10 s |
| Extra Life | 8 | +1 life, up to a maximum of 5 |

### Lives, speeds & progression

- **3 lives.** Losing the last ball in play costs one; the run ends when a
  ball is lost with the counter already at 0. Losing a ball also triggers a
  brief slow-motion beat (time scale 0.3 for 0.9 s). In attract mode the demo
  just resets the ball and plays on.
- **Three ball speeds**, chosen in the menu: Chill 370 px/s, Normal
  470 px/s, Turbo 590 px/s. In play the speed scales by
  `1 + min(0.5, (level − 1) × 0.05)` for level and by
  `1 + min(0.35, bricksBroken × 0.006)` as the wall thins — and every live
  ball is rescaled the moment a brick breaks.
- **Records are kept per speed**: high score, best level and unlocked start
  level (up to 8) persist separately for Chill, Normal and Turbo.
- **8 achievements**: First Blood, Combo x10, Multiball Mayhem (4 balls at
  once), Sharpshooter (25 tier-3 bricks), Untouchable (a no-death level
  clear), Survivor (reach level 5), Jackpot (catch an Extra Life) and
  Pyromaniac (6 explosive bricks).

## Tech notes

- **Single file:** `Breakout.html` (82,544 bytes) holds all markup, CSS and
  JavaScript inline; `index.html` is a 276-byte redirect to it. No build
  step, no bundler, no assets.
- **Zero dependencies, zero external requests:** no CDN, no web fonts
  (system font stack only), no images, no network calls — the file contains
  no `http://` or `https://` URL at all. All sound is WebAudio synthesised in
  code: ADSR oscillator voices and filtered noise sweeps for effects, plus a
  generative ambient pad (two chord voicings crossfaded by a 30-second LFO
  through a low-pass filter). There are no audio files.
- **Client-side only:** Canvas 2D driven by `requestAnimationFrame`; the
  frame delta is clamped to 1/30 s and scaled by `timeScale` for slow-motion
  effects. Particles (400) and score floaters (28) are pre-allocated pools,
  never allocated mid-game. The play field is fullscreen — the world resizes
  with the window and all entities are rescaled proportionally.
- **Persistence:** `localStorage` only — records under
  `neonbreakout_v1_<speed>_<high|level|unlocked>`, achievements under
  `neonbreakout_v1_ach`, and mute/volume under `neonbreakout_v1_muted` /
  `neonbreakout_v1_vol`.
- **Debug hooks:** the game exposes `window.__bk` (state, speed table, and
  the run/AI/physics functions) for automated testing.

## Tests

```bash
node tests/smoke.mjs
```

The smoke test (Node 18+, zero dependencies) loads the game's HTML and
verifies: **zero external requests** (no external `<script src>`, `<link
href>` or `<img src>`, no remote CSS `@import` or `url()` — plain `<a href>`
navigation links are allowed); the **single-file shape** (exactly one inline
`<script>`, no external scripts); that the JavaScript **parses** (compiled
with Node's `vm`); and that the game **initialises and runs 30 animation
frames** against a stubbed DOM/canvas without throwing. Exit code 0 means the
game passed.

## License

MIT — see `LICENSE`. Copyright (c) 2026 Linh Truong.
