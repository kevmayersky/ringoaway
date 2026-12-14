/**
 * "Find my tone": the guided listening test that finds a person's tinnitus pitch. Pure state machine; the UI plays
 * the sounds and dispatches what the person chose.
 *
 * The steps follow what the matching literature found works when nobody is in the room to help:
 * - LIKENESS RATING for the coarse search (each sound rated 0–10 for how much it is like the tinnitus), in two
 *   shuffled passes: it repeats better a month later than forced choice (Hébert; Neff et al. 2019).
 * - BRACKETING for the fine search: lower / same / higher, halving the step each round (½ → ¼ → ⅛ → 1/12 octave).
 * - An OCTAVE CHECK at the end (half, same, double): a quarter of people matching on their own land an octave off
 *   and this step fixes most of them (Mahboubi et al. 2012).
 * CONFIDENCE comes from whether the two coarse passes agree. A typed-in pitch (from an audiologist) has none.
 *
 * "I can't hear it" is its own answer, not a 0: it counts as no likeness, and a sound missed in both passes is named on
 * the result. Tinnitus pitch usually sits in or at the edge of a hearing loss (Noreña et al. 2002; Schecklmann et al.
 * 2012), so a sound someone cannot hear is worth knowing, and an audiogram is the way to look closer.
 */
import { HEARING_NOTCH_MAX_HZ, HEARING_NOTCH_MIN_HZ } from './notch';

export type HearingSoundType = 'tone' | 'noise';
export type HearingMatchConfidence = 'high' | 'medium' | 'low';
export type HearingMatchMethod = 'entered' | 'guided' | 'slider';

export const COARSE_HZ = [500, 1000, 2000, 3000, 4000, 6000, 8000, 10000, 12000] as const;
export const FINE_STEPS_OCTAVES = [1 / 2, 1 / 4, 1 / 8, 1 / 12] as const;
export const COARSE_PASSES = 2;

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

export type FindMyToneAction =
  | { type: 'levelSet' }
  | { type: 'knowsFrequency'; knows: boolean }
  | { type: 'enter'; frequencyHz: number }
  | { type: 'chooseSound'; soundType: HearingSoundType }
  | { type: 'rate'; value: number }
  | { type: 'cantHear' }
  | { type: 'fine'; choice: 'lower' | 'same' | 'higher' }
  | { type: 'octave'; frequencyHz: number }
  | { type: 'restart' };

const clampHz = (hz: number) => Math.min(HEARING_NOTCH_MAX_HZ, Math.max(HEARING_NOTCH_MIN_HZ, hz));

