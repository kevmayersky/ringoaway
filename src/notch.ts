/**
 * Hearing notch: removes a band of frequencies centred on a person's tinnitus pitch from whatever they listen to.
 *
 * ONE DEFINITION FOR EVERY PLATFORM. The web (Web Audio `IIRFilterNode`s) and iOS (vDSP biquads in an
 * `MTAudioProcessingTap`) both build the filter from this design, and both test suites compare against
 * `hearing-notch-golden.json`, so a person hears the same band removed on the phone and in the browser.
 *
 * THE DESIGN. An order-8 Butterworth low-pass prototype, transformed to a band-stop with its −3 dB edges at
 * `f·2^(−W/2)` and `f·2^(+W/2)` (W = width in octaves, centred geometrically on f, as in tailor-made notched music),
 * then mapped to digital with the bilinear transform (edges pre-warped). That is 8 biquad sections. Measured
 * (2026-12-13, 44.1 and 48 kHz, f = 250 Hz…12 kHz):
 * - −3 dB exactly at both band edges;
 * - at least 25 dB down across the inner 60 % of the band, and a true zero at the centre;
 * - within 0.03 dB of flat from ¼ octave outside each edge, so the rest of the music is untouched.
 * A cascade of plain RBJ notches was tried first and reached only −13 dB inside the band at that flatness.
 * Simulated in float32 (the iOS signal path) the cascade stays stable at the hardest case, 250 Hz / ½ octave.
 *
 * A missing or out-of-range frequency designs NOTHING (returns null): a filter built on a guessed pitch would remove
 * the wrong part of someone's music without telling them.
 */

export const HEARING_NOTCH_ORDER = 8;

/** Notch widths a person can choose, in octaves. One octave is the default (Okamoto 2010); ½ was used by Stein 2016. */
export const HEARING_NOTCH_WIDTHS = [0.5, 0.75, 1] as const;
export type HearingNotchWidth = (typeof HEARING_NOTCH_WIDTHS)[number];
export const DEFAULT_HEARING_NOTCH_WIDTH: HearingNotchWidth = 1;

/** Frequencies the filter will centre on, in Hz. Matches the matcher's range (`FREQUENCY_CONSTRAINTS`). */
export const HEARING_NOTCH_MIN_HZ = 250;
export const HEARING_NOTCH_MAX_HZ = 13000;

/** One second-order section: y = b0·x + b1·x₋₁ + b2·x₋₂ − a1·y₋₁ − a2·y₋₂ (a0 is 1). */
export interface Biquad {
  b: [number, number, number];
  a: [1, number, number];
}

export interface HearingNotchBand {
  lowHz: number;
  highHz: number;
  /** True when the upper edge had to be pulled below Nyquist for this sample rate. */
  clampedHigh: boolean;
}

export function isHearingNotchWidth(value: unknown): value is HearingNotchWidth {
  return typeof value === 'number' && (HEARING_NOTCH_WIDTHS as readonly number[]).includes(value);
}

export function isHearingNotchFrequency(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= HEARING_NOTCH_MIN_HZ && value <= HEARING_NOTCH_MAX_HZ;
}

/** The −3 dB edges of the removed band. The upper edge never goes past 0.49 × the sample rate. */
export function hearingNotchBand(sampleRate: number, frequencyHz: number, widthOctaves: number): HearingNotchBand {
  const lowHz = frequencyHz * 2 ** (-widthOctaves / 2);
  const wantedHigh = frequencyHz * 2 ** (widthOctaves / 2);
  const limit = sampleRate * 0.49;
  return { lowHz, highHz: Math.min(wantedHigh, limit), clampedHigh: wantedHigh > limit };
}

