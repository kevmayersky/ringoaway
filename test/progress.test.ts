/** The stop rule (Stein et al. 2016) and the weekly check-in's week. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safetyAdvice, weekOf } from '../src/progress';

test('a Sunday belongs to the week that started on Monday', () => { assert.equal(weekOf('2026-12-20'), '2026-12-14'); });

test('a new sound is flagged at once; clearly louder only after eight weeks', () => {
  assert.deepEqual(safetyAdvice([{ weekOf: '2026-12-14', loudness: 40, newSound: true }]), { kind: 'new-sound' });
  const later = [['2026-10-05', 40], ['2026-10-12', 42], ['2026-11-30', 58], ['2026-12-07', 60]].map(([w, l]) => ({ weekOf: w as string, loudness: l as number, newSound: false }));
  assert.deepEqual(safetyAdvice(later), { kind: 'louder', points: 18 });
  const sooner = [['2026-11-02', 40], ['2026-11-09', 42], ['2026-11-23', 58], ['2026-12-14', 60]].map(([w, l]) => ({ weekOf: w as string, loudness: l as number, newSound: false }));
  assert.equal(safetyAdvice(sooner), null);
});
