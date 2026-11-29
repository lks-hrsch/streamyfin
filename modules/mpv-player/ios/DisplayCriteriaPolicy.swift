import Foundation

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
}
