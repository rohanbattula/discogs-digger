# Background playback

Branch `feat/background-playback`. The app is for personal use, so on this branch the owner set aside YouTube's
embed terms, NFR-5 ("no background-audio libraries") and FR-5.7 / FR-5.10 (pause in the background; no background
audio or lock-screen controls). Investigated 2026-12-15 with Expo SDK 58 (Expo Go 58.0.9, iOS simulator),
react-native-youtube-iframe 2.4.1 and react-native-webview 14.0.1.

## Answer in short
- **The YouTube iframe player can keep playing in the background, in Expo Go, today.** No native module and no audio
  session code: a script injected at document start into the player's web view, plus queue changes in
  `PlayerProvider`. Settings → Playback → "Play in background" (on by default) switches it.
- Audio stopped for three separate reasons, and each needs its own fix (Q1).
- A development build needs exactly one extra thing, `UIBackgroundModes: ["audio"]`, which is now in `app.json`. Expo
  Go already has it.
- Lock screen / Control Center: WebKit publishes the video as Now Playing on its own. Next / previous are wired to the
  queue. The simulator shows the Now Playing card but no transport buttons, so the buttons still need a check on a
  phone.
- The native-stream alternative (Q4) isn't needed, and it would be the fragile option.

## Q1. Why audio stopped
Three things stop it, in this order when the app leaves the foreground:

1. **The app's own pause (FR-5.7).** `PlayerProvider` paused on every AppState change away from `active`.
2. **WebKit pauses the video itself.** On iOS, WebKit puts `BackgroundProcessPlaybackRestricted` on every video
   element and `SuspendedUnderLockPlaybackRestricted` on video with audio (`MediaSessionManagerIOS::resetRestrictions`).
   When the app enters the background or the screen locks, it starts an `EnteringBackground` /
   `SuspendedUnderLock` interruption and pauses those elements. This is a policy check on the media type, not on
   the audio session, so setting an audio session category doesn't change it. A `play()` from script during the
   interruption is still allowed: playback is only refused when `InterruptedPlaybackNotPermitted` is set, which iOS
   doesn't set. On return WebKit ends the interruption with `MayResumePlaying` and plays again by itself.
3. **YouTube's embed unloads the video when the page becomes hidden.** About 3 ms after `visibilitychange`
   (hidden), the embed's `<video>` fires `emptied`. With the source gone, WebKit's own resume on return has nothing
   to resume, so the player stayed paused while the app thought it was playing.

A fourth possible cause, iOS suspending the app because it has no `audio` background mode, wasn't involved: Expo Go
declares the mode (Q2), and the page and React Native kept running in every test. The simulator doesn't suspend apps the way a phone does,
so this one can only be confirmed on a phone; see the checklist below.

### Evidence
A probe script (not committed) ran in every frame of the player's web view. It wrapped the media element's
`pause()` and `play()` to log script calls with their stacks, logged media events, `visibilitychange` / `pagehide`, the
real `document.hidden`, and a tick every 5 s with `currentTime`. It sent the logs to Metro through the player's
quality-change message. React Native logged AppState changes and the polled position. Times are the page's and the
app's own clocks, so the logs stay valid even though Metro received them late.

| Run | App pauses | Page looks visible | Page plays again | Result |
|---|---|---|---|---|
| E1 | yes | no | no | `pause` with no script call, in the same ms as AppState `background`; `visibilitychange` ~250 ms later; `emptied` 3 ms after that. Back in front: stuck paused at 9.9 s while the app showed "playing". |
| E2 | no | no | no | Same native pause and `emptied`. `currentTime` stayed at 7.4 for 75 s in the background, and nothing resumed on return. React Native and the page kept ticking all the time, so the app wasn't suspended. |
| E3 | no | yes | no | Native pause still happened, but no `emptied`. On return WebKit played again by itself (no script call) from the same position. |
| E4 | no | yes | yes | `play()` 300 ms after the native pause succeeded, unmuted. `currentTime` went 7.3 → 81.8 over 75 s in the background, then carried on without a break in front. |
| Final | no | yes | yes | The committed script and settings, below. |

Final runs with the committed code (setting on unless noted):
- **Background 80 s:** native pause at 16.2 s and `play()` within 250 ms; `currentTime` 16.2 → 91.5 while away,
  React Native's position and state ("playing") matched, and it carried on without a break on return (96.3 s, 101.3 s, …).
- **Track ends while away:** the first video ended at 350.0 s in the background; the queue loaded the next one,
  which was playing (unmuted) 0.3 s later, so WebKit lets a new video start while the app is away. It had reached
  49.5 s when the app came back. When the last video in the queue ends, the player stays paused, as in the
  foreground.
- **Lock screen:** locked at 66.9 s; the page went hidden and `currentTime` kept going (71.3, 77.0, … 131.2 s)
  for about a minute while locked, with no pause at all this time (in an earlier run the lock caused a native pause
  and the script played it again 800 ms later). After unlocking it was at 144.3 s and still "playing". The lock
  screen showed the Now Playing card (Q5).
