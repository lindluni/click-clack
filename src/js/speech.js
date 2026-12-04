// Says the letter or number aloud using the platform's built-in voices.

const LETTER_NAMES = {
  A: 'ay', B: 'bee', C: 'see', D: 'dee', E: 'ee', F: 'eff', G: 'jee', H: 'aitch',
  I: 'eye', J: 'jay', K: 'kay', L: 'ell', M: 'em', N: 'en', O: 'oh', P: 'pee',
  Q: 'cue', R: 'ar', S: 'ess', T: 'tee', U: 'you', V: 'vee', W: 'double you',
  X: 'ex', Y: 'why', Z: 'zee',
};
const NUMBER_NAMES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const FRIENDLY_VOICES = [/samantha/i, /ava/i, /allison/i, /google us english/i, /jenny/i, /aria/i, /zira/i, /karen/i];

export function spokenName(char) {
  if (/^[0-9]$/.test(char)) return NUMBER_NAMES[Number(char)];
  return LETTER_NAMES[char] ?? char;
}

export class Speaker {
  constructor() {
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    this.voice = null;
    this.timer = null;
    if (this.synth) {
      this.#pickVoice();
      this.synth.addEventListener?.('voiceschanged', () => this.#pickVoice());
    }
  }

  get available() {
    return Boolean(this.synth);
  }

  #pickVoice() {
    const voices = this.synth.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('en'));
    for (const pattern of FRIENDLY_VOICES) {
      const match = voices.find((v) => pattern.test(v.name));
      if (match) {
        this.voice = match;
        return;
      }
    }
    this.voice = voices.find((v) => v.default) ?? voices[0] ?? null;
  }

  /** Speaks after a short pause so keyboard mashing says only the last key. */
  say(char) {
    if (!this.synth) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      try {
        this.synth.cancel();
        const utterance = new SpeechSynthesisUtterance(spokenName(char));
        if (this.voice) utterance.voice = this.voice;
        utterance.rate = 0.85;
        utterance.pitch = 1.25;
        utterance.volume = 0.95;
        this.synth.speak(utterance);
      } catch {
        // Speech is a bonus; never let it break play.
      }
    }, 160);
  }
}
