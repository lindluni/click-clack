// Vector drawing for toys, faces and letters. Everything is drawn as paths at
// render time so it stays crisp at any size and can squash and stretch.

export const PALETTE = [
  { name: 'bubblegum', h: 338, s: 92, l: 66 },
  { name: 'coral', h: 12, s: 95, l: 64 },
  { name: 'tangerine', h: 30, s: 98, l: 58 },
  { name: 'sunshine', h: 46, s: 100, l: 58 },
  { name: 'lime', h: 96, s: 66, l: 55 },
  { name: 'mint', h: 162, s: 70, l: 50 },
  { name: 'sky', h: 198, s: 92, l: 58 },
  { name: 'cornflower', h: 226, s: 90, l: 66 },
  { name: 'grape', h: 264, s: 84, l: 68 },
  { name: 'orchid', h: 296, s: 74, l: 66 },
];

export function hsl({ h, s, l }, dl = 0, alpha = 1) {
  const light = Math.max(0, Math.min(100, l + dl));
  return `hsla(${h}, ${s}%, ${light}%, ${alpha})`;
}

const INK = '#2b1846';
const SUN = { h: 44, s: 100, l: 58 };
const PETAL_CENTER = { h: 42, s: 100, l: 60 };
const PETAL_CENTER_ALT = { h: 338, s: 92, l: 66 };

export const TOY_KINDS = ['star', 'heart', 'flower', 'cloud', 'balloon', 'ball', 'sun', 'bubble'];

/** Letters that start a toy's name get that toy, a small early-literacy nudge. */
export const KIND_BY_LETTER = {
  B: ['balloon', 'ball', 'bubble'],
  C: ['cloud'],
  F: ['flower'],
  H: ['heart'],
  S: ['star', 'sun'],
};

// Gradients are cached per context: toys are drawn at a fixed unit size, so a
// gradient created once in local coordinates stays valid under any transform.
const gradientCaches = new WeakMap();

function cachedGradient(ctx, key, create) {
  let cache = gradientCaches.get(ctx);
  if (!cache) {
    cache = new Map();
    gradientCaches.set(ctx, cache);
  }
  let g = cache.get(key);
  if (!g) {
    g = create();
    cache.set(key, g);
  }
  return g;
}

function bodyGradient(ctx, color, r) {
  const g = ctx.createRadialGradient(-0.35 * r, -0.42 * r, 0.05 * r, 0, 0, 1.15 * r);
  g.addColorStop(0, hsl(color, 26));
  g.addColorStop(0.42, hsl(color, 4));
  g.addColorStop(1, hsl(color, -20));
  return g;
}

function gloss(ctx, x, y, rx, ry, rotation = -0.5, alpha = 0.75) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.fillStyle = cachedGradient(ctx, `gloss|${ry}|${alpha}`, () => {
    const g = ctx.createLinearGradient(0, -ry, 0, ry);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    return g;
  });
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---- Shape paths (unit radius r, centered at 0,0) ----

function starPath(ctx, r, points = 5, inner = 0.5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const radius = i % 2 === 0 ? r : r * inner;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.closePath();
}

const HEART_POINTS = (() => {
  const pts = [];
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([x / 16.5, -(y + 2.5) / 16.5]);
  }
  return pts;
})();

function heartPath(ctx, r) {
  ctx.beginPath();
  HEART_POINTS.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * r, y * r) : ctx.lineTo(x * r, y * r)));
  ctx.closePath();
}

const CLOUD_PUFFS = [
  [-0.58, 0.12, 0.42],
  [-0.2, -0.22, 0.52],
  [0.3, -0.18, 0.5],
  [0.66, 0.14, 0.38],
  [0.05, 0.18, 0.5],
];

function cloudPath(ctx, r) {
  ctx.beginPath();
  for (const [x, y, pr] of CLOUD_PUFFS) {
    ctx.moveTo(x * r + pr * r, y * r);
    ctx.arc(x * r, y * r, pr * r, 0, Math.PI * 2);
  }
}

function shapePath(ctx, kind, r) {
  switch (kind) {
    case 'star':
      starPath(ctx, r * 1.02, 5, 0.52);
      break;
    case 'heart':
      heartPath(ctx, r);
      break;
    case 'cloud':
      cloudPath(ctx, r);
      break;
    case 'balloon':
      ctx.beginPath();
      ctx.ellipse(0, -0.08 * r, 0.82 * r, r, 0, 0, Math.PI * 2);
      break;
    case 'flower':
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const x = Math.cos(a) * 0.6 * r;
        const y = Math.sin(a) * 0.6 * r;
        ctx.moveTo(x + 0.42 * r, y);
        ctx.arc(x, y, 0.42 * r, 0, Math.PI * 2);
      }
      break;
    case 'sun':
      ctx.beginPath();
      ctx.arc(0, 0, 0.66 * r, 0, Math.PI * 2);
      break;
    default:
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
  }
}

