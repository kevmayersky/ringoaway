//
//  HearingPreviewMusic.swift
//  hearing-notch-core (Swift)
//
//  The built-in clip for comparing notch widths: eight seconds of chords, an arpeggio, bass and soft hi-hats, made in
//  code (no audio file, nothing licensed). A port of the web's src/previewMusic.ts, so both play the same sound.
//

import Foundation

public enum HearingPreviewMusic {
    public static let chords: [[Double]] = [
        [261.63, 329.63, 392.0, 523.25], // C
        [196.0, 246.94, 293.66, 392.0], // G
        [220.0, 261.63, 329.63, 440.0], // Am
        [174.61, 220.0, 261.63, 349.23], // F
    ]
    public static let chordSeconds = 2.0
    public static var seconds: Double { Double(chords.count) * chordSeconds }
    public static let peak: Float = 0.5

    /// Band-limited sawtooth step (PolyBLEP), so the clip has no aliasing whistle of its own.
    private static func polyBlep(_ t: Double, _ dt: Double) -> Double {
        if t < dt { let x = t / dt; return x + x - x * x - 1 }
        if t > 1 - dt { let x = (t - 1) / dt; return x * x + x + x + 1 }
        return 0
    }

    public static func render(sampleRate: Double) -> (left: [Float], right: [Float]) {
        let total = Int((seconds * sampleRate).rounded())
        var left = [Float](repeating: 0, count: total)
        var right = [Float](repeating: 0, count: total)
        let perChord = Int((chordSeconds * sampleRate).rounded())
        var seed: UInt32 = 22222
        var hpState = 0.0, hpPrev = 0.0
        let hatEvery = Int((sampleRate / 4).rounded()) // eighth notes at 120 bpm
        for (c, notes) in chords.enumerated() {
            let bass = notes[0] / 2
            var phases = [Double](repeating: 0, count: notes.count)
            var bassPhase = 0.0, leadPhase = 0.0
            for i in 0..<perChord {
                let n = c * perChord + i
                guard n < total else { break }
                let t = Double(i) / sampleRate
                let env = min(1, t / 0.02) * (0.55 + 0.45 * exp(-t * 2)) * min(1, (chordSeconds - t) / 0.05)
                var chord = 0.0
                for k in notes.indices {
                    let dt = notes[k] / sampleRate
                    phases[k] += dt
                    if phases[k] >= 1 { phases[k] -= 1 }
                    chord += (2 * phases[k] - 1) - polyBlep(phases[k], dt)
                }
                let step = i / hatEvery
                let leadHz = notes[step % notes.count] * 4
                let sinceStep = Double(i % hatEvery)
                let leadDt = leadHz / sampleRate
                leadPhase += leadDt
                if leadPhase >= 1 { leadPhase -= 1 }
                let lead = ((2 * leadPhase - 1) - polyBlep(leadPhase, leadDt)) * exp(-sinceStep / (0.18 * sampleRate)) * min(1, sinceStep / (0.004 * sampleRate))
                bassPhase += bass / sampleRate
                if bassPhase >= 1 { bassPhase -= 1 }
                let bassSample = sin(2 * Double.pi * bassPhase) * env
                seed = seed &* 1664525 &+ 1013904223
                let white = Double(seed) / 4294967295 * 2 - 1
                hpState = 0.6 * (hpState + white - hpPrev)
                hpPrev = white
                let sinceHat = Double(n % hatEvery)
                let hat = hpState * exp(-sinceHat / (0.04 * sampleRate)) * 0.25
                let hatLeft = (n / hatEvery) % 2 == 0 ? 1.0 : 0.6
                let mid = chord * 0.18 * env + bassSample * 0.25 + lead * 0.22
                left[n] = Float(mid + hat * hatLeft)
                right[n] = Float(mid + hat * (1.6 - hatLeft))
            }
        }
        var top: Float = 0
        for n in 0..<total { top = max(top, abs(left[n]), abs(right[n])) }
        let scale = top > 0 ? peak / top : 1
        for n in 0..<total { left[n] *= scale; right[n] *= scale }
        return (left, right)
    }
}
