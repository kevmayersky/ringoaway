/** The filter matches its golden vectors and meets its stated specification. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { designHearingFilter, designHearingNotch, designHearingRebalance, hearingNotchResponseDb } from '../src/notch';

const golden = JSON.parse(readFileSync(new URL('../Sources/RingoAway/Resources/hearing-notch-golden.json', import.meta.url), 'utf8'));

test('matches every golden vector', () => {
  assert.equal(golden.cases.length, 120);
  for (const c of golden.cases) {
    const s = designHearingFilter(c.sampleRate, c.frequencyHz, c.widthOctaves, c.edgeLift === true, c.rebalance === true)!;
    for (const [hz, expected] of c.points) {
      const actual = Math.max(hearingNotchResponseDb(s, c.sampleRate, hz), golden.floorDb);
      assert.ok(Math.abs(actual - expected) <= golden.toleranceDb, `${c.sampleRate}/${c.frequencyHz}/${c.widthOctaves} at ${hz} Hz: ${actual} vs ${expected}`);
    }
  }
});

test('the notch is at least 25 dB down across its inner 60 % and flat a quarter octave outside', () => {
  for (const w of [0.5, 0.75, 1]) {
    const s = designHearingNotch(48000, 4000, w)!;
    for (let k = -0.3; k <= 0.3; k += 0.05) assert.ok(hearingNotchResponseDb(s, 48000, 4000 * 2 ** (k * w)) < -25);
    assert.ok(Math.abs(hearingNotchResponseDb(s, 48000, 4000 * 2 ** (w / 2 + 0.25))) < 0.05);
    assert.ok(Math.abs(hearingNotchResponseDb(s, 48000, 4000 * 2 ** -(w / 2 + 0.25))) < 0.05);
  }
});

test('a missing or out-of-range tone designs nothing', () => {
  for (const f of [null, undefined, Number(''), 100, 20000]) assert.equal(designHearingNotch(48000, f as number, 1), null);
});

test('the rebalance stays under +6 dB and adds nothing above 14 kHz', () => {
  const s = designHearingRebalance(48000)!;
  for (let hz = 20; hz < 20000; hz *= 1.02) assert.ok(hearingNotchResponseDb(s, 48000, hz) < 6);
  for (const hz of [14000, 16000]) assert.ok(hearingNotchResponseDb(s, 48000, hz) < 0.5);
});
