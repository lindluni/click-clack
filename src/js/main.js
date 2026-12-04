import { AudioEngine } from './audio.js';
import { KIND_BY_LETTER, PALETTE, TOY_KINDS } from './draw.js';
import { charForKeyEvent, degreeToMidi, isDigit, midiForKey } from './keymap.js';
import { ParentControls } from './parent.js';
import { Scene } from './scene.js';
import { Speaker } from './speech.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)];

const INSTRUMENT_BY_KIND = {
  star: 'celesta',
  sun: 'celesta',
  heart: 'glass',
  bubble: 'glass',
  cloud: 'glass',
  flower: 'kalimba',
  balloon: 'marimba',
  ball: 'marimba',
};

const canvas = document.getElementById('stage');
const intro = document.getElementById('intro');
const scene = new Scene(canvas);
const audio = new AudioEngine();
const speaker = new Speaker();
let settings;
const parent = new ParentControls({ onChange: applySettings });
applySettings(parent.settings);

function applySettings(next) {
  settings = next;
  audio.configure({ volume: (next.volume / 100) * 0.9, notes: next.notes, pad: next.pad });
}

let lastColor = null;
function nextColor() {
  let color;
  do color = pick(PALETTE);
  while (color === lastColor);
  lastColor = color;
  return color;
}

const panFor = (x) => ((x / scene.w) * 2 - 1) * 0.8;

let lastInputAt = performance.now();
let introVisible = true;
function hideIntro() {
  if (!introVisible) return;
  introVisible = false;
  intro.classList.add('gone');
  setTimeout(() => intro.remove(), 1200);
}

let digitRowTop = Math.random() < 0.5;

/**
 * Digits spawn that many toys laid out like a ten-frame (rows of five), with a
 * rising counting melody.
 */
function playDigit(char, color) {
  const count = char === '0' ? 10 : Number(char);
  const kind = pick(TOY_KINDS);
  const cols = Math.min(count, 5);
  const rows = Math.ceil(count / 5);
  const size = rows > 1 ? 0.62 : count > 3 ? 0.75 : 0.9;
  const radius = 76 * scene.unit * size + 18;
  const spacing = Math.min((scene.w * 0.86) / cols, radius * 2.5);

  digitRowTop = !digitRowTop;
  const bandY = digitRowTop ? scene.h * 0.18 : scene.h * 0.8;
  const rowY = (row) => {
    const y = bandY + (row - (rows - 1) / 2) * spacing;
    return Math.max(radius * 1.2, Math.min(scene.h - radius * 1.2, y));
  };
  // Clear the shelf so the new toys are easy to count.
  for (const toy of [...scene.toys]) {
    const near = Array.from({ length: rows }, (_, r) => Math.abs(toy.y - rowY(r)) < spacing / 2 + toy.r);
    if (near.some(Boolean)) scene.popToy(toy, { quiet: true });
  }

  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 5);
    const col = i % 5;
    const inRow = Math.min(5, count - row * 5);
    const x = scene.w / 2 + (col - (inRow - 1) / 2) * spacing;
    setTimeout(() => {
      const toy = scene.spawnToy({ kind, color, x, y: rowY(row), size, still: true });
      const pan = panFor(toy.x);
      audio.note(degreeToMidi(5 + i), { instrument: INSTRUMENT_BY_KIND[kind], pan, velocity: 0.75 });
      audio.pop(pan, 0.6);
    }, i * 140);
  }
}

function playLetter(char, code, color) {
  const kind = pick(KIND_BY_LETTER[char] ?? TOY_KINDS);
  const toy = scene.spawnToy({ kind, color });
  const pan = panFor(toy.x);
  audio.note(midiForKey(code, char), { instrument: INSTRUMENT_BY_KIND[kind], pan });
  audio.pop(pan);
  if (Math.random() < 0.6) audio.sparkle(pan, 3);
}

function play(char, code) {
  audio.unlock();
  hideIntro();
  lastInputAt = performance.now();
  const color = nextColor();
  scene.spawnGlyph(char, color);
  if (isDigit(char)) {
    // The pressed key still sings its own note, then the toys count up.
    audio.note(midiForKey(code, char), { instrument: 'celesta', velocity: 0.6 });
    playDigit(char, color);
  } else {
    playLetter(char, code, color);
  }
  if (settings.speak) speaker.say(char);
}

// ---- Keyboard: only letters and numbers do anything; everything else is eaten.

function swallow(e) {
  e.preventDefault();
  e.stopPropagation();
  e.stopImmediatePropagation?.();
}

