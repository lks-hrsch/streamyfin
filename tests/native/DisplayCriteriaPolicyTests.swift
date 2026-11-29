import Foundation

@main
enum DisplayCriteriaPolicyTests {
    typealias Policy = DisplayCriteriaPolicy
    typealias Detection = DisplayCriteriaPolicy.Detection

    static func range(_ primaries: String?, _ gamma: String?, matrix: String? = nil) -> HDRMode? {
        Policy.dynamicRange(primaries: primaries, gamma: gamma, colorMatrix: matrix)
    }

    static func expect<T: Equatable>(_ actual: T, _ expected: T, _ label: String) {
        precondition(actual == expected, "\(label): got \(String(describing: actual)), expected \(String(describing: expected))")
    }

    static func main() {
        // The first positive finite rate wins, so a zero or a bad value from mpv falls through.
        expect(Policy.rate(nil, 0, -1, .nan, .infinity, 25, 24), 25, "skips unusable rates")
        expect(Policy.rate(0, 23.976), 23.976, "zero falls through")
        expect(Policy.rate(nil, nil), nil, "nothing known")
        // A timebase or a field rate is not a frame rate to switch the display to.
        expect(Policy.rate(1000, 25), 25, "implausibly high falls through")
        expect(Policy.rate(240), 240, "the highest taken")
        expect(Policy.rate(240.5), nil, "just above the highest")

        // At FILE_LOADED mpv has the gamma but not the primaries yet (an HDR10 MKV): not known, and
        // above all not SDR, or the display would be told to leave HDR.
        expect(range(nil, "pq"), nil, "primaries not yet known")
        // The reconfig at the end of the file carries no params at all.
        expect(range(nil, nil), nil, "end of file reconfig")
        expect(range("", "pq"), nil, "empty primaries")

        expect(range("bt.709", "bt.1886"), .sdr, "SDR")
        // The gamma arrives with the primaries or not at all yet: not SDR, not known.
        expect(range("bt.709", nil), nil, "gamma not yet known")
        expect(range("bt.2020", nil), nil, "gamma not yet known on wide colour")
        expect(range("bt.709", ""), nil, "empty gamma")
        expect(range("bt.2020", "pq"), .hdr10, "HDR10")
        expect(range("bt.2020-ncl", "pq"), .hdr10, "HDR10, constant luminance off")
        expect(range("bt.2020", "hlg"), .hlg, "HLG")
        // Wide colour without an HDR transfer still asks for HDR, as the renderer always did.
        expect(range("bt.2020", "bt.1886"), .hdr10, "wide colour")
        // The transfer function decides, not the primaries: they can be unsignalled and guessed, and
        // PQ on P3 primaries is HDR too (a Dolby Vision profile 5 file may well report that; not
        // checked on one). Answering SDR would pull the display out of HDR.
        expect(range("bt.709", "pq"), .hdr10, "PQ on guessed primaries")
        expect(range("display-p3", "pq"), .hdr10, "PQ on P3")
        expect(range("bt.709", "hlg"), .hlg, "HLG on guessed primaries")
        // mpv names Dolby Vision's own matrix, and it wins over what the rest says.
        expect(range("bt.2020", "pq", matrix: "dolbyvision"), .dolbyVision, "Dolby Vision")
        expect(range("display-p3", "pq", matrix: "dolbyvision"), .dolbyVision, "Dolby Vision on P3")
        expect(range("bt.2020", "pq", matrix: "bt.2020-ncl"), .hdr10, "HDR10 matrix")
        expect(range(nil, "pq", matrix: "dolbyvision"), nil, "Dolby Vision before the primaries")

        // What the renderer reports for a file: each report can switch the display, so a repeat is
        // not one.
        let hdr = Detection(mode: .hdr10, fps: 23.976)
        expect(Policy.report(hdr, after: nil), hdr, "first report of a file")
        expect(Policy.report(hdr, after: hdr), nil, "the second reconfig at the start")
        // Once the file has a rate it keeps it: estimated-vf-fps wobbles, and a later reconfig may
        // have no rate at all.
        expect(Policy.report(Detection(mode: .hdr10, fps: 24.1), after: hdr), nil, "wobbling rate")
        expect(Policy.report(Detection(mode: .hdr10, fps: 0), after: hdr), nil, "rate gone")
        expect(Policy.report(Detection(mode: .sdr, fps: 0), after: hdr), Detection(mode: .sdr, fps: 23.976), "mode change keeps the rate")
        // A rate that only shows up later is worth a report, since SDR without one asked for nothing.
        let sdrNoRate = Detection(mode: .sdr, fps: 0)
        expect(Policy.report(Detection(mode: .sdr, fps: 25), after: sdrNoRate), Detection(mode: .sdr, fps: 25), "rate arrives")
        expect(Policy.report(sdrNoRate, after: sdrNoRate), nil, "still no rate")

        print("DisplayCriteriaPolicyTests passed")
    }
}
