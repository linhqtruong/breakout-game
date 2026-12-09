# Breakout Game

A neon Breakout: paddle, ball physics, brick patterns and power-ups.

**▶ Play the live demo: [linhtruong.com/game/breakout](https://linhtruong.com/game/breakout)** — no install, runs in your browser.
You can also open `Breakout.html` from this repo locally, or use this repo's GitHub Pages site once enabled.

![Gameplay](gameplay.gif)

**Controls:** Mouse or touch to move the paddle.

## The AI in this game

The demo agent is a predictive paddle controller that tracks the ball's trajectory and plans returns. Every game in this series ships with an **AI attract mode** (idle on the menu and the game demos itself) and a **toggleable Auto-AI** that can take over play at any time.

## Architecture

```mermaid
flowchart LR
    IN[Input<br/>mouse · touch] --> PAD[Paddle controller]
    PAD --> PHYS[Ball physics<br/>angle · speed · spin]
    PHYS --> BRICK[Brick field<br/>patterns · power-ups]
    BRICK --> COL[Collision & scoring]
    COL --> REN[Render<br/>neon canvas]
    AI[Predictive agent<br/>trajectory forecast → paddle target] -->|demo input| PAD
    COL --> SAVE[(localStorage<br/>best score)]
```

The whole game — engine, AI, graphics, sound — lives in the single file `Breakout.html`: a strict-mode IIFE with banner-sectioned modules (input, loop, entities, AI, render, audio), so the file that ships is the file you read.

## Engineering rules

- **One self-contained HTML file** — no build step, no dependencies, no frameworks. View source; that's the whole project.
- **Zero external requests** — graphics are procedural canvas, sound is synthesized WebAudio, and any fonts are embedded in the file. Disconnect the network and it still runs perfectly.
- **Deliberate dialect** — the JavaScript sticks to a widely compatible style (strict-mode IIFE, `var`, function declarations) so the exact file that ships runs on any modern or modest browser, straight off disk, with no transpile step.
- **Desktop + mobile** — keyboard/mouse and touch controls, responsive fullscreen layout.
- **Persistent records** — best scores and settings in `localStorage`.

## Testing

Headless smoke tests ship in `tests/` (Node 18+, zero dependencies):

```sh
node tests/smoke.mjs
```

They verify zero external requests, the single-file shape, a clean parse, and 30 animation frames of runtime without throwing.

## Run locally

```sh
git clone https://github.com/linhqtruong/breakout-game.git
cd breakout-game
# open index.html (redirects to the game) — or open Breakout.html directly
```

## Author

Built by [Linh Q Truong](https://github.com/linhqtruong) — Senior AI Engineer. One of eight single-file AI arcade games, all playable at [linhtruong.com/games](https://linhtruong.com/games/).

**Website: [LinhTruong.com](https://linhtruong.com)**

## License

MIT — see [LICENSE](LICENSE).
