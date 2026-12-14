/** The guided match reaches a pitch, catches octave errors and reports how sure it is. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FINE_STEPS_OCTAVES, currentProbeHz, findMyToneReducer, initialFindMyTone, type FindMyToneAction, type FindMyToneState } from '../src/findMyTone';

const fixed = () => 0.42;
const run = (s: FindMyToneState, actions: FindMyToneAction[]) => actions.reduce((x, a) => findMyToneReducer(x, a, fixed), s);
const start = () => run(initialFindMyTone(fixed), [{ type: 'levelSet' }, { type: 'knowsFrequency', knows: false }, { type: 'chooseSound', soundType: 'tone' }]);

test('agreeing rounds give high confidence and an octave check corrects a slip', () => {
  let s = start();
  while (s.step === 'rate') s = findMyToneReducer(s, { type: 'rate', value: currentProbeHz(s) === 3000 ? 9 : 1 }, fixed);
  assert.equal(s.confidence, 'high');
  s = run(s, FINE_STEPS_OCTAVES.map(() => ({ type: 'fine', choice: 'same' } as FindMyToneAction)));
  assert.deepEqual([...s.octaveOptions].sort((a, b) => a - b), [1500, 3000, 6000]);
  s = run(s, [{ type: 'octave', frequencyHz: 6000 }]);
  assert.equal(s.result?.frequencyHz, 6000);
  assert.equal(s.result?.octaveCorrected, true);
});

test('"I can\'t hear it" in both rounds is named on the result', () => {
  let s = start();
  while (s.step === 'rate') {
    const hz = currentProbeHz(s)!;
    s = findMyToneReducer(s, hz >= 10000 ? { type: 'cantHear' } : { type: 'rate', value: hz === 6000 ? 8 : 1 }, fixed);
  }
  s = run(s, FINE_STEPS_OCTAVES.map(() => ({ type: 'fine', choice: 'same' } as FindMyToneAction)));
  s = run(s, [{ type: 'octave', frequencyHz: s.centreHz! }]);
  assert.deepEqual(s.result?.notHeardHz, [10000, 12000]);
});
