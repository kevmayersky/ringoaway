export type HearingSoundType = 'tone' | 'noise';
export type HearingMatchConfidence = 'high' | 'medium' | 'low';
export type HearingMatchMethod = 'entered' | 'guided' | 'slider';
export declare const COARSE_HZ: readonly [500, 1000, 2000, 3000, 4000, 6000, 8000, 10000, 12000];
export declare const FINE_STEPS_OCTAVES: readonly [number, number, number, number];
export declare const COARSE_PASSES = 2;
export type FindMyToneStep = 'level' | 'known' | 'enter' | 'soundType' | 'rate' | 'fine' | 'octave' | 'result';
export interface FindMyToneResult {
    frequencyHz: number;
    soundType: HearingSoundType;
    method: HearingMatchMethod;
    confidence: HearingMatchConfidence | null;
    /** The octave check moved the pitch: worth telling the person, since it is the commonest self-matching error. */
    octaveCorrected: boolean;
    /** No coarse sound was rated above 0: the result is a weak guess and the UI says so. */
    noMatch: boolean;
    /** Coarse sounds the person could not hear in any pass, low to high. */
    notHeardHz: number[];
}
export interface FindMyToneState {
    step: FindMyToneStep;
    soundType: HearingSoundType;
    method: HearingMatchMethod;
    /** Per pass, the order the coarse frequencies are played in (indices into COARSE_HZ). */
    orders: number[][];
    /** Per pass, the rating for each COARSE_HZ index (null until rated). */
    ratings: (number | null)[][];
    /** Per pass, whether each COARSE_HZ index was answered "I can't hear it". */
    unheard: boolean[][];
    pass: number;
    item: number;
    centreHz: number | null;
    fineRound: number;
    octaveOptions: number[];
    confidence: HearingMatchConfidence | null;
    noMatch: boolean;
    octaveCorrected: boolean;
    result: FindMyToneResult | null;
}
export type FindMyToneAction = {
    type: 'levelSet';
} | {
    type: 'knowsFrequency';
    knows: boolean;
} | {
    type: 'enter';
    frequencyHz: number;
} | {
    type: 'chooseSound';
    soundType: HearingSoundType;
} | {
    type: 'rate';
    value: number;
} | {
    type: 'cantHear';
} | {
    type: 'fine';
    choice: 'lower' | 'same' | 'higher';
} | {
    type: 'octave';
    frequencyHz: number;
} | {
    type: 'restart';
};
export declare function initialFindMyTone(random?: () => number): FindMyToneState;
/** The frequency to play right now, for the steps that play one. */
export declare function currentProbeHz(state: FindMyToneState): number | null;
/** The three sounds of a fine round: lower, same, higher. */
export declare function fineOptions(state: FindMyToneState): {
    lower: number;
    same: number;
    higher: number;
} | null;
/** Best coarse frequency of one pass, and of both passes together (summed ratings). */
export declare function coarseBest(ratings: (number | null)[][]): {
    perPass: number[];
    combined: number;
    maxTotal: number;
};
/** Same best in both passes: high. Neighbouring grid points: medium. Further apart: low. */
export declare function confidenceFromPasses(perPass: number[]): HearingMatchConfidence;
/**
 * The width setup suggests, from how sure the match is. A sure match (both rounds agreed, or a number typed in from a
 * hearing test) gets ¾ octave, which still covers a small slip either side. Anything less sure gets the full octave
 * Okamoto et al. used, which covers more of a slightly-off match. The person then listens and may choose otherwise.
 */
export declare function suggestedWidthOctaves(result: Pick<FindMyToneResult, 'confidence' | 'method' | 'noMatch'>): 0.75 | 1;
/** Coarse sounds missed in every pass. */
export declare function notHeardHz(unheard: boolean[][]): number[];
export declare function findMyToneReducer(state: FindMyToneState, action: FindMyToneAction, random?: () => number): FindMyToneState;
