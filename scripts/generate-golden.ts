/**
 * Writes Sources/RingoAway/Resources/hearing-notch-golden.json (one file: the Swift package bundles it, the npm
 * package ships it): the filter's magnitude at fixed frequencies for a grid of sample rates,
 * centres, widths and options. The TypeScript tests (test/notch.test.ts) and the Swift port both compare against it,
 * so every implementation removes the same band.
 *
 * Regenerate only when the design changes on purpose:  npx tsx scripts/generate-golden.ts   (from the package root)
 */
import { writeFileSync } from 'fs';
import path from 'path';
import { designHearingFilter, hearingNotchResponseDb, HEARING_NOTCH_ORDER, HEARING_NOTCH_WIDTHS } from '../src/notch';

/** Responses below this are compared as equal: both are "silent", and float detail there is noise. */
const FLOOR_DB = -120;
const SAMPLE_RATES = [44100, 48000];
const CENTRES = [250, 1000, 4000, 8000, 12000];

const probes = (sampleRate: number, centre: number, width: number): number[] => {
  const grid = Array.from({ length: 40 }, (_, i) => 20 * 1000 ** (i / 39)); // 20 Hz … 20 kHz, log-spaced
  const octaves = [0, 0.15, 0.3, 0.5, 0.75].flatMap((k) => [k * width, -k * width])
    .concat([width / 2 + 0.25, -(width / 2 + 0.25)])
    .concat([width / 2 + 3 / 16, -(width / 2 + 3 / 16), width / 2 + 1, -(width / 2 + 1)]); // edge-lift centres and an octave past them
  const near = octaves.map((o) => centre * 2 ** o);
  return [...new Set([...grid, ...near].map((f) => Math.round(f * 100) / 100))]
    .filter((f) => f > 0 && f < sampleRate * 0.49)
    .sort((a, b) => a - b);
};

// Every notch alone, with the edge lift, with the rebalance, and with both (a missing flag means off).
const OPTIONS = [{ edgeLift: false, rebalance: false }, { edgeLift: true, rebalance: false }, { edgeLift: false, rebalance: true }, { edgeLift: true, rebalance: true }];
const cases = OPTIONS.flatMap(({ edgeLift, rebalance }) => SAMPLE_RATES.flatMap((sampleRate) => CENTRES.flatMap((frequencyHz) => HEARING_NOTCH_WIDTHS.map((widthOctaves) => {
  const sections = designHearingFilter(sampleRate, frequencyHz, widthOctaves, edgeLift, rebalance);
  if (!sections) throw new Error(`no design for ${sampleRate}/${frequencyHz}/${widthOctaves}`);
  return {
    sampleRate,
    frequencyHz,
    widthOctaves,
    ...(edgeLift ? { edgeLift: true } : {}),
    ...(rebalance ? { rebalance: true } : {}),
    points: probes(sampleRate, frequencyHz, widthOctaves).map((hz) => {
      const db = hearingNotchResponseDb(sections, sampleRate, hz);
      return [hz, Math.round(Math.max(db, FLOOR_DB) * 10000) / 10000];
    }),
  };
}))));

const out = { generatedBy: 'scripts/hearing/generate-hearing-notch-golden.ts', order: HEARING_NOTCH_ORDER, floorDb: FLOOR_DB, toleranceDb: 0.01, cases };
const file = path.join(process.cwd(), 'Sources/RingoAway/Resources/hearing-notch-golden.json');
writeFileSync(file, `${JSON.stringify(out)}\n`);
console.log(`wrote ${cases.length} cases to ${file}`);
