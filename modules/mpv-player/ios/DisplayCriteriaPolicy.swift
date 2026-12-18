import CoreMedia
import Foundation
#if os(tvOS)
import AVKit
import UIKit
#endif

/// Decides what Apple TV is asked to switch its display to, independent of mpv and of AVKit.
enum DisplayCriteriaPolicy {
	/// What a request for a dynamic range gets as its rate when the frame rate is not known: a
	/// range cannot be asked for without one, and 24 is what the players always sent.
	static let defaultRefreshRate: Float = 24

	/// The highest value taken for a frame rate. Past it a rate is a timebase or a field rate, not
	/// something to switch the display to.
	static let maxFrameRate: Double = 240

	/// The first value that is a usable frame rate: above zero and up to `maxFrameRate`. mpv
	/// answers 0 or nothing for a rate it does not know yet, and a rate of 0 would reach the
	/// display as is.
	static func rate(_ candidates: Double?...) -> Double? {
		candidates.lazy.compactMap { $0 }.first { $0 > 0 && $0 <= maxFrameRate }
	}

	/// What the renderer reports about the video being played.
	struct Detection: Equatable {
		var mode: HDRMode
		/// 0 when mpv does not know the frame rate.
		var fps: Double
	}

	/// What to report after `detected`, given the last report for the file: nil when it changes
	/// nothing. Each report can switch the display, so the two reconfigs at the start of a file
	/// are one report, and a file that has a rate keeps it (estimated-vf-fps wobbles, and a later
	/// reconfig may have no rate at all). A rate that only shows up later is a report.
	static func report(_ detected: Detection, after last: Detection?) -> Detection? {
		guard let last else { return detected }
		let next = Detection(mode: detected.mode, fps: last.fps > 0 ? last.fps : detected.fps)
		return next == last ? nil : next
	}

	/// The dynamic range of the video from mpv's `video-params`, or nil while it is not known.
	///
	/// At `MPV_EVENT_FILE_LOADED` the params are partial: width and height are there, the
	/// primaries are not, so a read there takes every HDR file for SDR and the criteria are
	/// cleared. They are complete at the first `MPV_EVENT_VIDEO_RECONFIG`, and the last
	/// reconfig of a file carries none at all. Unknown must therefore mean "do nothing",
	/// never SDR, for the gamma as much as for the primaries.
	static func dynamicRange(primaries: String?, gamma: String?, colorMatrix: String?) -> HDRMode? {
		guard let primaries, !primaries.isEmpty, let gamma, !gamma.isEmpty else { return nil }
		// Dolby Vision's own matrix, whatever the rest says. Its criteria are the HDR10 base
		// layer's, which a profile 8 file should play on.
		if colorMatrix == "dolbyvision" { return .dolbyVision }
		// The transfer function decides, not the primaries: they can be unsignalled and guessed,
		// and PQ on P3 primaries is HDR too. Answering SDR would pull the display out of HDR.
		if gamma == "pq" { return .hdr10 }
		if gamma == "hlg" { return .hlg }
		// Wide colour without an HDR transfer still asks for HDR, as the renderer always did.
		return primaries == "bt.2020" || primaries == "bt.2020-ncl" ? .hdr10 : .sdr
	}

	/// What to ask the display for: a dynamic range at a refresh rate.
	struct Plan: Equatable {
		var range: HDRMode
		var refreshRate: Float
	}

	/// The display request for a video, or nil for no request at all.
	///
	/// Always a request when the video is known: tvOS only acts on it when the user turned on
	/// Match Content in its settings, and that setting is the user's switch, so the app has none
	/// of its own. `fps` is 0 when mpv does not know the rate. HDR without one asks for 24, so a
	/// rate that shows up later is a second request and the display may switch twice. That is
	/// accepted: the range matters more than the rate, and the rate is nearly always there.
	static func plan(range: HDRMode, fps: Double) -> Plan? {
		let wanted = rate(fps)
		if range == .sdr {
			// Nothing to ask for without a rate, and a guessed one would be wrong for most video.
			return wanted.map { Plan(range: .sdr, refreshRate: Float($0)) }
		}
		return Plan(range: range, refreshRate: wanted.map { Float($0) } ?? defaultRefreshRate)
	}

