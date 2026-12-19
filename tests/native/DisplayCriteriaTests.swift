import CoreMedia
import Foundation

@main
enum DisplayCriteriaTests {
    static func main() {
        testHDRClassification()
        testDetectorLifecycle()
        testFrameRates()
        testFormatDescriptions()
        print("DisplayCriteria tests passed")
    }

    private static func testHDRClassification() {
        let cases: [(primaries: String?, gamma: String?, mode: HDRMode?)] = [
            (nil, nil, nil),
            (nil, "pq", nil),
            ("", "pq", nil),
            ("bt.709", nil, nil),
            ("bt.709", "", nil),
            ("bt.2020", nil, nil),
            ("bt.709", "bt.1886", .sdr),
            ("bt.2020", "bt.1886", .sdr),
            ("bt.2020", "pq", .hdr10),
            ("bt.2020-ncl", "hlg", .hlg),
            ("display-p3", "pq", .hdr10),
            ("bt.709", "hlg", .hlg),
        ]
        for (primaries, gamma, mode) in cases {
            precondition(
                DisplayCriteriaDetector.classifyHDRMode(primaries: primaries, gamma: gamma) == mode,
                "Unexpected classification for \(primaries ?? "nil") / \(gamma ?? "nil")"
            )
        }
    }

    private static func testDetectorLifecycle() {
        var detector = DisplayCriteriaDetector()
        precondition(
            detector.update(primaries: nil, gamma: "pq", fps: 23.976) == nil,
            "Partial params as at FILE_LOADED report nothing"
        )

        // tvOS can first expose HDR metadata at VIDEO_RECONFIG. See https://github.com/streamyfin/streamyfin/issues/1902
        let reconfigured = detector.update(primaries: "bt.2020", gamma: "pq", fps: 23.976)
        precondition(reconfigured?.mode == .hdr10 && reconfigured?.fps == 23.976, "VIDEO_RECONFIG emits the resolved HDR mode")
        precondition(
            detector.update(primaries: "bt.2020", gamma: "pq", fps: 23.976) == nil,
            "Duplicate VIDEO_RECONFIG does not emit"
        )
        precondition(
            detector.update(primaries: "bt.2020", gamma: "pq", fps: 24.1) == nil,
            "A wobbling frame rate does not emit"
        )
        precondition(
            detector.update(primaries: "bt.2020", gamma: "pq", fps: nil) == nil,
            "A reconfig with no rate does not emit"
        )
        precondition(
            detector.update(primaries: nil, gamma: nil, fps: nil) == nil,
            "The all-nil final reconfig reports nothing"
        )
        let modeChanged = detector.update(primaries: "bt.709", gamma: "bt.1886", fps: nil)
        precondition(modeChanged?.mode == .sdr && modeChanged?.fps == 23.976, "A mode change to SDR keeps the file's rate")

        detector.reset()
        let nextFile = detector.update(primaries: "bt.709", gamma: "bt.1886", fps: 25)
        precondition(nextFile?.mode == .sdr && nextFile?.fps == 25, "The next file emits after reset")

        detector.reset()
        let sameCriteria = detector.update(primaries: "bt.709", gamma: "bt.1886", fps: 25)
        precondition(sameCriteria?.mode == .sdr && sameCriteria?.fps == 25, "A new file emits even when its criteria match")
    }

