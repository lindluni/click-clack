import assert from 'node:assert/strict';
import { test } from 'node:test';

import { charForKeyEvent, degreeToMidi, midiForKey, PENTATONIC, stepPentatonic } from '../src/js/keymap.js';

test('letters and digits are allowed and uppercased', () => {
  assert.equal(charForKeyEvent({ key: 'a', code: 'KeyA' }), 'A');
  assert.equal(charForKeyEvent({ key: 'Z', code: 'KeyZ' }), 'Z');
  assert.equal(charForKeyEvent({ key: '7', code: 'Digit7' }), '7');
  assert.equal(charForKeyEvent({ key: '3', code: 'Numpad3' }), '3');
});

test('modified keys fall back to the physical key', () => {
  assert.equal(charForKeyEvent({ key: '!', code: 'Digit1' }), '1');
  assert.equal(charForKeyEvent({ key: 'å', code: 'KeyA' }), 'A');
  assert.equal(charForKeyEvent({ key: 'ф', code: 'KeyA' }), 'A');
});

test('every other key is rejected', () => {
  for (const [key, code] of [
    ['Tab', 'Tab'],
    [' ', 'Space'],
    ['Enter', 'Enter'],
    ['Escape', 'Escape'],
    ['F5', 'F5'],
    ['Meta', 'MetaLeft'],
    ['ArrowUp', 'ArrowUp'],
    ['-', 'Minus'],
    ['+', 'NumpadAdd'],
    ['Backspace', 'Backspace'],
  ]) {
    assert.equal(charForKeyEvent({ key, code }), null, `${key} should be ignored`);
  }
  assert.equal(charForKeyEvent({ key: 'a', code: 'KeyA', isComposing: true }), null);
});

test('every playable key lands on the pentatonic scale', () => {
  const codes = [
    ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => [`Key${c}`, c]),
    ...'0123456789'.split('').map((d) => [`Digit${d}`, d]),
  ];
  for (const [code, char] of codes) {
    const midi = midiForKey(code, char);
    assert.ok(PENTATONIC.includes(midi % 12), `${code} → ${midi}`);
    assert.ok(midi >= 48 && midi <= 91, `${code} → ${midi} in range`);
  }
});

test('notes rise left to right along a keyboard row', () => {
  const row = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL'];
  const notes = row.map((code) => midiForKey(code, code.slice(3)));
  assert.deepEqual([...notes].sort((a, b) => a - b), notes);
});

test('stepPentatonic walks the scale', () => {
  assert.equal(stepPentatonic(degreeToMidi(5), 2), degreeToMidi(7));
});
