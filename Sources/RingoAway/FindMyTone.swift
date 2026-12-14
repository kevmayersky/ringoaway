//
//  FindMyTone.swift
//  hearing-notch-core (Swift)
//
//  The guided listening test that finds a person's tinnitus pitch. A port of the web's
//  components/tinnitus-treatment/wizard/findMyTone.ts: same steps, same frequencies, same confidence rule.
//

import Foundation

/// - LIKENESS RATING (0–10) of nine sounds, in two shuffled rounds: it repeats better than forced choice.
/// - BRACKETING: lower / same / higher, halving the step each round (½ → ¼ → ⅛ → 1/12 octave).
/// - OCTAVE CHECK (half, same, double, unlabelled): about a quarter of people matching alone land an octave off.
/// - CONFIDENCE from whether the two rounds agree. A typed-in tone has none.
/// - "I CAN'T HEAR IT" is its own answer: no likeness, and a sound missed in both rounds is named on the result
///   (tinnitus pitch usually sits in or at the edge of a hearing loss).
public struct FindMyTone {
    public enum Step: Equatable { case level, known, enter, soundType, rate, fine, octave, result }
    public enum FineChoice { case lower, same, higher }

    public struct Result: Equatable {
        public let frequencyHz: Double
        public let soundType: String
        public let method: String
        public let confidence: String?
        public let octaveCorrected: Bool
        public let noMatch: Bool
        public var notHeardHz: [Double] = []
    }

    public static let coarseHz: [Double] = [500, 1000, 2000, 3000, 4000, 6000, 8000, 10000, 12000]
    public static let fineStepsOctaves: [Double] = [1.0 / 2, 1.0 / 4, 1.0 / 8, 1.0 / 12]
    public static let passes = 2

    public private(set) var step: Step = .level
    public private(set) var soundType = "tone"
    public private(set) var method = "guided"
    public private(set) var orders: [[Int]]
    public private(set) var ratings: [[Int?]]
    public private(set) var unheard: [[Bool]]
    public private(set) var pass = 0
    public private(set) var item = 0
    public private(set) var centreHz: Double?
    public private(set) var fineRound = 0
    public private(set) var octaveOptions: [Double] = []
    public private(set) var confidence: String?
    public private(set) var noMatch = false
    public private(set) var result: Result?

    public init<G: RandomNumberGenerator>(using generator: inout G) {
        orders = (0..<Self.passes).map { _ in Array(Self.coarseHz.indices).shuffled(using: &generator) }
        ratings = Array(repeating: Array(repeating: nil, count: Self.coarseHz.count), count: Self.passes)
        unheard = Array(repeating: Array(repeating: false, count: Self.coarseHz.count), count: Self.passes)
    }

    public init() {
        var generator = SystemRandomNumberGenerator()
        self.init(using: &generator)
    }

    private static func clamp(_ hz: Double) -> Double { min(HearingNotchDesign.maxHz, max(HearingNotchDesign.minHz, hz)) }

    /// The sound to play now, for the steps that play one.
    public var currentProbeHz: Double? {
        switch step {
        case .rate: return Self.coarseHz[orders[pass][item]]
        case .fine, .octave: return centreHz
        default: return nil
        }
    }

    public var fineOptions: (lower: Double, same: Double, higher: Double)? {
        guard step == .fine, let centreHz else { return nil }
        let s = Self.fineStepsOctaves[fineRound]
        return (Self.clamp(centreHz * pow(2, -s)), centreHz, Self.clamp(centreHz * pow(2, s)))
    }

    public mutating func levelSet() { if step == .level { step = .known } }

    public mutating func knowsFrequency(_ knows: Bool) {
        guard step == .known else { return }
        step = knows ? .enter : .soundType
    }

    /// Refused (nothing changes) outside 250 Hz–13 kHz: never clamped to a tone the person did not give.
    public mutating func enter<G: RandomNumberGenerator>(_ hz: Double, using generator: inout G) {
        guard step == .enter, HearingNotchDesign.isValidFrequency(hz) else { return }
        method = "entered"
        confidence = nil
        toOctaveCheck(hz.rounded(), using: &generator)
    }

