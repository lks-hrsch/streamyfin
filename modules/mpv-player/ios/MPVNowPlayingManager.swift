import Foundation
import MediaPlayer
import UIKit
import AVFoundation

/// Simple manager for Now Playing info and remote commands.
/// Stores all state internally and updates Now Playing when ready.
class MPVNowPlayingManager {
    static let shared = MPVNowPlayingManager()
    
    // State
    private var title: String?
    private var artist: String?
    private var albumTitle: String?
    private var cachedArtwork: MPMediaItemArtwork?
    private var duration: TimeInterval = 0
    private var position: TimeInterval = 0
    private var isPlaying: Bool = false
    private var isCommandsSetup = false
    /// What `addTarget` returned for each command, so cleanup takes back only
    /// ours. Other modules (the music player) keep targets on the same shared
    /// commands, and `removeTarget(nil)` removes theirs too. Main thread only,
    /// like `isCommandsSetup`: setup is reached from props, remote command
    /// handlers and loads, all on main, and asserts it. Cleanup also comes
    /// from the owning view's deinit, which runs wherever the last reference
    /// drops, and from the module's teardown on a reload, which Expo runs off
    /// main, so it hops there itself.
    private var commandTargets: [(command: MPRemoteCommand, target: Any)] = []
    private var skipForwardSeconds: Double = 15
    private var skipBackwardSeconds: Double = 15
    /// A Live TV channel: no duration, no position to move to, no skip.
    private var isLive = false
    
    private var artworkTask: URLSessionDataTask?
    
    private init() {}

    /// The lock screen and Control Center skip by the interval they show, so
    /// the player's skip times go to both. Values that are not a positive
    /// number keep the previous interval.
    func setSkipIntervals(forward: Double, backward: Double) {
        if forward.isFinite, forward > 0 { skipForwardSeconds = forward }
        if backward.isFinite, backward > 0 { skipBackwardSeconds = backward }
        let cc = MPRemoteCommandCenter.shared()
        cc.skipForwardCommand.preferredIntervals = [NSNumber(value: skipForwardSeconds)]
        cc.skipBackwardCommand.preferredIntervals = [NSNumber(value: skipBackwardSeconds)]
    }
    
    /// A live stream offers play and pause only, on the lock screen, in
    /// Control Center and to a headset, and shows as live rather than as a
    /// timeline of what was read so far.
    func setLive(_ live: Bool) {
        isLive = live
        applySeekCommandsEnabled()
        refresh()
    }

    private func applySeekCommandsEnabled() {
        let cc = MPRemoteCommandCenter.shared()
        cc.skipForwardCommand.isEnabled = !isLive
        cc.skipBackwardCommand.isEnabled = !isLive
        cc.changePlaybackPositionCommand.isEnabled = !isLive
    }

    // MARK: - Remote Commands
    
