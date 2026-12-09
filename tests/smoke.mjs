// Headless smoke tests for the AI Arcade Games collection.
//
// For the game in this repo, this harness verifies:
//   1. Zero external requests — no external script/link/img URLs, no CSS @import of a remote URL.
//   2. Single-file shape — exactly one inline <script>, no <script src>.
//   3. The JavaScript parses.
//   4. The game initializes and runs its main loop headlessly (stubbed DOM/canvas)
//      for a batch of animation frames without throwing.
//
// Run:  node tests/smoke.mjs        (Node 18+, no dependencies)
// Exit code 0 = all games pass.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- the game: the .html file in the repo root (index.html is just a redirect) ----------
const games = [];
for (const f of readdirSync(root)) {
  if (f.endsWith('.html') && f !== 'index.html') games.push({ name: f.replace(/\.html$/, ''), file: join(root, f) });
}

// ---------- DOM / canvas stubs ----------
function makeCtx() {
  const grad = { addColorStop() {} };
  const target = {
    canvas: null,
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    createPattern: () => ({}),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, w * h * 4)), width: w, height: h }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
  };
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return () => undefined; // any other 2d-context method is a no-op
    },
    set() { return true; },
  });
}

function makeElement(id) {
  const el = {
    id: id || '',
    width: 800, height: 600, clientWidth: 800, clientHeight: 600,
    offsetWidth: 800, offsetHeight: 600, textContent: '', innerHTML: '', value: '',
    style: {}, dataset: {}, children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    getContext: () => makeCtx(),
    addEventListener() {}, removeEventListener() {},
    setAttribute() {}, getAttribute: () => null, appendChild(c) { return c; },
    removeChild(c) { return c; }, querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }),
    focus() {}, blur() {}, click() {}, remove() {},
  };
  return new Proxy(el, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return undefined;
    },
    set(t, prop, v) { t[prop] = v; return true; },
  });
}

function makeSandbox() {
  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  let rafCallback = null;
  let now = 0;
  const storage = new Map();
  const sandbox = {
    console,
    performance: { now: () => now },
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    Map, Set, WeakMap, Promise, Symbol, Uint8ClampedArray, Uint8Array, Float32Array,
    parseInt, parseFloat, isNaN, isFinite, setTimeout: () => 1, clearTimeout() {},
    setInterval: () => 1, clearInterval() {},
    requestAnimationFrame: (cb) => { rafCallback = cb; return 1; },
    cancelAnimationFrame() {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
      clear: () => storage.clear(),
    },
    navigator: { userAgent: 'smoke-test', maxTouchPoints: 0 },
    location: { href: 'http://localhost/', reload() {} },
    addEventListener() {}, removeEventListener() {},
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
    document: {
      getElementById: byId,
      createElement: (tag) => makeElement(tag),
      querySelector: () => null, querySelectorAll: () => [],
      addEventListener() {}, removeEventListener() {},
      body: makeElement('body'), documentElement: makeElement('html'),
      hidden: false, visibilityState: 'visible',
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.__stepFrames = (n) => {
    for (let i = 0; i < n; i++) {
      now += 16.7;
      const cb = rafCallback; rafCallback = null;
      if (!cb) break;
      cb(now);
    }
  };
  return sandbox;
}

// ---------- run the checks ----------
let failures = 0;
for (const g of games) {
  const problems = [];
  const html = readFileSync(g.file, 'utf8');

  // 1. zero external requests: external resources must never be *loaded*.
  //    (Plain <a href> links are navigation, not requests, and are allowed.)
  if (/<script[^>]+\bsrc\s*=\s*["']https?:/i.test(html)) problems.push('external <script src>');
  if (/<link[^>]+\bhref\s*=\s*["']https?:/i.test(html)) problems.push('external <link href>');
  if (/<img[^>]+\bsrc\s*=\s*["']https?:/i.test(html)) problems.push('external <img src>');
  if (/@import\s+url\(\s*['"]?https?:/i.test(html)) problems.push('remote CSS @import');
  if (/url\(\s*['"]?https?:/i.test(html.replace(/<a\s[^>]*>/gi, ''))) problems.push('remote CSS url()');

  // 2. single inline script
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  if (/<script[^>]+\bsrc\s*=/i.test(html)) problems.push('has <script src>');
  if (scripts.length !== 1) problems.push(`expected 1 inline script, found ${scripts.length}`);

  // 3 + 4. parse, initialize, run frames
  if (scripts.length === 1) {
    const js = scripts[0];
    try { new vm.Script(js); } catch (e) { problems.push('parse: ' + e.message); }
    if (!problems.length) {
      const sandbox = makeSandbox();
      try {
        vm.createContext(sandbox);
        new vm.Script(js).runInContext(sandbox, { timeout: 5000 });
        sandbox.__stepFrames(30);
      } catch (e) {
        problems.push('runtime: ' + e.message);
      }
    }
  }

  if (problems.length) {
    failures++;
    console.log(`FAIL  ${g.name}: ${problems.join('; ')}`);
  } else {
    console.log(`PASS  ${g.name}  (external-requests: none, parses, initializes, 30 frames clean)`);
  }
}

console.log(`\n${games.length - failures}/${games.length} games passed.`);
process.exit(failures ? 1 : 0);