    private static func testFrameRates() {
        var detector = DisplayCriteriaDetector()
        precondition(
            detector.update(primaries: "bt.709", gamma: "bt.1886", fps: nil) == nil,
            "SDR without a rate leaves the display as it is"
        )
        precondition(!detector.hasFrameRate, "SDR without a rate keeps hasFrameRate false")
        let sdrResolved = detector.update(primaries: "bt.709", gamma: "bt.1886", fps: 25)
        precondition(sdrResolved?.mode == .sdr && sdrResolved?.fps == 25, "SDR emits once a usable rate arrives")
        precondition(detector.hasFrameRate, "A usable rate sets hasFrameRate")

        detector.reset()
        let filtered = detector.update(
            primaries: "bt.709",
            gamma: "bt.1886",
            fps: 0, -1, Double.nan, Double.infinity, 1000, 240.5, 25
        )
        precondition(filtered?.mode == .sdr && filtered?.fps == 25, "Invalid rate candidates are skipped for a later usable one")

        detector.reset()
        let maxRate = detector.update(primaries: "bt.709", gamma: "bt.1886", fps: 240)
        precondition(maxRate?.mode == .sdr && maxRate?.fps == 240, "240 Hz is accepted")

        detector.reset()
        let hdrFallback = detector.update(primaries: "bt.2020", gamma: "pq", fps: nil)
        precondition(hdrFallback?.mode == .hdr10 && hdrFallback?.fps == 24, "HDR without a rate asks for 24 Hz")
        precondition(!detector.hasFrameRate, "HDR fallback keeps hasFrameRate false")
        let hdrResolved = detector.update(primaries: "bt.2020", gamma: "pq", fps: 23.976)
        precondition(hdrResolved?.mode == .hdr10 && hdrResolved?.fps == 23.976, "HDR emits again when a real rate arrives")
        precondition(detector.hasFrameRate, "Real rate sets hasFrameRate")

        detector.reset()
        let hdrFallback24 = detector.update(primaries: "bt.2020", gamma: "pq", fps: nil)
        precondition(hdrFallback24?.mode == .hdr10 && hdrFallback24?.fps == 24, "HDR without a rate asks for 24 Hz")
        precondition(
            detector.update(primaries: "bt.2020", gamma: "pq", fps: 24) == nil,
            "Real 24 Hz after HDR fallback matches last criteria and reports nothing"
        )
        precondition(detector.hasFrameRate, "Real 24 Hz after HDR fallback sets hasFrameRate")
    }

    private static func testFormatDescriptions() {
        let cases: [(HDRMode, CFString, CFString, CFString)] = [
            (.sdr, kCMFormatDescriptionColorPrimaries_ITU_R_709_2, kCMFormatDescriptionTransferFunction_ITU_R_709_2, kCMFormatDescriptionYCbCrMatrix_ITU_R_709_2),
            (.hdr10, kCMFormatDescriptionColorPrimaries_ITU_R_2020, kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ, kCMFormatDescriptionYCbCrMatrix_ITU_R_2020),
            (.dolbyVision, kCMFormatDescriptionColorPrimaries_ITU_R_2020, kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ, kCMFormatDescriptionYCbCrMatrix_ITU_R_2020),
            (.hlg, kCMFormatDescriptionColorPrimaries_ITU_R_2020, kCMFormatDescriptionTransferFunction_ITU_R_2100_HLG, kCMFormatDescriptionYCbCrMatrix_ITU_R_2020),
        ]
        for (mode, primaries, transfer, matrix) in cases {
            guard let description = DisplayFormatDescriptionFactory.createFormatDescription(for: mode) else {
                preconditionFailure("Missing format description for \(mode)")
            }
            precondition(
                CMFormatDescriptionGetExtension(description, extensionKey: kCMFormatDescriptionExtension_ColorPrimaries) as? String == primaries as String,
                "Unexpected color primaries for \(mode)"
            )
            precondition(
                CMFormatDescriptionGetExtension(description, extensionKey: kCMFormatDescriptionExtension_TransferFunction) as? String == transfer as String,
                "Unexpected transfer function for \(mode)"
            )
            precondition(
                CMFormatDescriptionGetExtension(description, extensionKey: kCMFormatDescriptionExtension_YCbCrMatrix) as? String == matrix as String,
                "Unexpected YCbCr matrix for \(mode)"
            )
            let dimensions = CMVideoFormatDescriptionGetDimensions(description)
            let codec = CMFormatDescriptionGetMediaSubType(description)
            if mode == .sdr {
                precondition(dimensions.width == 1920 && dimensions.height == 1080, "SDR has 1080p dimensions")
                precondition(codec == kCMVideoCodecType_HEVC || codec == kCMVideoCodecType_H264, "SDR uses HEVC or H.264")
            } else {
                precondition(dimensions.width == 3840 && dimensions.height == 2160, "HDR has 4K dimensions")
                precondition(codec == kCMVideoCodecType_HEVC, "HDR uses HEVC")
                precondition(
                    CMFormatDescriptionGetExtension(description, extensionKey: kCMFormatDescriptionExtension_FullRangeVideo) as? Bool == true,
                    "HDR uses full video range"
                )
            }
        }
    }
}