    private func add(
        _ command: MPRemoteCommand,
        handler: @escaping (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus
    ) {
        commandTargets.append((command, command.addTarget(handler: handler)))
    }
    
    func setupRemoteCommands(
        playHandler: @escaping () -> Void,
        pauseHandler: @escaping () -> Void,
        toggleHandler: @escaping () -> Void,
        seekHandler: @escaping (TimeInterval) -> Void,
        skipForward: @escaping (TimeInterval) -> Void,
        skipBackward: @escaping (TimeInterval) -> Void
    ) {
        guard !isCommandsSetup else { return }
        assert(Thread.isMainThread, "remote commands are set up on the main thread")
        isCommandsSetup = true
        
        DispatchQueue.main.async {
            UIApplication.shared.beginReceivingRemoteControlEvents()
        }
        
        let cc = MPRemoteCommandCenter.shared()
        
        cc.playCommand.isEnabled = true
        add(cc.playCommand) { _ in playHandler(); return .success }
        
        cc.pauseCommand.isEnabled = true
        add(cc.pauseCommand) { _ in pauseHandler(); return .success }
        
        cc.togglePlayPauseCommand.isEnabled = true
        add(cc.togglePlayPauseCommand) { _ in toggleHandler(); return .success }
        
        cc.skipForwardCommand.preferredIntervals = [NSNumber(value: skipForwardSeconds)]
        add(cc.skipForwardCommand) { e in
            if let ev = e as? MPSkipIntervalCommandEvent { skipForward(ev.interval) }
            return .success
        }
        
        cc.skipBackwardCommand.preferredIntervals = [NSNumber(value: skipBackwardSeconds)]
        add(cc.skipBackwardCommand) { e in
            if let ev = e as? MPSkipIntervalCommandEvent { skipBackward(ev.interval) }
            return .success
        }
        
        add(cc.changePlaybackPositionCommand) { e in
            if let ev = e as? MPChangePlaybackPositionCommandEvent { seekHandler(ev.positionTime) }
            return .success
        }
        applySeekCommandsEnabled()
        
        print("[NowPlaying] Remote commands ready")
    }
    
    func cleanupRemoteCommands() {
        // Async, never sync: the reload's teardown runs on a JS runtime thread
        // that main can be waiting on. Queued behind the setups already on
        // main, as the begin and end of receiving events below are.
        guard Thread.isMainThread else {
            DispatchQueue.main.async { self.cleanupRemoteCommands() }
            return
        }
        guard isCommandsSetup else { return }
        
        for (command, target) in commandTargets { command.removeTarget(target) }
        commandTargets.removeAll()
        
        DispatchQueue.main.async {
            UIApplication.shared.endReceivingRemoteControlEvents()
        }
        
        isCommandsSetup = false
        print("[NowPlaying] Remote commands cleaned up")
    }
    
    // MARK: - State Updates (call these whenever data changes)
    
    /// Set metadata (title, artist, artwork URL)
    func setMetadata(title: String?, artist: String?, albumTitle: String?, artworkUrl: String?, artworkHeaders: [String: String]? = nil) {
        self.title = title
        self.artist = artist
        self.albumTitle = albumTitle
        
        print("[NowPlaying] Metadata: \(title ?? "nil")")
        
        // Load artwork async
        artworkTask?.cancel()
        if let urlString = artworkUrl, let url = URL(string: urlString) {
            var request = URLRequest(url: url)
            artworkHeaders?.forEach { key, value in
                request.setValue(value, forHTTPHeaderField: key)
            }
            artworkTask = URLSession.shared.dataTask(with: request) { [weak self] data, _, _ in
                if let data = data, let image = UIImage(data: data) {
                    self?.cachedArtwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
                    print("[NowPlaying] Artwork loaded")
                    DispatchQueue.main.async { self?.refresh() }
                }
            }
            artworkTask?.resume()
        }
        
        refresh()
    }
    
    /// Update playback state (position, duration, playing)
    func updatePlayback(position: TimeInterval, duration: TimeInterval, isPlaying: Bool) {
        self.position = position
        self.duration = duration
        self.isPlaying = isPlaying
        refresh()
    }
    
    /// Clear everything
    func clear() {
        artworkTask?.cancel()
        title = nil
        artist = nil
        albumTitle = nil
        cachedArtwork = nil
        duration = 0
        position = 0
        isPlaying = false
        // The command center is shared with the music player: leave its
        // seek commands as a film leaves them.
        isLive = false
        applySeekCommandsEnabled()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        print("[NowPlaying] Cleared")
    }
    
    // MARK: - Private
    
    /// Refresh Now Playing info if we have enough data
    private func refresh() {
        var info: [String: Any]
        if isLive {
            // mpv's duration for a live stream is how far it has read. With
            // none, the lock screen shows LIVE instead of a bar to drag.
            info = [
                MPNowPlayingInfoPropertyIsLiveStream: true,
                MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0
            ]
        } else {
            guard duration > 0 else {
                print("[NowPlaying] refresh skipped - duration is 0")
                return
            }
            info = [
                MPMediaItemPropertyPlaybackDuration: duration,
                MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
                MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0
            ]
        }
        
        if let title { info[MPMediaItemPropertyTitle] = title }
        if let artist { info[MPMediaItemPropertyArtist] = artist }
        if let albumTitle { info[MPMediaItemPropertyAlbumTitle] = albumTitle }
        if let cachedArtwork { info[MPMediaItemPropertyArtwork] = cachedArtwork }
        
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        print("[NowPlaying] ✅ Set info: title=\(title ?? "nil"), live=\(isLive), dur=\(Int(duration))s, pos=\(Int(position))s, rate=\(isPlaying ? 1.0 : 0.0)")
    }
}
