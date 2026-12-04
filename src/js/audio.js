// Click Clack sound engine: everything is synthesized live with Web Audio, so
// there are no sample files and every note can be panned to where the toy pops.

import { midiToFrequency } from './keymap.js';

// Each instrument is a stack of partials: [frequency ratio, gain, decay seconds].
// An optional FM pair adds the shimmering "ting" of a bell or celesta.
const INSTRUMENTS = {
  celesta: {
    attack: 0.003,
    partials: [[1, 1, 2.8], [2, 0.28, 1.2], [3, 0.12, 0.6], [4.02, 0.06, 0.35]],
    fm: { ratio: 4, index: 1.4, decay: 0.45 },
  },
  marimba: {
    attack: 0.002,
    partials: [[1, 1, 1.4], [3.93, 0.32, 0.22], [9.87, 0.1, 0.06]],
    fm: { ratio: 1, index: 0.6, decay: 0.1 },
  },
  glass: {
    attack: 0.012,
    partials: [[1, 0.9, 3.4], [2.0, 0.35, 2.2], [2.99, 0.18, 1.4], [5.04, 0.05, 0.6]],
    fm: { ratio: 3.5, index: 0.5, decay: 1.2 },
  },
  kalimba: {
    attack: 0.002,
    partials: [[1, 1, 1.9], [5.95, 0.16, 0.12], [2.01, 0.12, 0.5]],
    fm: { ratio: 7.1, index: 0.9, decay: 0.05 },
  },
};

