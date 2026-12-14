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
export declare const HEARING_NOTCH_ORDER = 8;
/** Notch widths a person can choose, in octaves. One octave is the default (Okamoto 2010); ½ was used by Stein 2016. */
export declare const HEARING_NOTCH_WIDTHS: readonly [0.5, 0.75, 1];
export type HearingNotchWidth = (typeof HEARING_NOTCH_WIDTHS)[number];
export declare const DEFAULT_HEARING_NOTCH_WIDTH: HearingNotchWidth;
/** Frequencies the filter will centre on, in Hz. Matches the matcher's range (`FREQUENCY_CONSTRAINTS`). */
export declare const HEARING_NOTCH_MIN_HZ = 250;
export declare const HEARING_NOTCH_MAX_HZ = 13000;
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
export declare function isHearingNotchWidth(value: unknown): value is HearingNotchWidth;
export declare function isHearingNotchFrequency(value: unknown): value is number;
/** The −3 dB edges of the removed band. The upper edge never goes past 0.49 × the sample rate. */
export declare function hearingNotchBand(sampleRate: number, frequencyHz: number, widthOctaves: number): HearingNotchBand;
/**
 * Design the band-stop. Returns null (and designs nothing) for a missing or out-of-range frequency or width, or a
 * sample rate the band does not fit in.
 */
export declare function designHearingNotch(sampleRate: number, frequencyHz: number | null | undefined, widthOctaves: number | null | undefined): Biquad[] | null;
/** Magnitude of the whole cascade at one frequency, in dB. Floors at −240 dB (the centre is a true zero). */
/**
 * EDGE LIFT (optional, off by default): a gentle boost just outside each edge of the notch, so the music around the gap
 * sounds fuller and the ringing stands out less. The shape follows Stein et al. 2015 (PLoS One 10:e0126494): bands of
 * ⅜ octave on each side of the notch. The level does not: the study lifted them by 20 dB on music whose spectrum had
 * been flattened first; on ordinary music that clips and sounds harsh, so this lifts by 6 dB.
 * Two RBJ peaking sections, each ⅜ octave wide (between its half-gain points), centred 3⁄16 octave outside an edge.
 * A section whose centre would sit above 0.45 × the sample rate is left out (there is no room for it below Nyquist).
 */
export declare const HEARING_EDGE_LIFT_DB = 6;
export declare const HEARING_EDGE_LIFT_OCTAVES: number;
export declare function designHearingEdgeLift(sampleRate: number, frequencyHz: number | null | undefined, widthOctaves: number | null | undefined): Biquad[] | null;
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
export declare const HEARING_REBALANCE_SHELVES: readonly [{
    readonly kind: "low";
    readonly hz: 500;
    readonly db: -5;
}, {
    readonly kind: "high";
    readonly hz: 2000;
    readonly db: 10;
}, {
    readonly kind: "high";
    readonly hz: 10000;
    readonly db: -10;
}];
export declare function designHearingRebalance(sampleRate: number): Biquad[] | null;
/**
 * The whole filter a profile asks for: the rebalance when it is on, the notch, then the edge lift when it is on.
 * Null when the notch can't be designed (no valid tone: nothing is changed at all).
 */
export declare function designHearingFilter(sampleRate: number, frequencyHz: number | null | undefined, widthOctaves: number | null | undefined, edgeLift?: boolean, rebalance?: boolean): Biquad[] | null;
export declare function hearingNotchResponseDb(sections: Biquad[], sampleRate: number, frequencyHz: number): number;
/** Bandpass Q for previewing the removed band ("hear what's removed"): the same edges, one biquad. */
export declare function hearingNotchPreviewQ(widthOctaves: number): number;
