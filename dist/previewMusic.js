"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PREVIEW_MUSIC_SECONDS = void 0;
exports.renderPreviewMusic = renderPreviewMusic;
/**
 * The built-in clip for comparing notch widths: eight seconds of chords, bass and soft hi-hats, made in code (no audio
 * file, nothing licensed). Sawtooth chords carry harmonics up through the treble, so removing ½, ¾ or 1 octave
 * anywhere from 250 Hz to 13 kHz changes what is heard. The iOS app makes the same clip (HearingPreviewMusic.swift).
 *
 * Deterministic: the same sample rate gives the same samples, so tests can measure it.
 */
const CHORDS = [
    [261.63, 329.63, 392.0, 523.25], // C
    [196.0, 246.94, 293.66, 392.0], // G
    [220.0, 261.63, 329.63, 440.0], // Am
    [174.61, 220.0, 261.63, 349.23], // F
];
const CHORD_SECONDS = 2;
exports.PREVIEW_MUSIC_SECONDS = CHORDS.length * CHORD_SECONDS;
const PEAK = 0.5;
/** Band-limited sawtooth step (PolyBLEP), so the clip has no aliasing whistle of its own. */
function polyBlep(t, dt) {
    if (t < dt) {
        const x = t / dt;
        return x + x - x * x - 1;
    }
    if (t > 1 - dt) {
        const x = (t - 1) / dt;
        return x * x + x + x + 1;
    }
    return 0;
}
function renderPreviewMusic(sampleRate) {
    const total = Math.round(exports.PREVIEW_MUSIC_SECONDS * sampleRate);
    const left = new Float32Array(total);
    const right = new Float32Array(total);
    const perChord = Math.round(CHORD_SECONDS * sampleRate);
    let seed = 22222;
    let hpState = 0;
    let hpPrev = 0;
    const hatEvery = Math.round(sampleRate / 4); // eighth notes at 120 bpm
    for (let c = 0; c < CHORDS.length; c++) {
        const notes = CHORDS[c];
        const bass = notes[0] / 2;
        const phases = notes.map(() => 0);
        let bassPhase = 0;
        let leadPhase = 0;
        for (let i = 0; i < perChord; i++) {
            const n = c * perChord + i;
            const t = i / sampleRate;
            const env = Math.min(1, t / 0.02) * (0.55 + 0.45 * Math.exp(-t * 2)) * Math.min(1, (CHORD_SECONDS - t) / 0.05);
            let chord = 0;
            for (let k = 0; k < notes.length; k++) {
                const dt = notes[k] / sampleRate;
                phases[k] += dt;
                if (phases[k] >= 1)
                    phases[k] -= 1;
                chord += (2 * phases[k] - 1) - polyBlep(phases[k], dt);
            }
            // Arpeggio two octaves up (≈0.7–2 kHz fundamentals), eighth notes: its harmonics fill 2–10 kHz, where most
            // tinnitus sits, so the notch is audible on the clip. Most music is darker than this; "Try my own music" is the
            // real test of how a width sounds.
            const step = Math.floor(i / hatEvery);
            const leadHz = notes[step % notes.length] * 4;
            const sinceStep = i % hatEvery;
            const leadDt = leadHz / sampleRate;
            leadPhase += leadDt;
            if (leadPhase >= 1)
                leadPhase -= 1;
            const lead = ((2 * leadPhase - 1) - polyBlep(leadPhase, leadDt)) * Math.exp(-sinceStep / (0.18 * sampleRate)) * Math.min(1, sinceStep / (0.004 * sampleRate));
            bassPhase += bass / sampleRate;
            if (bassPhase >= 1)
                bassPhase -= 1;
            const bassSample = Math.sin(2 * Math.PI * bassPhase) * env;
            // Soft hi-hat: high-passed noise with a 40 ms decay, alternating slightly left and right.
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const white = seed / 4294967295 * 2 - 1;
            hpState = 0.6 * (hpState + white - hpPrev);
            hpPrev = white;
            const sinceHat = n % hatEvery;
            const hat = hpState * Math.exp(-sinceHat / (0.04 * sampleRate)) * 0.25;
            const hatLeft = Math.floor(n / hatEvery) % 2 === 0 ? 1 : 0.6;
            const mid = chord * 0.18 * env + bassSample * 0.25 + lead * 0.22;
            left[n] = mid + hat * hatLeft;
            right[n] = mid + hat * (1.6 - hatLeft);
        }
    }
    let peak = 0;
    for (let n = 0; n < total; n++)
        peak = Math.max(peak, Math.abs(left[n]), Math.abs(right[n]));
    const scale = peak > 0 ? PEAK / peak : 1;
    for (let n = 0; n < total; n++) {
        left[n] *= scale;
        right[n] *= scale;
    }
    return { left, right };
}
