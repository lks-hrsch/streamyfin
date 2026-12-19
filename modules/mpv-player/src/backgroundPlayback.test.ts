import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (path: string) =>
  readFileSync(join(__dirname, "../ios", path), "utf8");
const engine = read("PlayerEngine.swift");
const embeddedHost = read("MpvPlayerView.swift");
const viewModule = read("MpvPlayerModule.swift");
const nowPlaying = read("MPVNowPlayingManager.swift");
const nativeSession = read("NativePlayer/NativePlayerSession.swift");

const section = (source: string, start: string, end: string) =>
  source.split(start, 2)[1]?.split(end, 1)[0] ?? "";

/**
 * The subtitle preview is an embedded view showing a silent clip. As a player
 * for the user's media it activated the playback audio session, which stopped
 * their music, and armed automatic picture in picture, which opened the clip
 * when they left the app. Seen on an iPhone.
 */
describe("iOS background playback", () => {
  it("keeps it off in the embedded view until the prop turns it on", () => {
    expect(embeddedHost).toContain("engine.backgroundPlayback = false");
    expect(viewModule).toMatch(
      /Prop\("backgroundPlayback"\)[\s\S]*?view\.setBackgroundPlayback\(enabled \?\? false\)/,
    );
  });

  // Props apply in no fixed order: a source loaded before backgroundPlayback
  // arrived took the session anyway.
  it("loads the source once every prop of the update is in", () => {
    expect(
      section(viewModule, 'Prop("source")', 'Prop("backgroundPlayback")'),
    ).toContain("view.setPendingLoad(config)");
    expect(viewModule).toMatch(
      /OnViewDidUpdateProps \{ \(view: MpvPlayerView\) in\s+view\.loadPendingVideo\(\)/,
    );
  });

  it("takes the audio session and the remote commands only with it", () => {
    expect(
      section(
        engine,
        "private func activateAudioSession(",
        "private func applyBackgroundPlayback",
      ),
    ).toContain("guard backgroundPlayback else {");
    expect(
      section(
        engine,
        "private func setupRemoteCommands()",
        "nowPlayingManager.setupRemoteCommands(",
      ),
    ).toContain("guard backgroundPlayback else { return }");
  });

  // react-native-track-player keeps its lock screen and headset targets on the
  // same shared commands. Removing every target of a command took them out
  // too, and the music's controls stayed dead after a video closed (#442).
  it("takes back only the remote command targets it added", () => {
    const add = section(
      nowPlaying,
      "private func add(",
      "func setupRemoteCommands(",
    );
    const setup = section(
      nowPlaying,
      "func setupRemoteCommands(",
      "func cleanupRemoteCommands()",
    );
    const cleanup = section(
      nowPlaying,
      "func cleanupRemoteCommands()",
      "// MARK: - State Updates",
    );

    // Every registration keeps its token: with one that does not, cleanup
    // takes back nothing and the next setup stacks a second set of handlers,
    // which toggles play and pause twice per press.
    expect(add).toContain("addTarget(");
    expect(add).toMatch(/\.append\(/);
    expect(setup).not.toContain(".addTarget");
    expect(cleanup).not.toContain("removeTarget(nil)");
    expect(cleanup).toMatch(/removeTarget\(\w+\)/);
    expect(cleanup).toContain("removeAll()");
  });

  // A reload with a video open tears the module down where Expo drops the
  // last reference to its app context: the old runtime's finalizer thread or
  // the new runtime's JS thread, never main. A main-thread assert there
  // crashed every debug build on a Metro reload, and the targets would race
  // a setup on main. The hop is async: main can be waiting on that JS thread.
  it("cleans up the remote commands on the main thread from any thread", () => {
    const cleanup = section(
      nowPlaying,
      "func cleanupRemoteCommands()",
      "// MARK: - State Updates",
    );

    // The hop comes first: nothing but comments before it, the state read
    // right after it.
    expect(
      cleanup
        .split("guard Thread.isMainThread", 1)[0]
        .replace(/\/\/.*$/gm, "")
        .trim(),
    ).toBe("{");
    expect(cleanup).toMatch(
      /guard Thread\.isMainThread else \{\s*DispatchQueue\.main\.async \{ self\.cleanupRemoteCommands\(\) \}\s*return\s*\}\s*guard isCommandsSetup else/,
    );
    expect(cleanup).not.toContain("assert(Thread.isMainThread");
    expect(nowPlaying).not.toContain("DispatchQueue.main.sync");
  });

  it("arms automatic picture in picture only with it", () => {
    expect(
      section(
        engine,
        "func loadVideo(config: VideoLoadConfig",
        "let preset = PlayerPreset(",
      ),
    ).toContain("setPictureInPictureAutoStartEnabled(backgroundPlayback)");
    expect(engine).not.toContain("setPictureInPictureAutoStartEnabled(true)");
  });

  // The lock screen offered 15 seconds both ways while the player skipped by
  // the user's settings.
  it("gives the lock screen the presented player's skip times", () => {
    expect(nowPlaying).not.toContain("preferredIntervals = [15]");
    expect(nativeSession).toContain(
      "engine.setSkipIntervals(forward: viewModel.seekForwardSec, backward: viewModel.seekBackwardSec)",
    );
  });
});