// Dreamy chord progression (I – vi – IV – V in C) that the pentatonic melody
// always fits over.
const PAD_CHORDS = [
  [48, 55, 64, 67, 74],
  [45, 52, 60, 64, 67],
  [41, 48, 57, 64, 67],
  [43, 50, 59, 62, 69],
];
const PAD_CHORD_SECONDS = 9;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.settings = { volume: 0.8, notes: true, pad: true };
    this.activeVoices = 0;
    this.padTimer = null;
    this.padVoices = [];
    this.padIndex = 0;
  }

  /** Creates or resumes the AudioContext. Call from a user gesture. */
  unlock() {
    if (!this.ctx) this.#build();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.settings.pad && !this.padTimer) this.#startPad();
  }

  configure(settings) {
    this.settings = { ...this.settings, ...settings };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.settings.volume, now, 0.05);
    if (this.settings.pad) this.#startPad();
    else this.#stopPad();
  }

  #build() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 14;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.25;
    compressor.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.settings.volume;
    this.master.connect(compressor);

    // Warm, generated hall reverb.
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.#impulse(3.4, 2.6);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.42;
    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.master);

    // Soft feedback echo that sparkles in the background.
    this.delay = ctx.createDelay(1.5);
    this.delay.delayTime.value = 0.34;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.28;
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.value = 2600;
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 0.16;
    this.delaySend.connect(this.delay);
    this.delay.connect(delayTone);
    delayTone.connect(feedback);
    feedback.connect(this.delay);
    delayTone.connect(this.master);
    delayTone.connect(this.reverbSend);

    this.noise = this.#noiseBuffer(0.5);
  }

  #impulse(seconds, decay) {
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // The tail gets progressively darker, like a real room.
        const smoothing = 0.15 + 0.8 * t;
        lp += ((Math.random() * 2 - 1) - lp) * (1 - smoothing);
        data[i] = lp * Math.pow(1 - t, decay) * (i < 60 ? i / 60 : 1);
      }
    }
    return buffer;
  }

  #noiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  /** Routes a source into the mix with stereo position and effect sends. */
  #output(pan, { reverb = 1, delay = 0 } = {}) {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    let tail = gain;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(panner);
      tail = panner;
    }
    tail.connect(this.master);
    if (reverb > 0) {
      const send = ctx.createGain();
      send.gain.value = reverb;
      tail.connect(send);
      send.connect(this.reverbSend);
    }
    if (delay > 0) {
      const send = ctx.createGain();
      send.gain.value = delay;
      tail.connect(send);
      send.connect(this.delaySend);
    }
    return gain;
  }

  /** Disconnects a voice's output chain once its sound has finished. */
  #release(node, seconds) {
    setTimeout(() => node.disconnect(), (seconds + 0.5) * 1000);
  }

  #ready() {
    return this.ctx && this.ctx.state !== 'closed';
  }

  /** Plays a melodic note. `when` is seconds from now. */
  note(midi, { instrument = 'celesta', pan = 0, velocity = 0.9, when = 0, delaySend = 0.6 } = {}) {
    if (!this.#ready() || !this.settings.notes) return;
    if (this.activeVoices > 48) return;
    const preset = INSTRUMENTS[instrument] || INSTRUMENTS.celesta;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.005 + when;
    const freq = midiToFrequency(midi);
    // High notes ring shorter and quieter, low notes longer, like real bars.
    const lengthScale = Math.max(0.55, Math.min(1.35, 1.35 - (midi - 48) * 0.022));
    const level = velocity * 0.32 * Math.max(0.55, Math.min(1.1, 1.15 - (midi - 60) * 0.012));

    const out = this.#output(pan, { reverb: 1, delay: delaySend });
    out.gain.value = level;

    let longest = 0;
    let fmMod = null;
    if (preset.fm) {
      const modulator = ctx.createOscillator();
      modulator.frequency.value = freq * preset.fm.ratio;
      fmMod = ctx.createGain();
      fmMod.gain.setValueAtTime(freq * preset.fm.index, t);
      fmMod.gain.exponentialRampToValueAtTime(freq * 0.01 + 0.01, t + preset.fm.decay * lengthScale);
      modulator.connect(fmMod);
      modulator.start(t);
      modulator.stop(t + preset.fm.decay * lengthScale + 0.05);
    }

    for (const [ratio, gainValue, decay] of preset.partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;
      // A tiny random detune keeps repeated notes from sounding robotic.
      osc.detune.value = (Math.random() - 0.5) * 6;
      if (fmMod && ratio === 1) fmMod.connect(osc.frequency);
      const env = ctx.createGain();
      const dur = decay * lengthScale;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(gainValue, t + preset.attack);
      env.gain.exponentialRampToValueAtTime(0.0001, t + preset.attack + dur);
      osc.connect(env);
      env.connect(out);
      osc.start(t);
      osc.stop(t + preset.attack + dur + 0.05);
      longest = Math.max(longest, preset.attack + dur);
      this.activeVoices++;
      osc.onended = () => {
        this.activeVoices--;
        env.disconnect();
      };
    }
    this.#release(out, when + longest);
    return longest;
  }

  /** Bubbly "bloop" that accompanies every pop. */
  pop(pan = 0, volume = 1) {
    if (!this.#ready() || !this.settings.notes) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.003;
    const out = this.#output(pan, { reverb: 0.25 });
    out.gain.value = 0.32 * volume;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const start = 380 + Math.random() * 180;
    osc.frequency.setValueAtTime(start, t);
    osc.frequency.exponentialRampToValueAtTime(start * 3.2, t + 0.07);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + 0.14);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2400 + Math.random() * 1200;
    band.Q.value = 1.4;
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.5, t);
    nEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    noise.connect(band).connect(nEnv).connect(out);
    noise.start(t, Math.random() * 0.4, 0.05);
    this.#release(out, 0.2);
  }

  /** A gentle cascade of tiny high chimes, like fairy dust. */
  sparkle(pan = 0, count = 3) {
    if (!this.#ready() || !this.settings.notes || this.activeVoices > 36) return;
    const ctx = this.ctx;
    const highNotes = [84, 86, 88, 91, 93, 96, 98, 100];
    for (let i = 0; i < count; i++) {
      const t = ctx.currentTime + 0.05 + i * (0.05 + Math.random() * 0.05);
      const midi = highNotes[Math.floor(Math.random() * highNotes.length)];
      const out = this.#output(pan + (Math.random() - 0.5) * 0.6, { reverb: 1.4, delay: 0.8 });
      out.gain.value = 0.045;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = midiToFrequency(midi);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(1, t + 0.004);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.connect(env).connect(out);
      osc.start(t);
      osc.stop(t + 0.55);
      this.#release(out, t - ctx.currentTime + 0.6);
    }
  }

  #startPad() {
    if (this.padTimer || !this.#ready()) return;
    const step = () => {
      this.#playPadChord(PAD_CHORDS[this.padIndex % PAD_CHORDS.length]);
      this.padIndex++;
    };
    step();
    this.padTimer = setInterval(step, PAD_CHORD_SECONDS * 1000);
  }

  #stopPad() {
    clearInterval(this.padTimer);
    this.padTimer = null;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const voice of this.padVoices) {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime(0, now, 0.4);
      voice.oscs.forEach((o) => {
        try {
          o.stop(now + 2.5);
        } catch {
          // Already stopped.
        }
      });
    }
    this.padVoices = [];
  }

  #playPadChord(chord) {
    const ctx = this.ctx;
    const t = ctx.currentTime + 0.05;
    const hold = PAD_CHORD_SECONDS;
    const fadeIn = 3.2;
    const fadeOut = 4.5;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.linearRampToValueAtTime(1100, t + hold * 0.6);
    filter.frequency.linearRampToValueAtTime(700, t + hold + fadeOut);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.055, t + fadeIn);
    gain.gain.setValueAtTime(0.055, t + hold);
    gain.gain.linearRampToValueAtTime(0, t + hold + fadeOut);

    const out = this.#output(0, { reverb: 1.6 });
    out.gain.value = 1;
    filter.connect(gain).connect(out);

    const oscs = [];
    chord.forEach((midi, i) => {
      for (const detune of [-8, 8]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = midiToFrequency(midi);
        osc.detune.value = detune + (Math.random() - 0.5) * 4;
        const voiceGain = ctx.createGain();
        voiceGain.gain.value = (i === 0 ? 0.9 : 0.55) / chord.length;
        if (ctx.createStereoPanner) {
          const pan = ctx.createStereoPanner();
          pan.pan.value = detune < 0 ? -0.45 : 0.45;
          osc.connect(voiceGain).connect(pan).connect(filter);
        } else {
          osc.connect(voiceGain).connect(filter);
        }
        osc.start(t);
        osc.stop(t + hold + fadeOut + 0.1);
        oscs.push(osc);
      }
    });

    const voice = { gain, oscs };
    this.padVoices.push(voice);
    oscs[0].onended = () => {
      this.padVoices = this.padVoices.filter((v) => v !== voice);
      gain.disconnect();
      out.disconnect();
    };
  }
}