window.addEventListener(
  'keydown',
  (e) => {
    swallow(e);
    if (parent.isOpen) {
      if (e.key === 'Escape') parent.close();
      return;
    }
    if (e.repeat) return;
    const char = charForKeyEvent(e);
    if (char) play(char, e.code);
  },
  { capture: true },
);
for (const type of ['keyup', 'keypress']) {
  window.addEventListener(type, swallow, { capture: true });
}

// ---- Pointer: tap toys to pop them, tap the sky for a twinkle.

let lastTrail = 0;
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  lastInputAt = performance.now();
  const toy = scene.toyAt(e.clientX, e.clientY);
  if (toy) {
    hideIntro();
    scene.popToy(toy);
  } else {
    scene.sparkles(e.clientX, e.clientY, 10, 40);
    scene.ring(e.clientX, e.clientY, pick(PALETTE), 80, 0.5);
    audio.note(degreeToMidi(10 + Math.floor(Math.random() * 6)), {
      instrument: 'kalimba',
      pan: panFor(e.clientX),
      velocity: 0.5,
    });
  }
});
canvas.addEventListener('pointermove', (e) => {
  const now = performance.now();
  if (now - lastTrail > 28) {
    lastTrail = now;
    scene.trail(e.clientX, e.clientY);
  }
});

scene.onToyPopped = (toy, quiet) => {
  const pan = panFor(toy.x);
  if (quiet) {
    audio.pop(pan, 0.25);
    return;
  }
  audio.pop(pan, 1);
  audio.note(degreeToMidi(7 + Math.floor(Math.random() * 8)), {
    instrument: INSTRUMENT_BY_KIND[toy.kind],
    pan,
  });
  audio.sparkle(pan, 4);
};

// ---- Lock down browser behaviours a toddler could trigger with a mouse.

for (const type of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'gesturechange', 'dblclick', 'auxclick']) {
  window.addEventListener(type, (e) => e.preventDefault(), { capture: true });
}
window.addEventListener('wheel', (e) => e.preventDefault(), { passive: false, capture: true });
window.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault(), { capture: true });

// ---- Ambient life: when nobody is playing, bubbles drift by.

setInterval(() => {
  const idle = performance.now() - lastInputAt > 7000;
  const ambient = scene.toys.filter((t) => t.ambient).length;
  if (idle && ambient < 5 && !document.hidden) {
    scene.spawnToy({
      kind: Math.random() < 0.7 ? 'bubble' : pick(['balloon', 'cloud', 'star']),
      color: pick(PALETTE),
      x: scene.w * (0.1 + Math.random() * 0.8),
      y: scene.h * (0.75 + Math.random() * 0.15),
      ambient: true,
    });
  }
}, 2200);

// ---- Heartbeat: the OS keyboard guard only stays on while this page is alive.

const tauriCore = window.__TAURI__?.core;
if (tauriCore) {
  const beat = () => tauriCore.invoke('heartbeat').catch(() => {});
  beat();
  setInterval(beat, 1000);
}

// ---- Main loop.

// Adaptive resolution: if frames are consistently slow (weak GPU, huge
// screen), render fewer pixels; cautiously step back up when it is smooth.
const QUALITY_STEPS = [1, 0.85, 0.7, 0.55];
const qualityFailures = QUALITY_STEPS.map(() => 0);
let qualityIndex = 0;
let slowMs = 0;
let smoothMs = 0;

function adaptQuality(interval) {
  if (interval > 250 || document.hidden) return; // stalls, not steady load
  slowMs = interval > 24 ? slowMs + interval : Math.max(0, slowMs - interval);
  smoothMs = interval < 18.5 ? smoothMs + interval : 0;
  if (slowMs > 1200 && qualityIndex < QUALITY_STEPS.length - 1) {
    qualityFailures[qualityIndex]++;
    qualityIndex++;
  } else if (smoothMs > 10000 && qualityIndex > 0 && qualityFailures[qualityIndex - 1] < 2) {
    // Retry a sharper level, but give up on one that has proven too slow twice.
    qualityIndex--;
  } else {
    return;
  }
  scene.setQuality(QUALITY_STEPS[qualityIndex]);
  slowMs = smoothMs = 0;
}

let last = performance.now();
function frame(now) {
  const interval = now - last;
  const dt = Math.min(0.05, interval / 1000);
  last = now;
  adaptQuality(interval);
  scene.update(dt);
  scene.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

document.fonts?.load('700 100px Fredoka').then(() => {
  scene.glyphCache.clear();
  scene.warmGlyphs('A');
  document.body.classList.add('fonts-ready');
});
window.focus();

if (new URLSearchParams(location.search).has('debug')) {
  window.__clickClack = { scene, audio, parent };
}
