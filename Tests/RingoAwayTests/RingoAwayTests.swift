import XCTest
@testable import RingoAway

final class GoldenVectorTests: XCTestCase {
    private struct Golden: Decodable {
        struct Case: Decodable {
            let sampleRate: Double; let frequencyHz: Double; let widthOctaves: Double
            let edgeLift: Bool?; let rebalance: Bool?; let points: [[Double]]
        }
        let floorDb: Double; let toleranceDb: Double; let cases: [Case]
    }

    func testMatchesEveryGoldenVector() throws {
        let url = try XCTUnwrap(RingoAwayResources.goldenVectorsURL)
        let golden = try JSONDecoder().decode(Golden.self, from: Data(contentsOf: url))
        XCTAssertEqual(golden.cases.count, 120)
        for c in golden.cases {
            let sections = try XCTUnwrap(HearingNotchDesign.filter(sampleRate: c.sampleRate, frequencyHz: c.frequencyHz, widthOctaves: c.widthOctaves,
                                                                   edgeLift: c.edgeLift ?? false, rebalance: c.rebalance ?? false))
            for p in c.points {
                let actual = max(HearingNotchDesign.responseDb(sections, sampleRate: c.sampleRate, frequencyHz: p[0]), golden.floorDb)
                XCTAssertEqual(actual, p[1], accuracy: golden.toleranceDb)
            }
        }
    }

    func testAMissingToneDesignsNothing() {
        XCTAssertNil(HearingNotchDesign.design(sampleRate: 48000, frequencyHz: nil, widthOctaves: 1))
        XCTAssertNil(HearingNotchDesign.design(sampleRate: 48000, frequencyHz: 20000, widthOctaves: 1))
    }
}

final class FindMyToneTests: XCTestCase {
    private struct Fixed: RandomNumberGenerator { var state: UInt64 = 42; mutating func next() -> UInt64 { state &+= 0x9E3779B97F4A7C15; return state } }

    func testTheOctaveCheckCatchesAnOctaveError() {
        var g = Fixed()
        var t = FindMyTone(using: &g)
        t.levelSet(); t.knowsFrequency(false); t.chooseSound("tone")
        while t.step == .rate { t.rate(t.currentProbeHz == 3000 ? 8 : 0) }
        for _ in FindMyTone.fineStepsOctaves { t.fine(.same, using: &g) }
        XCTAssertEqual(t.octaveOptions.sorted(), [1500, 3000, 6000])
        t.octave(6000)
        XCTAssertEqual(t.result?.frequencyHz, 6000)
        XCTAssertEqual(t.result?.octaveCorrected, true)
    }

    func testThePreviewClipIsEightSecondsAtHalfScale() {
        let clip = HearingPreviewMusic.render(sampleRate: 48000)
        XCTAssertEqual(clip.left.count, 384000)
        XCTAssertEqual(clip.left.map(abs).max() ?? 0, 0.5, accuracy: 1e-4)
    }
}