interface Complex { re: number; im: number }
const cx = (re: number, im = 0): Complex => ({ re, im });
const cAdd = (a: Complex, b: Complex) => cx(a.re + b.re, a.im + b.im);
const cSub = (a: Complex, b: Complex) => cx(a.re - b.re, a.im - b.im);
const cMul = (a: Complex, b: Complex) => cx(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const cDiv = (a: Complex, b: Complex) => {
  const d = b.re * b.re + b.im * b.im;
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
};
const cSqrt = (a: Complex) => {
  const r = Math.hypot(a.re, a.im);
  return cx(Math.sqrt((r + a.re) / 2), (a.im < 0 ? -1 : 1) * Math.sqrt((r - a.re) / 2));
};

/**
 * Design the band-stop. Returns null (and designs nothing) for a missing or out-of-range frequency or width, or a
 * sample rate the band does not fit in.
 */
export function designHearingNotch(sampleRate: number, frequencyHz: number | null | undefined, widthOctaves: number | null | undefined): Biquad[] | null {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) return null;
  if (!isHearingNotchFrequency(frequencyHz) || !isHearingNotchWidth(widthOctaves)) return null;
  const { lowHz, highHz } = hearingNotchBand(sampleRate, frequencyHz, widthOctaves);
  if (!(highHz > lowHz)) return null;

  const fs = sampleRate;
  const warp = (hz: number) => 2 * fs * Math.tan((Math.PI * hz) / fs);
  const wl = warp(lowHz);
  const wu = warp(highHz);
  const w0 = Math.sqrt(wl * wu);
  const bandwidth = wu - wl;
  // Every section's zeros sit on the unit circle at the (digital) centre frequency.
  const theta0 = 2 * Math.atan(w0 / (2 * fs));
  const b1 = -2 * Math.cos(theta0);

  const n = HEARING_NOTCH_ORDER;
  const sections: Biquad[] = [];
  // Upper-half-plane prototype poles; each gives two band-stop poles, each paired with its conjugate in one section.
  for (let k = 0; k < n / 2; k++) {
    const angle = (Math.PI * (2 * k + n + 1)) / (2 * n);
    const p = cx(Math.cos(angle), Math.sin(angle));
    const disc = cSqrt(cSub(cx(bandwidth * bandwidth), cMul(cx(4 * w0 * w0), cMul(p, p))));
    for (const sign of [1, -1]) {
      const s = cDiv(cAdd(cx(bandwidth), cx(sign * disc.re, sign * disc.im)), cMul(cx(2), p));
      const z = cDiv(cAdd(cx(2 * fs), s), cSub(cx(2 * fs), s));
      const a1 = -2 * z.re;
      const a2 = z.re * z.re + z.im * z.im;
      // Unity gain at DC, where a band-stop passes everything.
      const g = (1 + a1 + a2) / (2 + b1);
      sections.push({ b: [g, g * b1, g], a: [1, a1, a2] });
    }
  }
  return sections;
}

/** Magnitude of the whole cascade at one frequency, in dB. Floors at −240 dB (the centre is a true zero). */
/**
 * EDGE LIFT (optional, off by default): a gentle boost just outside each edge of the notch, so the music around the gap
 * sounds fuller and the ringing stands out less. The shape follows Stein et al. 2015 (PLoS One 10:e0126494): bands of
 * ⅜ octave on each side of the notch. The level does not: the study lifted them by 20 dB on music whose spectrum had
 * been flattened first; on ordinary music that clips and sounds harsh, so this lifts by 6 dB.
 * Two RBJ peaking sections, each ⅜ octave wide (between its half-gain points), centred 3⁄16 octave outside an edge.
 * A section whose centre would sit above 0.45 × the sample rate is left out (there is no room for it below Nyquist).
 */
export const HEARING_EDGE_LIFT_DB = 6;
export const HEARING_EDGE_LIFT_OCTAVES = 3 / 8;

export function designHearingEdgeLift(sampleRate: number, frequencyHz: number | null | undefined, widthOctaves: number | null | undefined): Biquad[] | null {
  if (!Number.isFinite(sampleRate) || sampleRate < 8000) return null;
  if (!isHearingNotchFrequency(frequencyHz) || !isHearingNotchWidth(widthOctaves)) return null;
  const { lowHz, highHz } = hearingNotchBand(sampleRate, frequencyHz, widthOctaves);
  const half = HEARING_EDGE_LIFT_OCTAVES / 2;
  const centres = [lowHz * 2 ** -half, highHz * 2 ** half].filter((hz) => hz < 0.45 * sampleRate);
  const A = 10 ** (HEARING_EDGE_LIFT_DB / 40);
  return centres.map((hz) => {
    const w0 = (2 * Math.PI * hz) / sampleRate;
    const alpha = Math.sin(w0) * Math.sinh(((Math.LN2 / 2) * HEARING_EDGE_LIFT_OCTAVES * w0) / Math.sin(w0));
    const a0 = 1 + alpha / A;
    return {
      b: [(1 + alpha * A) / a0, (-2 * Math.cos(w0)) / a0, (1 - alpha * A) / a0],
      a: [1, (-2 * Math.cos(w0)) / a0, (1 - alpha / A) / a0],
    };
  });
}

