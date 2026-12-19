import Foundation
import CoreMedia

struct DisplayCriteriaDetector {
    /// Past this a value is a timebase or a field rate, not something to switch the display to.
    static let maxFrameRate: Double = 240
    /// What HDR asks for while no rate is known: a range cannot be asked for without one.
    static let defaultFrameRate: Double = 24

    private var lastCriteria: (mode: HDRMode, fps: Double)?
    /// The first usable rate of the file. Kept, because estimated-vf-fps wobbles, a later
    /// reconfig may have none, and each report can switch the display.
    private var frameRate: Double?

    var hasFrameRate: Bool { frameRate != nil }

    static func classifyHDRMode(primaries: String?, gamma: String?) -> HDRMode? {
        // Unknown is not SDR: the last reconfig of a file carries no params.
        guard let primaries, !primaries.isEmpty, let gamma, !gamma.isEmpty else { return nil }
        // Transfer function alone decides: PQ on P3 primaries is HDR too.
        switch gamma {
        case "pq": return .hdr10
        case "hlg": return .hlg
        default: return .sdr
        }
    }

    mutating func reset() {
        lastCriteria = nil
        frameRate = nil
    }

    mutating func update(primaries: String?, gamma: String?, fps: Double?...) -> (mode: HDRMode, fps: Double)? {
        guard let mode = Self.classifyHDRMode(primaries: primaries, gamma: gamma) else { return nil }
        if frameRate == nil {
            frameRate = fps.compactMap { $0 }.first { $0 > 0 && $0 <= Self.maxFrameRate }
        }
        // Leave the display as it is for SDR without a rate: a guessed 24 would put 25 fps video on judder.
        guard let resolvedFps = frameRate ?? (mode == .sdr ? nil : Self.defaultFrameRate) else { return nil }
        if let lastCriteria, lastCriteria.mode == mode && lastCriteria.fps == resolvedFps {
            return nil
        }
        lastCriteria = (mode, resolvedFps)
        return lastCriteria
    }
}

/// The player that has the tvOS display: the last to come on screen or to ask for criteria.
/// A player that leaves gives the display back only while it still has it.
enum DisplayOwner {
    @MainActor static weak var current: AnyObject?
}

enum DisplayFormatDescriptionFactory {
    static func createFormatDescription(for hdrMode: HDRMode) -> CMFormatDescription? {
        let isSDR = hdrMode == .sdr
        let transferFunction: CFString
        switch hdrMode {
        case .sdr:
            transferFunction = kCMFormatDescriptionTransferFunction_ITU_R_709_2
        case .hdr10, .dolbyVision:
            transferFunction = kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ
        case .hlg:
            transferFunction = kCMFormatDescriptionTransferFunction_ITU_R_2100_HLG
        }

        // tvOS needs a format description to match the refresh rate for SDR.
        var extensions: [String: Any] = [
            kCMFormatDescriptionExtension_ColorPrimaries as String: isSDR
                ? kCMFormatDescriptionColorPrimaries_ITU_R_709_2 : kCMFormatDescriptionColorPrimaries_ITU_R_2020,
            kCMFormatDescriptionExtension_TransferFunction as String: transferFunction,
            kCMFormatDescriptionExtension_YCbCrMatrix as String: isSDR
                ? kCMFormatDescriptionYCbCrMatrix_ITU_R_709_2 : kCMFormatDescriptionYCbCrMatrix_ITU_R_2020,
        ]
        if !isSDR {
            extensions[kCMFormatDescriptionExtension_FullRangeVideo as String] = true
        }

        var formatDescription: CMFormatDescription?
        let status = CMVideoFormatDescriptionCreate(
            allocator: kCFAllocatorDefault,
            codecType: kCMVideoCodecType_HEVC,
            width: isSDR ? 1920 : 3840,
            height: isSDR ? 1080 : 2160,
            extensions: extensions as CFDictionary,
            formatDescriptionOut: &formatDescription
        )
        return status == noErr ? formatDescription : nil
    }
}
