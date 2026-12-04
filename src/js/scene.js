// The living world: an animated dreamy sky, toys with spring physics and faces,
// giant candy letters, and lots of confetti and sparkles.

import { PALETTE, TOY_KINDS, drawToy, hsl, renderGlyphSprite, setToySpriteScale } from './draw.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Sky moods the background drifts between: [top, middle, bottom] in RGB.
const SKIES = [
  [[36, 18, 82], [92, 46, 148], [255, 143, 177]], // twilight
  [[12, 38, 96], [36, 104, 170], [96, 214, 214]], // lagoon
  [[45, 24, 104], [112, 66, 196], [255, 176, 120]], // sunset
  [[22, 30, 88], [70, 60, 170], [190, 140, 255]], // lavender
  [[14, 52, 84], [40, 130, 150], [180, 236, 170]], // aurora meadow
];
const SKY_SECONDS = 24;

const MAX_TOYS = 26;
const MAX_PARTICLES = 1400;

function mixRgb(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
const rgb = (c, a = 1) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${a})`;
const smooth = (t) => t * t * (3 - 2 * t);

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.time = 0;
    this.toys = [];
    this.glyphs = [];
    this.particles = [];
    this.flash = { color: PALETTE[0], amount: 0 };
    this.focus = { x: 0, y: 0 };
    this.glyphCache = new Map();
    this.onToyPopped = null;
    // Rises with rapid input; effects scale down so mashing never whites out.
    this.busy = 0;
    // Render-resolution multiplier, lowered automatically on slow GPUs.
    this.quality = 1;
    this.haloSprites = new Map();
    this.sparkleSprites = makeSparkleSprites();
    this.bokehSprite = makeBokehSprite();
    this.auroraSprites = makeAuroraSprites();
    this.#resize();
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => this.#resize(), 120);
    });
    this.#seedAmbience();
  }

  /** Scales the backing-store resolution (1 = full, 0.5 = half). */
  setQuality(quality) {
    if (quality === this.quality) return;
    this.quality = quality;
    this.#resize();
  }

  #resize() {
    this.dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, 2) * this.quality);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.unit = Math.min(this.w, this.h) / 900;
    // Toy sprites only need as many pixels as the biggest toy covers on screen.
    setToySpriteScale(clamp(((92 * this.unit + 18) * 1.2 * this.dpr) / 100, 0.8, 3));
    this.glyphCache.clear();
    this.focus = { x: this.w / 2, y: this.h * 0.45 };
  }

  #seedAmbience() {
    this.stars = Array.from({ length: 140 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.7,
      size: rand(0.6, 2.2),
      phase: rand(0, TAU),
      speed: rand(0.6, 2.2),
    }));
    this.bokeh = Array.from({ length: 26 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: rand(14, 70),
      speed: rand(0.004, 0.018),
      alpha: rand(0.05, 0.16),
      drift: rand(0, TAU),
    }));
    this.auroras = Array.from({ length: 4 }, (_, i) => ({
      hueOffset: i * 70,
      fx: rand(0.05, 0.12),
      fy: rand(0.04, 0.1),
      phase: rand(0, TAU),
    }));
  }

  get skyColors() {
    const span = this.time / SKY_SECONDS;
    const i = Math.floor(span) % SKIES.length;
    const t = smooth(clamp((span % 1) * 1.6 - 0.6, 0, 1));
    const a = SKIES[i];
    const b = SKIES[(i + 1) % SKIES.length];
    return [mixRgb(a[0], b[0], t), mixRgb(a[1], b[1], t), mixRgb(a[2], b[2], t)];
  }

  /** 1 when calm, shrinking toward 0.2 while the keyboard is being mashed. */
  get fx() {
    return clamp(1 / (1 + this.busy * 0.3), 0.2, 1);
  }

  #n(count) {
    return Math.max(1, Math.round(count * this.fx));
  }

  // ---- Spawning ----

  /** Positions a new toy somewhere pleasant, steering clear of the letter. */
  randomSpot(radius) {
    const margin = radius * 1.3;
    for (let tries = 0; tries < 12; tries++) {
      const x = rand(margin, this.w - margin);
      const y = rand(margin, this.h - margin * 1.6);
      const nearLetter = Math.hypot(x - this.focus.x, y - this.focus.y) < this.glyphSize * 0.55 + radius;
      const crowded = this.toys.some((t) => Math.hypot(t.x - x, t.y - y) < (t.r + radius) * 0.9);
      if (!nearLetter && !crowded) return { x, y };
    }
    return { x: rand(margin, this.w - margin), y: rand(margin, this.h - margin * 1.6) };
  }

  spawnToy({ kind = pick(TOY_KINDS), color = pick(PALETTE), x, y, size = 1, ambient = false, still = false } = {}) {
    const r = (ambient ? rand(40, 70) : rand(62, 92)) * this.unit * size + 18;
    if (x === undefined || y === undefined) ({ x, y } = this.randomSpot(r));
    const toy = {
      kind,
      color,
      r,
      x,
      y,
      vx: still ? rand(-2, 2) : rand(-14, 14),
      vy: ambient ? rand(-30, -16) : still ? rand(-4, -1) : rand(-22, -8),
      scale: 0,
      scaleV: 0,
      rotation: rand(-0.3, 0.3),
      spin: rand(0, TAU),
      spinSpeed: rand(-0.6, 0.6),
      age: 0,
      life: ambient ? rand(9, 13) : rand(7, 10),
      seed: rand(0, 100),
      time: 0,
      blink: 0,
      nextBlink: rand(1.2, 4),
      mood: ambient ? 0 : 1,
      look: { x: 0, y: 0 },
      ambient,
    };
    this.toys.push(toy);
    while (this.toys.length > MAX_TOYS) this.popToy(this.toys[0], { quiet: true });

    if (!ambient) {
      this.busy += 1;
      if (this.fx > 0.45) this.ring(x, y, color, r * 1.6);
      this.confetti(x, y, this.#n(12), [color, pick(PALETTE)], r * 0.4);
      this.sparkles(x, y, this.#n(8), r);
    }
    return toy;
  }

  get glyphSize() {
    return Math.min(this.w, this.h) * 0.34;
  }

  /** Somewhere on screen, well away from where the last letter appeared. */
  #glyphSpot(size) {
    const half = size * 0.55;
    const minX = half;
    const maxX = Math.max(half, this.w - half);
    const minY = half;
    const maxY = Math.max(half, this.h * 0.86 - half);
    const last = this.glyphs.at(-1);
    let best = null;
    let bestDistance = -1;
    for (let tries = 0; tries < 10; tries++) {
      const spot = { x: rand(minX, maxX), y: rand(minY, maxY) };
      const distance = last ? Math.hypot(spot.x - last.x, spot.y - last.y) : Infinity;
      if (distance > size * 1.1) return spot;
      if (distance > bestDistance) {
        best = spot;
        bestDistance = distance;
      }
    }
    return best;
  }

  spawnGlyph(char, color) {
    const size = this.glyphSize;
    const { x, y } = this.#glyphSpot(size);
    for (const g of this.glyphs) g.leaving = true;
    const glyph = {
      char,
      color,
      size,
      x,
      y,
      scale: 0.2,
      scaleV: 0,
      rotation: rand(-0.35, 0.35),
      age: 0,
      leaving: false,
      alpha: 1,
      vx: 0,
      vy: 0,
    };
    this.glyphs.push(glyph);
    if (this.glyphs.length > 6) this.glyphs.shift();
    this.focus = { x: glyph.x, y: glyph.y };
    this.busy += 0.5;
    this.flash = { color, amount: 0.3 + 0.7 * this.fx };
    this.sparkles(glyph.x, glyph.y, this.#n(16), size * 0.55);
    if (this.fx > 0.45) this.ring(glyph.x, glyph.y, color, size * 0.75, 0.5);
  }

  #glyphSprite(glyph) {
    const px = Math.round(glyph.size * this.dpr);
    const key = `${glyph.char}|${glyph.color.name}|${px}`;
    let sprite = this.glyphCache.get(key);
    if (!sprite) {
      sprite = renderGlyphSprite(glyph.char, px, glyph.color);
      this.glyphCache.set(key, sprite);
      if (this.glyphCache.size > 12) {
        this.glyphCache.delete(this.glyphCache.keys().next().value);
      }
    }
    return sprite;
  }

  /** Pre-renders glyphs once the font is ready so the first press is instant. */
  warmGlyphs(chars) {
    for (const char of chars) this.#glyphSprite({ char, color: PALETTE[0], size: this.glyphSize });
  }

  popToy(toy, { quiet = false } = {}) {
    const index = this.toys.indexOf(toy);
    if (index === -1) return;
    this.toys.splice(index, 1);
    const r = toy.r * Math.max(0.6, toy.scale);
    const color = toy.kind === 'sun' ? PALETTE[3] : toy.color;
    this.confetti(toy.x, toy.y, this.#n(quiet ? 10 : 22), [color, pick(PALETTE), pick(PALETTE)], r * 0.6);
    this.droplets(toy.x, toy.y, color, this.#n(quiet ? 6 : 12), r);
    this.sparkles(toy.x, toy.y, this.#n(quiet ? 3 : 10), r);
    if (!quiet || this.fx > 0.6) this.ring(toy.x, toy.y, color, r * 1.9, 0.45);
    this.onToyPopped?.(toy, quiet);
  }

  toyAt(x, y) {
    for (let i = this.toys.length - 1; i >= 0; i--) {
      const t = this.toys[i];
      if (Math.hypot(t.x - x, t.y - y) < t.r * Math.max(0.5, t.scale) * 1.1) return t;
    }
    return null;
  }

  // ---- Particles ----

  #push(p) {
    if (this.particles.length < MAX_PARTICLES) this.particles.push(p);
  }

  confetti(x, y, count, colors, spread = 20) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const speed = rand(180, 520) * (0.6 + this.unit * 0.4);
      this.#push({
        type: 'confetti',
        x: x + Math.cos(a) * spread * 0.3,
        y: y + Math.sin(a) * spread * 0.3,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 220,
        size: rand(6, 13) * (0.7 + this.unit * 0.3),
        ...confettiColors(pick(colors)),
        rot: rand(0, TAU),
        vr: rand(-10, 10),
        flip: rand(0, TAU),
        vflip: rand(6, 14),
        shape: Math.random() < 0.35 ? 'circle' : 'rect',
        age: 0,
        life: rand(1.4, 2.4),
      });
    }
  }

  droplets(x, y, color, count, r) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + rand(-0.2, 0.2);
      const speed = rand(160, 340);
      this.#push({
        type: 'droplet',
        x: x + Math.cos(a) * r * 0.5,
        y: y + Math.sin(a) * r * 0.5,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        size: rand(5, 11) * (0.7 + this.unit * 0.3),
        fill: hsl(color, 10),
        age: 0,
        life: rand(0.5, 0.8),
      });
    }
  }

  sparkles(x, y, count, spread = 60) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const d = rand(0.2, 1) * spread;
      this.#push({
        type: 'sparkle',
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d,
        vx: Math.cos(a) * rand(10, 60),
        vy: Math.sin(a) * rand(10, 60) - 20,
        size: rand(8, 20) * (0.7 + this.unit * 0.3),
        hueIndex: hueIndex(rand(0, 360)),
        age: 0,
        delay: rand(0, 0.25),
        life: rand(0.6, 1.1),
      });
    }
  }

  ring(x, y, color, radius, life = 0.55) {
    this.#push({ type: 'ring', x, y, stroke: hsl(color, 25), radius, age: 0, life });
  }

  trail(x, y) {
    this.#push({
      type: 'sparkle',
      x: x + rand(-6, 6),
      y: y + rand(-6, 6),
      vx: rand(-20, 20),
      vy: rand(-40, 0),
      size: rand(6, 12),
      hueIndex: hueIndex(this.time * 90),
      age: 0,
      delay: 0,
      life: rand(0.5, 0.8),
    });
  }

  // ---- Simulation ----

  update(dt) {
    this.time += dt;
    this.busy = Math.max(0, this.busy - dt * 1.6);
    this.flash.amount = Math.max(0, this.flash.amount - dt * 2.2);

    for (const toy of [...this.toys]) {
      toy.age += dt;
      toy.time += dt;
      // Damped spring gives a bouncy, jelly-like pop-in.
      const target = toy.age > toy.life - 0.25 ? 1.18 : 1;
      const force = 260 * (target - toy.scale) - 13 * toy.scaleV;
      toy.scaleV += force * dt;
      toy.scale += toy.scaleV * dt;

      toy.x += (toy.vx + Math.sin(toy.time * 0.9 + toy.seed) * 12) * dt;
      toy.y += toy.vy * dt;
      toy.vx *= 1 - dt * 0.4;
      toy.spin += toy.spinSpeed * dt;
      toy.mood = Math.max(0, toy.mood - dt * 0.9);

      toy.nextBlink -= dt;
      if (toy.nextBlink <= 0) {
        toy.blink = 0.13;
        toy.nextBlink = rand(2, 5);
      }
      toy.blink = Math.max(0, toy.blink - dt);

      // Eyes follow the newest letter.
      const dx = this.focus.x - toy.x;
      const dy = this.focus.y - toy.y;
      const d = Math.hypot(dx, dy) || 1;
      toy.look.x = lerp(toy.look.x, dx / d, dt * 4);
      toy.look.y = lerp(toy.look.y, dy / d, dt * 4);

      // Keep toys gently on screen.
      if (toy.x < toy.r) toy.vx += 60 * dt;
      if (toy.x > this.w - toy.r) toy.vx -= 60 * dt;

      if (toy.age > toy.life || toy.y < -toy.r * 2) {
        if (toy.y < -toy.r * 2) this.toys.splice(this.toys.indexOf(toy), 1);
        else this.popToy(toy, { quiet: true });
      }
    }

    for (const g of this.glyphs) {
      g.age += dt;
      const target = g.leaving ? 0.55 : 1;
      const force = 240 * (target - g.scale) - 14 * g.scaleV;
      g.scaleV += force * dt;
      g.scale += g.scaleV * dt;
      g.rotation = lerp(g.rotation, Math.sin(g.age * 1.4) * 0.04, dt * 6);
      if (g.leaving) {
        g.vy -= 900 * dt;
        g.y += g.vy * dt;
        g.alpha = Math.max(0, g.alpha - dt * 2.6);
      } else if (g.age > 3.5) {
        g.alpha = Math.max(0, g.alpha - dt * 0.5);
      }
      g.y += Math.sin(g.age * 2) * 0.15;
    }
    this.glyphs = this.glyphs.filter((g) => g.alpha > 0);

    const particles = this.particles;
    let alive = 0;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (p.delay > 0) {
        p.delay -= dt;
        particles[alive++] = p;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) continue;
      particles[alive++] = p;
      if (p.type === 'confetti') {
        p.vx *= 1 - dt * 1.6;
        p.vy = p.vy * (1 - dt * 1.6) + 520 * dt;
        p.rot += p.vr * dt;
        p.flip += p.vflip * dt;
      } else if (p.type === 'droplet') {
        p.vx *= 1 - dt * 3;
        p.vy = p.vy * (1 - dt * 3) + 300 * dt;
      }
      if (p.vx !== undefined) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
    particles.length = alive;

    for (const b of this.bokeh) {
      b.y -= b.speed * dt;
      b.x += Math.sin(this.time * 0.3 + b.drift) * 0.0006;
      if (b.y < -0.1) {
        b.y = 1.1;
        b.x = Math.random();
      }
    }
  }

  // ---- Rendering ----

  render() {
    const { ctx, dpr } = this;
    const sky = this.skyColors;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    this.#renderSky(sky);

    this.#renderStars();
    this.#renderHills(sky);

    // The newest letter always pops in on top of everything; once another key
    // is pressed it drops behind the toys as it floats away.
    for (const g of this.glyphs) if (g.leaving) this.#renderGlyph(g);
    for (const toy of this.toys) this.#renderToy(toy);
    this.#renderParticles();
    for (const g of this.glyphs) if (!g.leaving) this.#renderGlyph(g);
  }

  // Everything soft in the sky is a pre-rendered sprite stretched by the GPU;
  // creating gradients or round-tripping through a second canvas every frame
  // is much slower in WebKit.
  #renderSky([top, mid, bottom]) {
    const { ctx, w, h } = this;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgb(top));
    g.addColorStop(0.55, rgb(mid));
    g.addColorStop(1, rgb(bottom));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'lighter';
    const t = this.time;
    for (const a of this.auroras) {
      const x = (0.5 + Math.sin(t * a.fx + a.phase) * 0.45) * w;
      const y = (0.35 + Math.cos(t * a.fy + a.phase * 1.3) * 0.3) * h;
      const radius = Math.max(w, h) * (0.45 + 0.1 * Math.sin(t * 0.2 + a.phase));
      // Crossfade the two nearest pre-rendered hues for a smooth color drift.
      const hue = (((t * 6 + a.hueOffset) % 360) + 360) % 360;
      const step = hue / AURORA_HUE_STEP;
      const i = Math.floor(step) % AURORA_HUES;
      const frac = step - Math.floor(step);
      ctx.globalAlpha = 1 - frac;
      ctx.drawImage(this.auroraSprites[i], x - radius, y - radius, radius * 2, radius * 2);
      if (frac > 0.02) {
        ctx.globalAlpha = frac;
        ctx.drawImage(this.auroraSprites[(i + 1) % AURORA_HUES], x - radius, y - radius, radius * 2, radius * 2);
      }
    }

    for (const b of this.bokeh) {
      ctx.globalAlpha = b.alpha;
      ctx.drawImage(this.bokehSprite, b.x * w - b.r, b.y * h - b.r, b.r * 2, b.r * 2);
    }

    if (this.flash.amount > 0) {
      const radius = Math.max(w, h) * 0.6;
      ctx.globalAlpha = this.flash.amount;
      ctx.drawImage(this.#flashSprite(this.flash.color), this.focus.x - radius, this.focus.y - radius, radius * 2, radius * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  #flashSprite(color) {
    const key = `flash|${color.name}`;
    let sprite = this.haloSprites.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 128;
      const c = sprite.getContext('2d');
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, hsl(color, 0, 0.22));
      g.addColorStop(1, hsl(color, 0, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
      this.haloSprites.set(key, sprite);
    }
    return sprite;
  }

  #renderStars() {
    const { ctx, w, h } = this;
    const buckets = STAR_BUCKETS;
    for (const bucket of buckets) bucket.length = 0;
    for (const s of this.stars) {
      const twinkle = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(this.time * s.speed + s.phase), 3);
      buckets[Math.min(buckets.length - 1, Math.floor(twinkle * buckets.length))].push(s);
    }
    ctx.fillStyle = '#fff';
    buckets.forEach((bucket, i) => {
      if (!bucket.length) return;
      ctx.globalAlpha = ((i + 0.5) / buckets.length) * 0.8;
      ctx.beginPath();
      for (const s of bucket) {
        ctx.moveTo(s.x * w + s.size, s.y * h);
        ctx.arc(s.x * w, s.y * h, s.size, 0, TAU);
      }
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  #renderHills([, mid, bottom]) {
    const { ctx, w, h } = this;
    const layers = [
      { base: 0.78, amp: 0.05, freq: 1.6, speed: 0.05, shade: 0.55, alpha: 0.55 },
      { base: 0.85, amp: 0.045, freq: 2.3, speed: 0.08, shade: 0.4, alpha: 0.7 },
      { base: 0.92, amp: 0.035, freq: 3.1, speed: 0.12, shade: 0.25, alpha: 0.9 },
    ];
    for (const layer of layers) {
      const color = mixRgb(mixRgb(mid, bottom, 0.5), [20, 8, 50], 1 - layer.shade);
      const g = ctx.createLinearGradient(0, h * (layer.base - layer.amp), 0, h);
      g.addColorStop(0, rgb(mixRgb(color, [255, 255, 255], 0.12), layer.alpha));
      g.addColorStop(1, rgb(color, layer.alpha));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, h);
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * w;
        const u = i / steps;
        const y =
          h * layer.base +
          Math.sin(u * TAU * layer.freq * 0.5 + this.time * layer.speed) * h * layer.amp +
          Math.sin(u * TAU * layer.freq * 1.3 + this.time * layer.speed * 1.7 + 1.3) * h * layer.amp * 0.35;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    }
  }

  #renderToy(toy) {
    const { ctx } = this;
    const s = Math.max(0, toy.scale);
    if (s < 0.01) return;
    // Squash & stretch from the spring's velocity.
    const stretch = clamp(toy.scaleV * 0.012, -0.25, 0.25);
    const bob = Math.sin(toy.time * 2.1 + toy.seed) * 3;
    const wobble = Math.sin(toy.time * 1.7 + toy.seed) * 0.1;
    const fadeIn = toy.ambient ? clamp(toy.age / 1.2, 0, 1) : 1;

    ctx.save();
    ctx.translate(toy.x, toy.y + bob);

    // Soft colored halo (pre-rendered per color).
    const haloR = toy.r * s * 1.7;
    ctx.globalAlpha = fadeIn;
    ctx.drawImage(this.#haloSprite(toy.color), -haloR, -haloR, haloR * 2, haloR * 2);

    ctx.globalAlpha = fadeIn;
    ctx.rotate(toy.rotation + wobble);
    ctx.scale(s * (1 + stretch), s * (1 - stretch));
    drawToy(ctx, toy);
    ctx.restore();
  }

  #haloSprite(color) {
    let sprite = this.haloSprites.get(color.name);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 128;
      const c = sprite.getContext('2d');
      const g = c.createRadialGradient(64, 64, 64 * 0.18, 64, 64, 64);
      g.addColorStop(0, hsl(color, 18, 0.2));
      g.addColorStop(1, hsl(color, 18, 0));
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
      this.haloSprites.set(color.name, sprite);
    }
    return sprite;
  }

  #renderGlyph(g) {
    const { ctx, dpr } = this;
    const sprite = this.#glyphSprite(g);
    const s = Math.max(0, g.scale) / dpr;
    const stretch = clamp(g.scaleV * 0.01, -0.2, 0.2);

    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.globalAlpha = g.alpha;

    if (!g.leaving) {
      ctx.globalCompositeOperation = 'lighter';
      const glowR = g.size * 0.8 * Math.max(0.2, g.scale);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, glowR);
      glow.addColorStop(0, hsl(g.color, 10, 0.32 * (0.85 + 0.15 * Math.sin(this.time * 4))));
      glow.addColorStop(1, hsl(g.color, 10, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.rotate(g.rotation);
    ctx.scale(s * (1 + stretch), s * (1 - stretch));
    ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
    ctx.restore();
  }

  #renderParticles() {
    const { ctx, dpr } = this;
    let additive = false;
    for (const p of this.particles) {
      if (p.delay > 0) continue;
      const t = p.age / p.life;
      if (p.type === 'sparkle') {
        if (!additive) {
          ctx.globalCompositeOperation = 'lighter';
          additive = true;
        }
        const pulse = Math.sin(t * Math.PI);
        // The sprite's 32px radius covers the glow (1.4 × size).
        const k = ((p.size * 1.4) / 32) * pulse * dpr;
        if (k <= 0) continue;
        const cos = Math.cos(t * 2) * k;
        const sin = Math.sin(t * 2) * k;
        ctx.globalAlpha = pulse;
        ctx.setTransform(cos, sin, -sin, cos, p.x * dpr, p.y * dpr);
        ctx.drawImage(this.sparkleSprites[p.hueIndex], -32, -32);
        continue;
      }
      if (additive) {
        ctx.globalCompositeOperation = 'source-over';
        additive = false;
      }
      if (p.type === 'confetti') {
        const flip = Math.cos(p.flip);
        const cos = Math.cos(p.rot) * dpr;
        const sin = Math.sin(p.rot) * dpr;
        ctx.globalAlpha = 1 - smooth(clamp((t - 0.6) / 0.4, 0, 1));
        ctx.setTransform(cos, sin, -sin * flip, cos * flip, p.x * dpr, p.y * dpr);
        ctx.fillStyle = flip > 0 ? p.front : p.back;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, TAU);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
        }
      } else if (p.type === 'droplet') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = p.fill;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - t * 0.6), 0, TAU);
        ctx.fill();
      } else if (p.type === 'ring') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const e = 1 - Math.pow(1 - t, 3);
        ctx.globalAlpha = (1 - t) * 0.8;
        ctx.strokeStyle = p.stroke;
        ctx.lineWidth = Math.max(1, 7 * (1 - t));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (0.3 + 0.7 * e), 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}

// ---- Pre-rendered sprites ----

const SPARKLE_HUES = 12;
const STAR_BUCKETS = [[], [], [], []];

function hueIndex(hue) {
  return Math.floor((((hue % 360) + 360) % 360) / (360 / SPARKLE_HUES));
}

function confettiColors(color) {
  return { front: hsl(color, 6), back: hsl(color, -10) };
}

/** Glowing four-point twinkles, one per hue bucket. */
function makeSparkleSprites() {
  return Array.from({ length: SPARKLE_HUES }, (_, i) => {
    const hue = (i + 0.5) * (360 / SPARKLE_HUES);
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    ctx.translate(32, 32);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 32);
    g.addColorStop(0, `hsla(${hue}, 100%, 92%, 0.9)`);
    g.addColorStop(1, `hsla(${hue}, 100%, 70%, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, TAU);
    ctx.fill();
    const arm = 32 / 1.4;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const rr = k % 2 === 0 ? arm : arm * 0.18;
      const a = (k * Math.PI) / 4;
      k === 0 ? ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    return c;
  });
}

const AURORA_HUES = 24;
const AURORA_HUE_STEP = 360 / AURORA_HUES;

/** Soft radial glows, one per hue step (creating gradients every frame is slow). */
function makeAuroraSprites() {
  return Array.from({ length: AURORA_HUES }, (_, i) => {
    const hue = i * AURORA_HUE_STEP;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, `hsla(${hue}, 90%, 62%, 0.28)`);
    g.addColorStop(1, `hsla(${hue}, 90%, 62%, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return c;
  });
}

function makeBokehSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.7, 'rgba(255,240,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}