- **Setting off:** the app paused at 57.5 s on the way out, the video stayed at 57.5 s for 25 s, and it played from
  57.5 s on return (FR-5.7 as before).
- **Without the probe** (the code as committed, nothing else injected): 5.7 → 77.7 s over 70 s in the background,
  82.7 s just after return and still advancing.

### Pause and play from the app (bug found on the way)
react-native-youtube-iframe 2.4.1 sends play, pause and mute as JSON (`{"eventName":"pauseVideo","meta":{}}`). The
page it loads by default (`https://lonelycpp.github.io/react-native-youtube-iframe/iframe_v2.html`) only matches
bare strings (`case "pauseVideo"`), so it ignored them. In the simulator, tapping pause left the video playing while
the app showed "paused"; play only worked because the refused-start fallback in `PlayerHost` restarted it 1.5 s
later. The library's bundled HTML (`useLocalHTML`) parses JSON, but the hosted page doesn't. `PlayerHost`'s page
script now carries out those four commands itself. A play that arrives before any video is loaded is left alone:
calling `playVideo()` on the empty player made YouTube report `invalid_parameter`, and the queue skipped the first
video as unavailable. This is a separate fix from background play.

## Q2. Expo Go, the audio session and development builds
- **Expo Go's Info.plist** (Expo Go 58.0.9, read with `plutil` from the app bundle installed in the simulator) has
  `UIBackgroundModes = [audio, fetch, location, remote-notification, processing]`. So an app running in Expo Go may
  keep running in the background while it plays audio. `ios.infoPlist` in `app.json` is ignored by Expo Go.
- **The audio session is WebKit's job.** When an audible video or audio element plays, WebKit sets the shared
  `AVAudioSession` to `MediaPlayback` itself (`MediaSessionManagerCocoa::updateSessionState`, long-form audio route
  sharing). That's the category background audio needs. The pause in Q1 comes from WebKit's restriction, which
  doesn't look at the category, so calling `expo-audio`'s `setAudioModeAsync({ shouldPlayInBackground: true,
  playsInSilentMode: true })` wouldn't stop it, and a second owner of the session could fight WebKit's. Not used.
  `expo-av` isn't part of SDK 58 (`expo-audio` ~58.0.12 is, and Expo Go 58 ships its native module).
- **Expo Go vs a development build.** Everything on this branch runs in Expo Go and ships through EAS Update. A
  development or release build of Digger has its own Info.plist, and without `UIBackgroundModes: ["audio"]` iOS would
  suspend the app a few seconds after it leaves the screen. That key is now in `app.json`, so `expo prebuild` / EAS
  Build add it. No config plugin and no native code are needed.

## Q3. Web view measures (what was built)
`app/src/player/backgroundScript.ts`, injected with `injectedJavaScriptBeforeContentLoaded` and
`injectedJavaScriptBeforeContentLoadedForMainFrameOnly: false`. That makes it a `WKUserScript` with
`forMainFrameOnly: NO`, so it also runs at document start in the cross-origin `youtube.com/embed` frame, where the
`<video>` lives. It runs in the top page and in that frame only.
- **Visibility:** `document.hidden` is `false` and `visibilityState` is `"visible"` at all times, and
  `visibilitychange`, `webkitvisibilitychange` and `pagehide` are stopped at the window in the capture phase, so
  YouTube never unloads the video. The real state is still read from the original getter.
- **Play again:** a `pause` event that no script asked for (`video.pause()` is wrapped to tell them apart), within
  3 s of the page really going hidden, plays the video again at 0.5, 1, 2 and 4 s if it's still paused. A pause the
  app asks for holds it: the top page passes the app's `pauseVideo` message to the embed frame. Pauses at other
  times (a call, Siri, another app taking the audio) are left alone.
- **Queue:** with the setting on, `PlayerProvider` doesn't pause on AppState changes. While the app is away, the
  player's pause events don't pause the queue (the page plays again), a start from the lock screen sets the queue
  playing, and on return the queue takes the player's state. Track changes and the end-of-track advance run as
  usual while away, because the app's JS keeps running (on a phone, as long as audio keeps the app alive; checklist
  item 1 below).
- **The setting** only changes the queue's behaviour. The script is always injected, because it runs when the page
  loads. With the setting off, the app pauses on the way out as before. That pause holds the script, and because
  YouTube no longer unloads the video, the resume on return now works too (it was broken by `emptied`, E1).