	/// A stand-in for the video's format that carries the colour triple tvOS matches on. HEVC at
	/// 3840x2160 is only the shell it is wrapped in.
	static func formatDescription(for range: HDRMode) -> CMFormatDescription? {
		var extensions: [String: Any] = [
			kCMFormatDescriptionExtension_FullRangeVideo as String: range != .sdr
		]
		switch range {
		case .sdr:
			// Asking for SDR replaces asking for nothing, which left tvOS in the user's default
			// (possibly Dolby Vision) format.
			extensions[kCMFormatDescriptionExtension_ColorPrimaries as String] =
				kCMFormatDescriptionColorPrimaries_ITU_R_709_2
			extensions[kCMFormatDescriptionExtension_TransferFunction as String] =
				kCMFormatDescriptionTransferFunction_ITU_R_709_2
			extensions[kCMFormatDescriptionExtension_YCbCrMatrix as String] =
				kCMFormatDescriptionYCbCrMatrix_ITU_R_709_2
		case .hdr10, .dolbyVision:
			extensions[kCMFormatDescriptionExtension_ColorPrimaries as String] =
				kCMFormatDescriptionColorPrimaries_ITU_R_2020
			extensions[kCMFormatDescriptionExtension_TransferFunction as String] =
				kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ
			extensions[kCMFormatDescriptionExtension_YCbCrMatrix as String] =
				kCMFormatDescriptionYCbCrMatrix_ITU_R_2020
		case .hlg:
			extensions[kCMFormatDescriptionExtension_ColorPrimaries as String] =
				kCMFormatDescriptionColorPrimaries_ITU_R_2020
			extensions[kCMFormatDescriptionExtension_TransferFunction as String] =
				kCMFormatDescriptionTransferFunction_ITU_R_2100_HLG
			extensions[kCMFormatDescriptionExtension_YCbCrMatrix as String] =
				kCMFormatDescriptionYCbCrMatrix_ITU_R_2020
		}
		var formatDescription: CMFormatDescription?
		let status = CMVideoFormatDescriptionCreate(
			allocator: kCFAllocatorDefault,
			codecType: kCMVideoCodecType_HEVC,
			width: 3840,
			height: 2160,
			extensions: extensions as CFDictionary,
			formatDescriptionOut: &formatDescription
		)
		return status == noErr ? formatDescription : nil
	}

	#if os(tvOS)
	/// The player that has the display: the embedded view or the native controller that came on
	/// screen or asked last. A player that left gives the display back only while it still has
	/// it, so its reset cannot wipe what the next player asked for, or is about to ask for.
	@MainActor static weak var owner: AnyObject?

	@available(tvOS 17.0, *)
	static func criteria(for plan: Plan) -> AVDisplayCriteria? {
		formatDescription(for: plan.range).map {
			AVDisplayCriteria(refreshRate: plan.refreshRate, formatDescription: $0)
		}
	}

	/// Asks the window's display for `plan`. Both tvOS players go through it. No plan (SDR whose
	/// rate is not known yet) leaves the display as it is: unknown is no reason to switch, and
	/// giving the display back is left to the players leaving the screen (`reset`).
	@available(tvOS 17.0, *)
	static func apply(_ plan: Plan?, to window: UIWindow) {
		guard let plan else { return }
		// No criteria to build leaves the display as it is.
		guard let criteria = criteria(for: plan) else { return }
		window.avDisplayManager.preferredDisplayCriteria = criteria
	}

	/// Gives the display back to the user's own format.
	@available(tvOS 17.0, *)
	static func reset(_ window: UIWindow) {
		window.avDisplayManager.preferredDisplayCriteria = nil
	}
	#endif
}