    public mutating func chooseSound(_ type: String) {
        guard step == .soundType, ["tone", "noise"].contains(type) else { return }
        soundType = type
        step = .rate
    }

    public mutating func rate(_ value: Int) {
        guard step == .rate else { return }
        answerCoarse(max(0, min(10, value)))
    }

    public mutating func cantHear() {
        guard step == .rate else { return }
        answerCoarse(nil)
    }

    private mutating func answerCoarse(_ value: Int?) {
        let index = orders[pass][item]
        ratings[pass][index] = value
        unheard[pass][index] = value == nil
        if item < Self.coarseHz.count - 1 { item += 1; return }
        if pass < Self.passes - 1 { pass += 1; item = 0; return }
        let best = Self.coarseBest(ratings)
        centreHz = best.combined
        fineRound = 0
        noMatch = best.maxTotal == 0
        confidence = noMatch ? "low" : Self.confidence(perPass: best.perPass)
        step = .fine
    }

    /// The width setup suggests (same rule as the web): a sure match (both rounds agreed, or a typed-in number) gets
    /// ¾ octave; anything less sure gets the full octave, which covers more of a slightly-off match.
    public static func suggestedWidth(confidence: String?, method: String, noMatch: Bool) -> Double {
        if noMatch { return 1 }
        return confidence == "high" || method == "entered" ? 0.75 : 1
    }

    /// Coarse sounds missed in every round, low to high.
    public static func notHeardHz(_ unheard: [[Bool]]) -> [Double] {
        coarseHz.indices.filter { i in !unheard.isEmpty && unheard.allSatisfy { $0[i] } }.map { coarseHz[$0] }
    }

    public mutating func fine<G: RandomNumberGenerator>(_ choice: FineChoice, using generator: inout G) {
        guard let options = fineOptions else { return }
        let next: Double
        switch choice {
        case .lower: next = options.lower
        case .same: next = options.same
        case .higher: next = options.higher
        }
        if fineRound < Self.fineStepsOctaves.count - 1 { centreHz = next; fineRound += 1; return }
        toOctaveCheck(next, using: &generator)
    }

    public mutating func octave(_ hz: Double) {
        guard step == .octave, let centreHz, octaveOptions.contains(hz) else { return }
        let corrected = hz != centreHz
        result = Result(frequencyHz: hz.rounded(), soundType: soundType, method: method, confidence: confidence,
                        octaveCorrected: corrected, noMatch: noMatch, notHeardHz: Self.notHeardHz(unheard))
        step = .result
    }

    private mutating func toOctaveCheck<G: RandomNumberGenerator>(_ hz: Double, using generator: inout G) {
        centreHz = hz
        octaveOptions = [hz / 2, hz, hz * 2].filter { HearingNotchDesign.isValidFrequency($0) }.shuffled(using: &generator)
        step = .octave
    }

    public static func coarseBest(_ ratings: [[Int?]]) -> (perPass: [Double], combined: Double, maxTotal: Int) {
        func best(_ scores: [Int]) -> Int { scores.indices.reduce(0) { scores[$1] > scores[$0] ? $1 : $0 } }
        let perPass = ratings.map { coarseHz[best($0.map { $0 ?? 0 })] }
        let totals = coarseHz.indices.map { i in ratings.reduce(0) { $0 + ($1[i] ?? 0) } }
        return (perPass, coarseHz[best(totals)], totals.max() ?? 0)
    }

    /// Same best in both rounds: high. Neighbouring sounds: medium. Further apart: low.
    public static func confidence(perPass: [Double]) -> String {
        let indices = perPass.compactMap { coarseHz.firstIndex(of: $0) }
        let spread = (indices.max() ?? 0) - (indices.min() ?? 0)
        return spread == 0 ? "high" : spread == 1 ? "medium" : "low"
    }
}

extension FindMyTone {
    public mutating func enter(_ hz: Double) { var g = SystemRandomNumberGenerator(); enter(hz, using: &g) }
    public mutating func fine(_ choice: FineChoice) { var g = SystemRandomNumberGenerator(); fine(choice, using: &g) }
}