- **react-native-webview 14.0.1** has no prop for background media. `allowsInlineMediaPlayback` and
  `mediaPlaybackRequiresUserAction={false}` were already set. The web view must stay mounted (it pauses all media
  when it's destroyed); `PlayerHost` already keeps it mounted outside the navigator. Its size and `opacity: 0` don't
  matter: WebKit's restriction is about the app, not the view.

## Q4. Native audio from YouTube stream URLs (not needed)
Playing the audio stream with `expo-audio` (in Expo Go) would give proper lock-screen controls through
`AudioPlayer.setActiveForLockScreen(true, metadata, { showNextTrack, showPreviousTrack })`. Getting the stream URL is
the problem:
- It means an on-device InnerTube client. YouTube now requires proof-of-origin (PO) tokens for most clients' stream
  requests (web, mweb, and the iOS and Android clients for GVS), and generating them needs BotGuard attestation.
  The clients that skip PO tokens come and go: `android_vr` returned 403s for a while in 2026 until yt-dlp was
  patched, and an `ios_downgraded` client was found to need a GVS PO token too.
- URLs expire after about 6 hours and are tied to the requesting IP, so a queue resolved on Wi-Fi breaks on
  cellular. Some formats also need the `n` parameter deciphered with code taken from YouTube's player script,
  which changes often.
- So: a few days to build, then ongoing maintenance as YouTube changes clients, plus throttling risk. It's also
  further outside YouTube's terms than the iframe player.

Keep it as the fallback if WebKit or YouTube closes the iframe route.

## Q5. Lock screen and Control Center
- **Now Playing:** WebKit publishes the playing element to `MPNowPlayingInfoCenter` with the embed's
  `navigator.mediaSession` metadata. In the simulator the lock screen showed the YouTube video's title and channel,
  a progress bar and a grey artwork square. In one run the elapsed time advanced (2:20 → 2:36), in another it stayed
  at `--:--` while the audio carried on. It shows the YouTube title and channel, not the Discogs release.
- **Buttons:** YouTube's embed registers `play`, `pause`, `seekbackward`, `seekforward` and `seekto` and sets
  `nexttrack` / `previoustrack` to null. The script registers next / previous 100 ms and 1.5 s after each `playing`
  (YouTube resets them) and passes them to the app (`onPageCommand` → the queue's next / previous). Play / pause stay
  YouTube's; the queue follows them.
- **Not verified:** the simulator's lock screen shows no transport buttons and its Control Center has no media
  module, so none of the buttons could be pressed there. An earlier attempt that took over `setActionHandler` at
  document start made the Now Playing card disappear, so the script only adds next / previous after playback starts.
- **Follow-ups if wanted:** set `navigator.mediaSession.metadata` in the embed frame from the queue (artist, title,
  cover) so the lock screen shows the release. Headphone and CarPlay buttons go through the same media session.

## Messages from the page to the app
react-native-youtube-iframe handles the web view's `onMessage` itself and passes only known events on. Its
`playerQualityChange` event hands its `data` to `onPlaybackQualityChange` untouched, so the embed frame posts
`{eventType: "playerQualityChange", data: "digger:next"}` through `window.webkit.messageHandlers.ReactNativeWebView`
(available in sub-frames, unlike `window.ReactNativeWebView`). `parsePageCommand` tells these apart from real quality
changes.

## Shipping it
**Expo Go (now):** nothing beyond this branch. Publish with EAS Update as usual; runtime version policy is
`sdkVersion`, so the update reaches Expo Go on SDK 58. Before merging to `main`, update NFR-5, FR-5.7 and FR-5.10 in
`docs/REQUIREMENTS.md` and the "foreground only" rule in `CLAUDE.md`, which this branch sets aside.

**Check on the phone** (the simulator can't show these):
1. Play, lock the phone: audio carries on, and is still playing after a few minutes and across a track change.
2. Play, switch to another app: same.
3. Lock screen and Control Center: play / pause, next and previous work, and the app shows the right track on return.
4. A call or Siri pauses it, and it doesn't restart by itself afterwards.
5. Settings → "Play in background" off: it pauses on the way out and resumes on return.
6. Opening the app after a long time away shows the right track, position and play state.

**Development build** (only if Expo Go is dropped; not built for this investigation):
1. `UIBackgroundModes: ["audio"]` is already in `app.json` → `ios.infoPlist`.
2. Add `eas.json` with a `development` profile (`developmentClient: true`, `distribution: internal`) and install
   `expo-dev-client`.
3. Either `eas build --profile development --platform ios` (needs an Apple developer account and the phone
   registered with `eas device:create`), or locally with Xcode: `npx expo prebuild -p ios` then
   `npx expo run:ios --device` (a free Apple ID works, but the app expires after 7 days).
4. EAS Update keeps working; check that the runtime version matches between the build and the updates.

## Sources
- WebKit: `Source/WebCore/platform/audio/ios/MediaSessionManagerIOS.mm`, `platform/audio/cocoa/MediaSessionManagerCocoa.mm`,
  `platform/audio/PlatformMediaSession.cpp`, `html/HTMLMediaElement.cpp`, `html/MediaElementSession.cpp`
  (github.com/WebKit/WebKit, main).
- react-native-youtube-iframe 2.4.1 (`src/YoutubeIframe.js`, `src/PlayerScripts.js`) and its hosted page
  `iframe_v2.html`; react-native-webview 14.0.1.
- Expo audio: https://docs.expo.dev/versions/latest/sdk/audio/
- Media Session: https://developer.mozilla.org/en-US/docs/Web/API/Media_Session_API, https://web.dev/articles/media-session,
  https://bugs.webkit.org/show_bug.cgi?id=235287
- PO tokens and clients: https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide, https://github.com/yt-dlp/yt-dlp/issues/15782
