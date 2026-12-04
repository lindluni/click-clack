// Pure helpers that decide which keys are "toys" and which note each one plays.
// Kept free of DOM/audio dependencies so they can be unit-tested with node.

/** Major pentatonic scale degrees (C D E G A): any combination sounds sweet. */
export const PENTATONIC = [0, 2, 4, 7, 9];

/** MIDI note of scale degree 0 (C3). */
export const BASE_MIDI = 48;

// Physical keyboard rows, bottom to top. Notes rise left-to-right and from the
// bottom row to the top row, so sweeping across the keyboard plays a scale.
const ROWS = [
  { start: 0, codes: ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM'] },
  { start: 3, codes: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL'] },
  { start: 6, codes: ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP'] },
  { start: 9, codes: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'] },
];

const DEGREE_BY_CODE = new Map();
for (const row of ROWS) {
  row.codes.forEach((code, i) => DEGREE_BY_CODE.set(code, row.start + i));
}
for (let d = 0; d <= 9; d++) {
  DEGREE_BY_CODE.set(`Numpad${d}`, DEGREE_BY_CODE.get(`Digit${d}`));
}

/** Converts a pentatonic scale degree into a MIDI note number. */
export function degreeToMidi(degree) {
  const octave = Math.floor(degree / PENTATONIC.length);
  const step = ((degree % PENTATONIC.length) + PENTATONIC.length) % PENTATONIC.length;
  return BASE_MIDI + octave * 12 + PENTATONIC[step];
}

export function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Returns the uppercase letter/digit a key event represents, or null if the key
 * is not allowed. Prefers the layout-aware `key` (so AZERTY users see the
 * letter printed on their key), falling back to the physical `code` when the
 * OS produced something else (Shift+1 → "!", Option+A → "å", non-Latin layouts).
 */
export function charForKeyEvent({ key, code, isComposing } = {}) {
  if (isComposing) return null;
  if (typeof key === 'string' && /^[a-z0-9]$/i.test(key)) {
    return key.toUpperCase();
  }
  if (typeof code === 'string') {
    const letter = /^Key([A-Z])$/.exec(code);
    if (letter) return letter[1];
    const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code);
    if (digit) return digit[1];
  }
  return null;
}

/** MIDI note for an allowed key, based on its physical position. */
export function midiForKey(code, char) {
  if (DEGREE_BY_CODE.has(code)) {
    return degreeToMidi(DEGREE_BY_CODE.get(code));
  }
  // Fallback for unusual keyboards: spread characters over the scale.
  if (/^[0-9]$/.test(char)) {
    return degreeToMidi(9 + ((Number(char) + 9) % 10));
  }
  const index = char.charCodeAt(0) - 65;
  return degreeToMidi(Math.max(0, Math.min(25, index)) % 16 + 2);
}

export function isDigit(char) {
  return /^[0-9]$/.test(char);
}

/** Moves a MIDI note `steps` positions along the pentatonic scale. */
export function stepPentatonic(midi, steps) {
  for (let degree = 0; degree < 60; degree++) {
    if (degreeToMidi(degree) >= midi) return degreeToMidi(degree + steps);
  }
  return midi;
}