// ---- Faces ----

/**
 * Draws a kawaii face. `mood` is 0..1 where 1 is "just popped, delighted".
 * `look` is a unit-ish vector toward something interesting.
 */
export function drawFace(ctx, r, { blink = 0, mood = 0, look = { x: 0, y: 0 } }) {
  const eyeX = 0.3 * r;
  const eyeY = -0.06 * r;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Blush
  ctx.fillStyle = 'rgba(255, 105, 150, 0.42)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 0.5 * r, 0.16 * r, 0.14 * r, 0.085 * r, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.065 * r;
  if (mood > 0.55) {
    // Happy squint: ^ ^
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * eyeX, eyeY + 0.04 * r, 0.1 * r, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
  } else if (blink > 0) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * eyeX - 0.09 * r, eyeY);
      ctx.quadraticCurveTo(side * eyeX, eyeY + 0.05 * r, side * eyeX + 0.09 * r, eyeY);
      ctx.stroke();
    }
  } else {
    const lx = look.x * 0.03 * r;
    const ly = look.y * 0.03 * r;
    for (const side of [-1, 1]) {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(side * eyeX + lx, eyeY + ly, 0.095 * r, 0.13 * r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(side * eyeX + lx + 0.03 * r, eyeY + ly - 0.05 * r, 0.04 * r, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(side * eyeX + lx - 0.03 * r, eyeY + ly + 0.04 * r, 0.018 * r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Mouth: an open "wheee!" mouth when excited, a gentle smile otherwise.
  if (mood > 0.25) {
    const open = 0.07 * r + 0.07 * r * mood;
    ctx.fillStyle = '#5a1f3d';
    ctx.beginPath();
    ctx.moveTo(-0.13 * r, 0.12 * r);
    ctx.quadraticCurveTo(0, 0.12 * r + open * 2.2, 0.13 * r, 0.12 * r);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff7aa8';
    ctx.beginPath();
    ctx.ellipse(0, 0.12 * r + open * 0.85, 0.06 * r, 0.035 * r, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.arc(0, 0.08 * r, 0.12 * r, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
  }
}

// ---- Toys ----

const FACE_LAYOUT = {
  star: { x: 0, y: 0.1, s: 0.62 },
  heart: { x: 0, y: -0.06, s: 0.7 },
  flower: { x: 0, y: 0, s: 0.42 },
  cloud: { x: 0.04, y: 0.04, s: 0.72 },
  balloon: { x: 0, y: -0.1, s: 0.74 },
  ball: { x: 0, y: 0, s: 0.8 },
  sun: { x: 0, y: 0, s: 0.6 },
};

const UNIT = 100;

// ---- Toy body sprites ----
// Static parts of each toy (shadow, glossy body, highlight) are painted once
// per kind + color into an offscreen canvas and then just blitted, which is far
// cheaper than re-rasterizing gradient-filled paths every frame. Animated parts
// (spinning petals and rays, swaying strings, faces, bubbles) stay live.

const SPRITE_LIMIT = 32;
const spriteCache = new Map();
let spriteScale = 2;

/** Sets sprite resolution in pixels per toy unit; call when the screen changes. */
export function setToySpriteScale(scale) {
  const rounded = Math.round(scale * 10) / 10;
  if (rounded === spriteScale) return;
  spriteScale = rounded;
  spriteCache.clear();
}

function sprite(key, extent, paint) {
  let canvas = spriteCache.get(key);
  if (canvas) {
    // Refresh LRU position.
    spriteCache.delete(key);
    spriteCache.set(key, canvas);
    return canvas;
  }
  canvas = document.createElement('canvas');
  const px = Math.ceil(extent * 2 * spriteScale);
  canvas.width = canvas.height = px;
  const g = canvas.getContext('2d');
  g.translate(px / 2, px / 2);
  g.scale(spriteScale, spriteScale);
  paint(g);
  canvas.extent = extent;
  spriteCache.set(key, canvas);
  if (spriteCache.size > SPRITE_LIMIT) spriteCache.delete(spriteCache.keys().next().value);
  return canvas;
}

function blit(ctx, canvas) {
  ctx.drawImage(canvas, -canvas.extent, -canvas.extent, canvas.extent * 2, canvas.extent * 2);
}

const SHADOW = 'rgba(30, 10, 60, 0.22)';
const RAYS = { h: 34, s: 100, l: 60 };

function paintShadow(g, kind, r) {
  g.save();
  g.translate(0.04 * r, 0.1 * r);
  g.fillStyle = SHADOW;
  shapePath(g, kind, r);
  g.fill();
  if (kind === 'star') {
    g.lineJoin = 'round';
    g.lineWidth = 0.24 * r;
    g.strokeStyle = SHADOW;
    g.stroke();
  }
  g.restore();
}

function paintBody(g, kind, color, r) {
  paintShadow(g, kind, r);
  switch (kind) {
    case 'cloud': {
      const grad = g.createLinearGradient(0, -0.7 * r, 0, 0.7 * r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, hsl({ ...color, s: 70, l: 86 }));
      g.fillStyle = grad;
      shapePath(g, kind, r);
      g.fill();
      gloss(g, -0.25 * r, -0.45 * r, 0.22 * r, 0.1 * r, -0.2, 0.9);
      break;
    }
    case 'star':
      g.fillStyle = bodyGradient(g, color, r);
      g.strokeStyle = g.fillStyle;
      g.lineJoin = 'round';
      g.lineWidth = 0.24 * r;
      shapePath(g, kind, r);
      g.fill();
      g.stroke();
      gloss(g, -0.36 * r, -0.42 * r, 0.26 * r, 0.14 * r, -0.6, 0.75);
      break;
    case 'balloon':
      g.fillStyle = hsl(color, -14);
      g.beginPath();
      g.moveTo(-0.1 * r, 0.98 * r);
      g.lineTo(0.1 * r, 0.98 * r);
      g.lineTo(0, 0.86 * r);
      g.closePath();
      g.fill();
      g.fillStyle = bodyGradient(g, color, r);
      shapePath(g, kind, r);
      g.fill();
      gloss(g, -0.38 * r, -0.5 * r, 0.16 * r, 0.32 * r, 0.5, 0.8);
      break;
    case 'heart':
      g.fillStyle = bodyGradient(g, color, r);
      shapePath(g, kind, r);
      g.fill();
      gloss(g, -0.42 * r, -0.42 * r, 0.18 * r, 0.12 * r, -0.7, 0.7);
      break;
    case 'sun':
      g.fillStyle = bodyGradient(g, SUN, r * 0.7);
      shapePath(g, kind, r);
      g.fill();
      gloss(g, -0.28 * r, -0.34 * r, 0.18 * r, 0.1 * r, -0.6, 0.75);
      break;
    default:
      g.fillStyle = bodyGradient(g, color, r);
      shapePath(g, kind, r);
      g.fill();
      gloss(g, -0.36 * r, -0.42 * r, 0.26 * r, 0.14 * r, -0.6, 0.75);
  }
}

const BODY_EXTENT = { star: 1.3, heart: 1.15, ball: 1.15, balloon: 1.15, cloud: 1.15, sun: 0.8 };

/**
 * Draws a toy centered at the current origin. `toy` supplies kind, color,
 * radius r, and animation state (time, blink, mood, look, spin).
 */
export function drawToy(ctx, toy) {
  const { kind, color } = toy;
  const r = UNIT;
  ctx.scale(toy.r / UNIT, toy.r / UNIT);

  if (kind === 'bubble') {
    drawBubble(ctx, toy, r);
    return;
  }

  // Balloon string hangs behind the balloon and sways.
  if (kind === 'balloon') {
    const sway = Math.sin(toy.time * 2.2 + toy.seed) * 0.18 * r;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 0.035 * r;
    ctx.beginPath();
    ctx.moveTo(0, 0.96 * r);
    ctx.bezierCurveTo(sway, 1.3 * r, -sway, 1.6 * r, sway * 0.6, 2.0 * r);
    ctx.stroke();
  }

  if (kind === 'sun') {
    // Rays turn slowly behind the face.
    ctx.save();
    ctx.rotate(toy.time * 0.6);
    blit(
      ctx,
      sprite('sun-rays', 1.12 * r, (g) => {
        g.fillStyle = g.strokeStyle = hsl(RAYS);
        g.lineJoin = 'round';
        g.lineWidth = 0.12 * r;
        starPath(g, r * 1.02, 10, 0.68);
        g.fill();
        g.stroke();
      }),
    );
    ctx.restore();
  }

  if (kind === 'flower') {
    const petals = (g, fill) => {
      g.fillStyle = fill;
      shapePath(g, 'flower', r);
      g.fill();
    };
    ctx.save();
    ctx.translate(0.04 * r, 0.1 * r);
    ctx.rotate(toy.spin);
    blit(ctx, sprite('petals-shadow', 1.08 * r, (g) => petals(g, SHADOW)));
    ctx.restore();
    ctx.save();
    ctx.rotate(toy.spin);
    blit(ctx, sprite(`petals|${color.name}`, 1.08 * r, (g) => petals(g, bodyGradient(g, color, r))));
    ctx.restore();
    const warm = color.h >= 25 && color.h <= 60;
    blit(
      ctx,
      sprite(`flower-center|${warm}`, 0.52 * r, (g) => {
        g.fillStyle = bodyGradient(g, warm ? PETAL_CENTER_ALT : PETAL_CENTER, r * 0.48);
        g.beginPath();
        g.arc(0, 0, 0.48 * r, 0, Math.PI * 2);
        g.fill();
        gloss(g, -0.18 * r, -0.24 * r, 0.14 * r, 0.08 * r, -0.6, 0.7);
      }),
    );
  } else {
    const key = kind === 'sun' ? 'sun' : `${kind}|${color.name}`;
    blit(ctx, sprite(key, BODY_EXTENT[kind] * r, (g) => paintBody(g, kind, color, r)));
  }

  const layout = FACE_LAYOUT[kind];
  if (layout) {
    ctx.save();
    ctx.translate(layout.x * r, layout.y * r);
    drawFace(ctx, r * layout.s, toy);
    ctx.restore();
  }
}

function drawBubble(ctx, toy, r) {
  const { color } = toy;
  ctx.fillStyle = cachedGradient(ctx, `bubble|${color.name}`, () => {
    const body = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r);
    body.addColorStop(0, 'rgba(255,255,255,0.02)');
    body.addColorStop(0.8, hsl(color, 18, 0.18));
    body.addColorStop(1, hsl(color, 10, 0.55));
    return body;
  });
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Iridescent rim bands shift as the bubble floats.
  const shift = toy.time * 0.8 + toy.seed;
  ctx.lineCap = 'round';
  const [bandA, bandB] = cachedGradient(ctx, `bands|${color.name}`, () => [
    `hsla(${(color.h + 60) % 360}, 100%, 75%, 0.55)`,
    `hsla(${(color.h + 180) % 360}, 100%, 75%, 0.45)`,
  ]);
  const bands = [
    [bandA, shift, 1.1],
    [bandB, shift + 2.4, 0.9],
  ];
  for (const [stroke, start, len] of bands) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, start, start + len);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = r * 0.03;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  gloss(ctx, -0.42 * r, -0.42 * r, 0.24 * r, 0.12 * r, -0.75, 0.9);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.arc(0.45 * r, 0.42 * r, 0.06 * r, 0, Math.PI * 2);
  ctx.fill();
}

// ---- Letters ----

export const GLYPH_FONT = 'Fredoka';

/**
 * Renders a chunky, glossy candy-like character to its own canvas. Rendering
 * offscreen lets the gloss be composited onto the letter alone.
 */
export function renderGlyphSprite(char, size, color) {
  const pad = Math.ceil(size * 0.22);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(size + pad * 2);
  canvas.height = Math.ceil(size + pad * 2);
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.font = `700 ${size}px ${GLYPH_FONT}, "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  const y = size * 0.05;

  // Body: vertical gradient that drifts through neighbouring hues.
  const g = ctx.createLinearGradient(0, -size * 0.42, 0, size * 0.42);
  g.addColorStop(0, hsl({ ...color, h: (color.h + 28) % 360 }, 20));
  g.addColorStop(0.5, hsl(color, 4));
  g.addColorStop(1, hsl({ ...color, h: (color.h + 332) % 360 }, -12));
  ctx.fillStyle = g;
  ctx.fillText(char, 0, y);

  // Glossy top half and a soft inner glow at the bottom, clipped to the letter.
  ctx.globalCompositeOperation = 'source-atop';
  const shine = ctx.createLinearGradient(0, -size * 0.42, 0, size * 0.02);
  shine.addColorStop(0, 'rgba(255,255,255,0.6)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shine;
  ctx.fillRect(-size, -size * 0.6, size * 2, size * 0.62);
  const glow = ctx.createLinearGradient(0, size * 0.2, 0, size * 0.45);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(1, hsl(color, 30, 0.45));
  ctx.fillStyle = glow;
  ctx.fillRect(-size, size * 0.2, size * 2, size * 0.3);

  // White candy rim, then a deep outline with shadow, both behind the body.
  ctx.globalCompositeOperation = 'destination-over';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.06;
  ctx.strokeText(char, 0, y);
  ctx.strokeStyle = hsl(color, -30);
  ctx.lineWidth = size * 0.11;
  ctx.strokeText(char, 0, y);
  // A crisp drop shadow; blurred canvas shadows are very slow to rasterize.
  ctx.strokeStyle = 'rgba(20, 0, 50, 0.35)';
  ctx.lineWidth = size * 0.12;
  ctx.strokeText(char, 0, y + size * 0.045);
  return canvas;
}