/**
 * REBALANCE (optional, off by default): the first step of Stein et al.'s method. Music has far less energy in the
 * treble than the bass; the studies "equalized" it, moving energy from low to high, so the notch removes something
 * audible. The papers give no figure for how much, so this is a fixed, gentle tilt, not a copy:
 * - about +3 dB per octave from 1 to 4 kHz, peaking near +4.7 dB at 4 kHz, the bass about 7 dB down;
 * - back to about 0 dB above 10 kHz, so nothing is added where treble is often heard as sharp;
 * - level-matched for pink noise (equal energy per octave, 31.5 Hz–16 kHz), so it is not simply louder.
 * Three RBJ shelves (slope 0.6): low shelf 500 Hz −5 dB, high shelf 2 kHz +10 dB, high shelf 10 kHz −10 dB. The level
 * match is folded into the first section. The same for every tone: it reshapes the music, not the notch.
 */
export const HEARING_REBALANCE_SHELVES = [
  { kind: 'low', hz: 500, db: -5 },
  { kind: 'high', hz: 2000, db: 10 },
  { kind: 'high', hz: 10000, db: -10 },
] as const;
const REBALANCE_SLOPE = 0.6;

function rbjShelf(kind: 'low' | 'high', sampleRate: number, hz: number, gainDb: number, slope: number): Biquad {
  const A = 10 ** (gainDb / 40);
  const w0 = (2 * Math.PI * hz) / sampleRate;
  const cs = Math.cos(w0);
  const alpha = (Math.sin(w0) / 2) * Math.sqrt((A + 1 / A) * (1 / slope - 1) + 2);
  const t = 2 * Math.sqrt(A) * alpha;
  const sign = kind === 'low' ? 1 : -1;
  const b0 = A * ((A + 1) - sign * (A - 1) * cs + t);
  const b1 = sign * 2 * A * ((A - 1) - sign * (A + 1) * cs);
  const b2 = A * ((A + 1) - sign * (A - 1) * cs - t);
  const a0 = (A + 1) + sign * (A - 1) * cs + t;
  const a1 = -sign * 2 * ((A - 1) + sign * (A + 1) * cs);
  const a2 = (A + 1) + sign * (A - 1) * cs - t;
  return { b: [b0 / a0, b1 / a0, b2 / a0], a: [1, a1 / a0, a2 / a0] };
}

export function designHearingRebalance(sampleRate: number): Biquad[] | null {
  if (!Number.isFinite(sampleRate) || sampleRate < 32000) return null; // the 10 kHz shelf needs room below Nyquist
  const sections = HEARING_REBALANCE_SHELVES.map((s) => rbjShelf(s.kind, sampleRate, s.hz, s.db, REBALANCE_SLOPE));
  let power = 0;
  let count = 0;
  for (let hz = 31.5; hz <= 16000; hz *= 2 ** (1 / 12)) { power += 10 ** (hearingNotchResponseDb(sections, sampleRate, hz) / 10); count++; }
  const makeup = Math.sqrt(count / power);
  const [first, ...rest] = sections;
  return [{ b: [first.b[0] * makeup, first.b[1] * makeup, first.b[2] * makeup], a: first.a }, ...rest];
}

/**
 * The whole filter a profile asks for: the rebalance when it is on, the notch, then the edge lift when it is on.
 * Null when the notch can't be designed (no valid tone: nothing is changed at all).
 */
export function designHearingFilter(sampleRate: number, frequencyHz: number | null | undefined, widthOctaves: number | null | undefined, edgeLift = false, rebalance = false): Biquad[] | null {
  const notch = designHearingNotch(sampleRate, frequencyHz, widthOctaves);
  if (!notch) return null;
  return [
    ...(rebalance ? designHearingRebalance(sampleRate) ?? [] : []),
    ...notch,
    ...(edgeLift ? designHearingEdgeLift(sampleRate, frequencyHz, widthOctaves) ?? [] : []),
  ];
}

export function hearingNotchResponseDb(sections: Biquad[], sampleRate: number, frequencyHz: number): number {
  const w = (2 * Math.PI * frequencyHz) / sampleRate;
  const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  let db = 0;
  for (const { b, a } of sections) {
    const nr = b[0] + b[1] * c1 + b[2] * c2;
    const ni = -(b[1] * s1 + b[2] * s2);
    const dr = 1 + a[1] * c1 + a[2] * c2;
    const di = -(a[1] * s1 + a[2] * s2);
    db += 10 * Math.log10(Math.max((nr * nr + ni * ni) / (dr * dr + di * di), 1e-24));
  }
  return Math.max(db, -240);
}

/** Bandpass Q for previewing the removed band ("hear what's removed"): the same edges, one biquad. */
export function hearingNotchPreviewQ(widthOctaves: number): number {
  const ratio = 2 ** widthOctaves;
  return Math.sqrt(ratio) / (ratio - 1);
}
