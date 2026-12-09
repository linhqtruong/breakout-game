# Tests

## Smoke harness — `smoke.mjs`

Headless verification for this game. Node 18+, zero dependencies.

```sh
node tests/smoke.mjs
```

It checks:

1. **Zero external requests** — no external `<script src>`, `<link href>`, `<img src>`, remote CSS `@import` or `url()`. (Plain `<a href>` navigation links are not requests and are allowed.)
2. **Single-file shape** — exactly one inline `<script>`, no external scripts.
3. **Parses** — the game's JavaScript compiles cleanly.
4. **Runs** — the game initializes and runs 30 animation frames against a stubbed DOM/canvas without throwing.

Exit code 0 means the game passed.
