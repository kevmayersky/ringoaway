"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COARSE_PASSES = exports.FINE_STEPS_OCTAVES = exports.COARSE_HZ = void 0;
exports.initialFindMyTone = initialFindMyTone;
exports.currentProbeHz = currentProbeHz;
exports.fineOptions = fineOptions;
exports.coarseBest = coarseBest;
exports.confidenceFromPasses = confidenceFromPasses;
exports.suggestedWidthOctaves = suggestedWidthOctaves;
exports.notHeardHz = notHeardHz;
exports.findMyToneReducer = findMyToneReducer;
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
const notch_1 = require("./notch");
exports.COARSE_HZ = [500, 1000, 2000, 3000, 4000, 6000, 8000, 10000, 12000];
exports.FINE_STEPS_OCTAVES = [1 / 2, 1 / 4, 1 / 8, 1 / 12];
exports.COARSE_PASSES = 2;
const clampHz = (hz) => Math.min(notch_1.HEARING_NOTCH_MAX_HZ, Math.max(notch_1.HEARING_NOTCH_MIN_HZ, hz));
function shuffled(count, random) {
    const order = Array.from({ length: count }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
}
function initialFindMyTone(random = Math.random) {
    return {
        step: 'level',
        soundType: 'tone',
        method: 'guided',
        orders: Array.from({ length: exports.COARSE_PASSES }, () => shuffled(exports.COARSE_HZ.length, random)),
        ratings: Array.from({ length: exports.COARSE_PASSES }, () => exports.COARSE_HZ.map(() => null)),
        unheard: Array.from({ length: exports.COARSE_PASSES }, () => exports.COARSE_HZ.map(() => false)),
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
function currentProbeHz(state) {
    if (state.step === 'rate')
        return exports.COARSE_HZ[state.orders[state.pass][state.item]];
    if (state.step === 'fine' || state.step === 'octave')
        return state.centreHz;
    return null;
}
/** The three sounds of a fine round: lower, same, higher. */
function fineOptions(state) {
    if (state.step !== 'fine' || state.centreHz === null)
        return null;
    const s = exports.FINE_STEPS_OCTAVES[state.fineRound];
    return { lower: clampHz(state.centreHz * 2 ** -s), same: state.centreHz, higher: clampHz(state.centreHz * 2 ** s) };
}
/** Best coarse frequency of one pass, and of both passes together (summed ratings). */
function coarseBest(ratings) {
    const best = (scores) => scores.reduce((bi, v, i) => (v > scores[bi] ? i : bi), 0);
    const perPass = ratings.map((pass) => exports.COARSE_HZ[best(pass.map((v) => v ?? 0))]);
    const totals = exports.COARSE_HZ.map((_, i) => ratings.reduce((sum, pass) => sum + (pass[i] ?? 0), 0));
    return { perPass, combined: exports.COARSE_HZ[best(totals)], maxTotal: Math.max(...totals) };
}
/** Same best in both passes: high. Neighbouring grid points: medium. Further apart: low. */
function confidenceFromPasses(perPass) {
    const indices = perPass.map((hz) => exports.COARSE_HZ.indexOf(hz));
    const spread = Math.max(...indices) - Math.min(...indices);
    return spread === 0 ? 'high' : spread === 1 ? 'medium' : 'low';
}
/**
 * The width setup suggests, from how sure the match is. A sure match (both rounds agreed, or a number typed in from a
 * hearing test) gets ¾ octave, which still covers a small slip either side. Anything less sure gets the full octave
 * Okamoto et al. used, which covers more of a slightly-off match. The person then listens and may choose otherwise.
 */
function suggestedWidthOctaves(result) {
    if (result.noMatch)
        return 1;
    return result.confidence === 'high' || result.method === 'entered' ? 0.75 : 1;
}
/** Coarse sounds missed in every pass. */
function notHeardHz(unheard) {
    return exports.COARSE_HZ.filter((_, i) => unheard.length > 0 && unheard.every((pass) => pass[i]));
}
/** Records one coarse answer (a rating, or null for "I can't hear it") and moves to the next sound or the fine step. */
function answerCoarse(state, value) {
    const index = state.orders[state.pass][state.item];
    const ratings = state.ratings.map((pass) => [...pass]);
    const unheard = state.unheard.map((pass) => [...pass]);
    ratings[state.pass][index] = value;
    unheard[state.pass][index] = value === null;
    const next = { ...state, ratings, unheard };
    if (state.item < exports.COARSE_HZ.length - 1)
        return { ...next, item: state.item + 1 };
    if (state.pass < exports.COARSE_PASSES - 1)
        return { ...next, pass: state.pass + 1, item: 0 };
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
function toOctaveCheck(state, centreHz, random) {
    const options = [centreHz / 2, centreHz, centreHz * 2].filter((hz) => hz >= notch_1.HEARING_NOTCH_MIN_HZ && hz <= notch_1.HEARING_NOTCH_MAX_HZ);
    const order = shuffled(options.length, random).map((i) => options[i]);
    return { ...state, step: 'octave', centreHz, octaveOptions: order };
}
function findMyToneReducer(state, action, random = Math.random) {
    switch (action.type) {
        case 'restart':
            return initialFindMyTone(random);
        case 'levelSet':
            return state.step === 'level' ? { ...state, step: 'known' } : state;
        case 'knowsFrequency':
            if (state.step !== 'known')
                return state;
            return action.knows ? { ...state, step: 'enter' } : { ...state, step: 'soundType' };
        case 'enter': {
            if (state.step !== 'enter')
                return state;
            const hz = action.frequencyHz;
            if (!Number.isFinite(hz) || hz < notch_1.HEARING_NOTCH_MIN_HZ || hz > notch_1.HEARING_NOTCH_MAX_HZ)
                return state; // refused, not clamped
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
            if (!options)
                return state;
            const centreHz = options[action.choice === 'same' ? 'same' : action.choice];
            if (state.fineRound < exports.FINE_STEPS_OCTAVES.length - 1)
                return { ...state, centreHz, fineRound: state.fineRound + 1 };
            return toOctaveCheck(state, centreHz, random);
        }
        case 'octave': {
            if (state.step !== 'octave' || state.centreHz === null || !state.octaveOptions.includes(action.frequencyHz))
                return state;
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