function shuffled(count: number, random: () => number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function initialFindMyTone(random: () => number = Math.random): FindMyToneState {
  return {
    step: 'level',
    soundType: 'tone',
    method: 'guided',
    orders: Array.from({ length: COARSE_PASSES }, () => shuffled(COARSE_HZ.length, random)),
    ratings: Array.from({ length: COARSE_PASSES }, () => COARSE_HZ.map(() => null)),
    unheard: Array.from({ length: COARSE_PASSES }, () => COARSE_HZ.map(() => false)),
    pass: 0,
    item: 0,
    centreHz: null,
    fineRound: 0,
    octaveOptions: [],
    confidence: null,
    noMatch: false,
    octaveCorrected: false,
    result: null,
  };
}

/** The frequency to play right now, for the steps that play one. */
export function currentProbeHz(state: FindMyToneState): number | null {
  if (state.step === 'rate') return COARSE_HZ[state.orders[state.pass][state.item]];
  if (state.step === 'fine' || state.step === 'octave') return state.centreHz;
  return null;
}

/** The three sounds of a fine round: lower, same, higher. */
export function fineOptions(state: FindMyToneState): { lower: number; same: number; higher: number } | null {
  if (state.step !== 'fine' || state.centreHz === null) return null;
  const s = FINE_STEPS_OCTAVES[state.fineRound];
  return { lower: clampHz(state.centreHz * 2 ** -s), same: state.centreHz, higher: clampHz(state.centreHz * 2 ** s) };
}

/** Best coarse frequency of one pass, and of both passes together (summed ratings). */
export function coarseBest(ratings: (number | null)[][]): { perPass: number[]; combined: number; maxTotal: number } {
  const best = (scores: number[]) => scores.reduce((bi, v, i) => (v > scores[bi] ? i : bi), 0);
  const perPass = ratings.map((pass) => COARSE_HZ[best(pass.map((v) => v ?? 0))]);
  const totals = COARSE_HZ.map((_, i) => ratings.reduce((sum, pass) => sum + (pass[i] ?? 0), 0));
  return { perPass, combined: COARSE_HZ[best(totals)], maxTotal: Math.max(...totals) };
}

/** Same best in both passes: high. Neighbouring grid points: medium. Further apart: low. */
export function confidenceFromPasses(perPass: number[]): HearingMatchConfidence {
  const indices = perPass.map((hz) => COARSE_HZ.indexOf(hz as (typeof COARSE_HZ)[number]));
  const spread = Math.max(...indices) - Math.min(...indices);
  return spread === 0 ? 'high' : spread === 1 ? 'medium' : 'low';
}

/**
 * The width setup suggests, from how sure the match is. A sure match (both rounds agreed, or a number typed in from a
 * hearing test) gets ¾ octave, which still covers a small slip either side. Anything less sure gets the full octave
 * Okamoto et al. used, which covers more of a slightly-off match. The person then listens and may choose otherwise.
 */
export function suggestedWidthOctaves(result: Pick<FindMyToneResult, 'confidence' | 'method' | 'noMatch'>): 0.75 | 1 {
  if (result.noMatch) return 1;
  return result.confidence === 'high' || result.method === 'entered' ? 0.75 : 1;
}

/** Coarse sounds missed in every pass. */
export function notHeardHz(unheard: boolean[][]): number[] {
  return COARSE_HZ.filter((_, i) => unheard.length > 0 && unheard.every((pass) => pass[i]));
}

/** Records one coarse answer (a rating, or null for "I can't hear it") and moves to the next sound or the fine step. */
function answerCoarse(state: FindMyToneState, value: number | null): FindMyToneState {
  const index = state.orders[state.pass][state.item];
  const ratings = state.ratings.map((pass) => [...pass]);
  const unheard = state.unheard.map((pass) => [...pass]);
  ratings[state.pass][index] = value;
  unheard[state.pass][index] = value === null;
  const next = { ...state, ratings, unheard };
  if (state.item < COARSE_HZ.length - 1) return { ...next, item: state.item + 1 };
  if (state.pass < COARSE_PASSES - 1) return { ...next, pass: state.pass + 1, item: 0 };
  const { perPass, combined, maxTotal } = coarseBest(ratings);
  return {
    ...next,
    step: 'fine',
    centreHz: combined,
    fineRound: 0,
    noMatch: maxTotal === 0,
    confidence: maxTotal === 0 ? 'low' : confidenceFromPasses(perPass),
  };
}

function toOctaveCheck(state: FindMyToneState, centreHz: number, random: () => number): FindMyToneState {
  const options = [centreHz / 2, centreHz, centreHz * 2].filter((hz) => hz >= HEARING_NOTCH_MIN_HZ && hz <= HEARING_NOTCH_MAX_HZ);
  const order = shuffled(options.length, random).map((i) => options[i]);
  return { ...state, step: 'octave', centreHz, octaveOptions: order };
}

export function findMyToneReducer(state: FindMyToneState, action: FindMyToneAction, random: () => number = Math.random): FindMyToneState {
  switch (action.type) {
    case 'restart':
      return initialFindMyTone(random);
    case 'levelSet':
      return state.step === 'level' ? { ...state, step: 'known' } : state;
    case 'knowsFrequency':
      if (state.step !== 'known') return state;
      return action.knows ? { ...state, step: 'enter' } : { ...state, step: 'soundType' };
    case 'enter': {
      if (state.step !== 'enter') return state;
      const hz = action.frequencyHz;
      if (!Number.isFinite(hz) || hz < HEARING_NOTCH_MIN_HZ || hz > HEARING_NOTCH_MAX_HZ) return state; // refused, not clamped
      return toOctaveCheck({ ...state, method: 'entered', confidence: null }, Math.round(hz), random);
    }
    case 'chooseSound':
      return state.step === 'soundType' ? { ...state, soundType: action.soundType, step: 'rate' } : state;
    case 'rate':
      return state.step === 'rate' ? answerCoarse(state, Math.max(0, Math.min(10, Math.round(action.value)))) : state;
    case 'cantHear':
      return state.step === 'rate' ? answerCoarse(state, null) : state;
    case 'fine': {
      const options = fineOptions(state);
      if (!options) return state;
      const centreHz = options[action.choice === 'same' ? 'same' : action.choice];
      if (state.fineRound < FINE_STEPS_OCTAVES.length - 1) return { ...state, centreHz, fineRound: state.fineRound + 1 };
      return toOctaveCheck(state, centreHz, random);
    }
    case 'octave': {
      if (state.step !== 'octave' || state.centreHz === null || !state.octaveOptions.includes(action.frequencyHz)) return state;
      const frequencyHz = Math.round(action.frequencyHz);
      const octaveCorrected = action.frequencyHz !== state.centreHz;
      return {
        ...state,
        step: 'result',
        octaveCorrected,
        result: {
          frequencyHz,
          soundType: state.soundType,
          method: state.method,
          confidence: state.confidence,
          octaveCorrected,
          noMatch: state.noMatch,
          notHeardHz: notHeardHz(state.unheard),
        },
      };
    }
    default:
      return state;
  }
}
