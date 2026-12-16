# Background playback

Branch `feat/background-playback`. The app is for personal use, so the owner set aside YouTube's embed terms;
background playback is now P0 (FR-5.7, FR-5.10, FR-5.11, NFR-5 in `docs/REQUIREMENTS.md`). Investigated 2026-12-15 with Expo SDK 58 (Expo Go 58.0.9, iOS simulator),
react-native-youtube-iframe 2.4.1 and react-native-webview 14.0.1.

## Answer in short
- **The YouTube iframe player can keep playing in the background, in Expo Go, today.** No native module and no audio
  session code: a script injected at document start into the player's web view, plus queue changes in
  `PlayerProvider`. Settings → Playback → "Play in background" (on by default) switches it.
- Audio stopped for three separate reasons, and each needs its own fix (Q1).
- A development build needs exactly one extra thing, `UIBackgroundModes: ["audio"]`, which is now in `app.json`. Expo
  Go already has it.
- Lock screen / Control Center: WebKit publishes the video as Now Playing. Once playback starts the script owns the
  media session: previous / play-pause / next go to the queue, YouTube's 10 s skips are removed, and the card shows
  the record (track, artist, release, cover). On the phone it shows Previous / Next and kept playing 10–15 minutes.
- In-app skips that kept the same track on the phone, and a scrub bar that sought on tap but not on drag: see
  "Phone reports" below.
- Between tracks: in front the next video is preloaded on a second player (Next takes ~70 ms instead of ~450 ms);
  away, a load the player never answers is skipped after 5 s and an error at once. Skim keeps going when locked.
  See "Preloading, gaps and skim".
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
- **Now Playing:** WebKit publishes the playing element to `MPNowPlayingInfoCenter` with the embed frame's
  `navigator.mediaSession` metadata.
- **What YouTube does:** its embed registers `play`, `pause`, `seekbackward`, `seekforward` and `seekto`, sets
  `nexttrack` / `previoustrack` to null and sets its own title and channel, again on every state change (load,
  playing, buffering), in bursts. On the phone that showed −10 s / +10 s buttons and no Previous / Next.
- **What the script does** (embed frame): it wraps `MediaSession.prototype.setActionHandler` and the `metadata`
  setter. Until the first `playing` YouTube's calls pass through; an earlier attempt that took over at document start
  made the Now Playing card disappear. From the first `playing` on, the script owns the session: `previoustrack` /
  `nexttrack` tell the queue, `seekbackward` / `seekforward` are null, and `play` / `pause` run YouTube's own
  handlers and tell the queue so the app stays in step. YouTube's later calls are only remembered (its play / pause
  handlers are what ours call). `seekto` stays YouTube's.
- **The record:** the app sends the current item's track title, artist, release and cover to the page (see the
  messages section) and the script sets it as `MediaMetadata`; YouTube's own metadata is ignored while the session
  is owned.
- **Verified:** in the simulator, through a probe in the page: after the first `playing` the handlers are play /
  pause / previous / next with both seeks null, the metadata is the queue item's, and both follow each track change.
  The simulator's lock screen has no transport buttons, so pressing them was checked on the phone: Previous / Next
  show and work. Headphone and CarPlay buttons go through the same media session.

## Messages between the page and the app
react-native-youtube-iframe handles the web view's `onMessage` itself and passes only known events on. Its
`playerQualityChange` event hands its `data` to `onPlaybackQualityChange` untouched, so the embed frame posts
`{eventType: "playerQualityChange", data: "digger:next"}` through `window.webkit.messageHandlers.ReactNativeWebView`
(available in sub-frames, unlike `window.ReactNativeWebView`). `parsePageCommand` tells these apart from real quality
changes.

The other way, the library posts only its own commands. Its `volume` prop is posted as
`{"eventName":"setVolume","meta":{"volume":…}}` whenever it changes, and the hosted page ignores `setVolume`, so
`nowPlayingVolume` puts the record there (`{diggerNowPlaying: {...}}`). The top page takes that message before the
hosted page sees it and forwards the record to the embed frame with `postMessage`; the player's volume is never
touched.

## Phone reports (after the first build)
**Skips kept the same track.** On the phone, Next track, Next record, Previous and Queue taps in the foreground kept
playing the track that was on. None of it reproduced in the simulator, with the dev route or the real Now Playing
screen, before or after a minute in the background, nor with the phone's background sequence imitated in the page
(iOS pausing the `<video>` natively, YouTube's own `play()` refused for 450 ms, then the script's resume). Seeking
works on the phone, so `injectJavaScript` and YouTube's command channel into the embed do too; what's left is
YouTube not acting on a `loadVideoById` or a second media source still playing. Both are now guarded:
- The page remembers the video each `loadVideoById` asked for. 1.5 s later, if the player holds another video, it
  sends the load again (up to six times); an old video reporting PLAYING no longer cancels that check. In the
  simulator, with the probe swallowing a skip's load command, the old track played on (the phone's symptom) until
  the check sent it again and the new track started 1.8 s after the tap.
- In the embed frame only one media element plays: when one starts, any other that is playing is paused. And a
  video emptied by a new load is never brought back by the background resume.
Still to confirm on the phone.

**Dragging the scrub bar didn't seek; tapping did.** Now Playing is a card with `gestureDirection: 'vertical'` and
`fullScreenGestureEnabled`, so expo-router sets `animationMatchesGesture` and react-native-screens installs its
full-screen `RNSPanGestureRecognizer`. That is a plain `UIPanGestureRecognizer`: it begins after ~10 pt of movement
in any direction and cancels the JS touches (`cancelTouchesInParent`), so the scrub bar's PanResponder was
terminated whatever `onPanResponderTerminationRequest` returned. A tap never moves 10 pt. The scrub bar now uses
Gesture Handler: a pan that activates after 1 pt (so the screen's pan fails) plus a tap, exclusive, pan first. The
fill follows the finger and the seek happens on release. Checked in the simulator on a card with Now Playing's
options: drags right and left seek to where they end, a tap seeks, and a vertical swipe elsewhere still closes
the card.

## Preloading, gaps and skim
**Preloading (FR-5.9).** `PlayerHost` keeps two players. While the app is in front and something is playing, the
second one cues and buffers the next item (playing muted, so YouTube fetches it); when the queue moves on to that
item the two swap roles and the warm one is unmuted. If it reports neither PLAYING nor BUFFERING for that item
within 1.5 s of being asked to play (a pause stops the clock), the swap is abandoned and the item loads on the other
player as before. Only the playing player owns the
lock screen: the standby one gets a `nowPlaying: null` record, drops its media-session handlers and metadata, and
never plays itself again from the background resume. Away from the app nothing is preloaded and nothing swaps (the
standby's muted play would compete for the media session and WebKit won't start it anyway); track changes load on
the playing player. `PRELOAD_NEXT_VIDEO` in `slots.ts` turns it off.

Measured in the simulator, from the tap to the page's `playing` / to the app's PLAYING:

| | Next track | Next record |
|---|---|---|
| Preloading on | 60–77 ms / 332–349 ms (also after a return from the background) | 13 ms / 284 ms |
| Preloading off | 454 ms / 600 ms | 282 ms / 367 ms |

The fallback was checked by making the warm player ignore its start: the track played on the other player 1.86 s
after the tap. In the background (80 s, a track ending on its own) there was no swap, the next track loaded on the
playing player in 0.4 s, and the lock screen stayed with it; back in front the standby warmed the following track
and the next swap worked.

**Gaps in the background (FR-5.11).** A video that errors is skipped at once, in front or away. A video that never
reaches PLAYING is skipped after 15 s in front. Away with "Play in background" on, it is skipped after 5 s if the
player hasn't reported any state for it since the load began; once the player has answered (unstarted, buffering,
cued), or for a track that already played and is buffering again, the wait stays 15 s. The wait counts from when
loading began, so leaving or coming back mid-load keeps the time spent. The timers are React Native's, which keep
firing in the background while the app is alive (seen in every run: RN logs every 5 s while away).

Why the condition, and not a flat 5 s: after about 30 s away (home screen or locked), whenever the playing video
stops for a track change, the simulator throttles the page: its timers stretch to 3–7 s and a playable video takes
2–9 s to reach PLAYING. With a flat 5 s, two playable tracks in a row were skipped, and with the screen locked the
queue ran to its end. With the condition, the same runs played every track (5.3 s and 9.2 s starts under lock), while
a test video whose load never reached the player was skipped 5.2 s after the previous track ended and an
unplayable one 0.2 s after that: about 6 s of silence in all.

The throttling is the simulator's; whether the phone throttles the same way is on the checklist. If it does and the
gaps get long, the next measure would be a silent looping `<audio>` element in the page during track changes while
hidden, so the media session and audio session stay active between videos. Not built.

**Skim** works with the screen locked and on the home screen without changes: the 1 s position poll and the
advance run on React Native timers, and the seek to the start point goes to the page like any other command. Under
lock: A1 → A2 → B1 (a 19 s video that ended before its skim time) → C1, each starting at its skim point, every
~20 s.

## Skip robustness
The owner once couldn't skip at all, and it never reproduced, so every path that moves the queue was checked for
races. The fix is structural: every load has a token (the reducer's `startCount`, never reused), the page tags each
player state change and error with its video (`digger:state:<code>:<id>`), events about another video are dropped,
and whatever is dispatched for a load goes through `forLoad`, which the reducer ignores once that load is over
(`sequencing.ts`). The reducer stays the one place that decides the current item.

The tag is the video the embed reports, and only that. From `loadVideoById` until the embed reports the new video the
API's video data is empty (simulator: `getVideoData().video_id` went from the old id to nothing at the call), and the
embed's events arrive in order, so an event in that gap is about the video before: it is tagged with that one, never
with the one asked for (`playerPageScript.ts`).

| Case | Real bug? | Now |
|---|---|---|
| ENDED of the skipped track arriving after Next / skim / lock-screen Next / stall skip | Yes: moved on twice | Dropped by video; an ENDED only counts after PLAYING in the same load |
| Error of the skipped track arriving after a skip | Yes: removed the new track and marked it "no audio" | Dropped by video; only the video that failed is flagged |
| Stale PLAYING of the old video | Yes, minor: cleared the spinner early, counted as played | Dropped by video |
| Position read in flight across a skip | Yes: skim saw the old track's time and could skip the new one | Reads tied to the token, one at a time |
| Page never answers a read (player not ready, throttled) | Yes: lock-screen Previous waited for good | Reads give up after 2 s |
| Stall timer / skim timer of an earlier load | No (already keyed), now by token as well | `forLoad` |
| "Skip that didn't take" retry in the page | No: it always reloads the latest requested video, and a pause or swap cancels it | An error now stops it too |
| Rapid Next / Previous / Queue taps while loading | No: each tap applies to the item current at that moment | Simulator: three Nexts within 200 ms landed three items on, one track sounding |
| Auto-advance (ENDED) racing a manual Next | Yes when the tap landed first (see first row) | If the ENDED lands first, the tap skips the next track: it counts as two skips, by design |
| Preload hand-over racing a second skip | Yes (second review): the 1.5 s wait was per swap, so a skip inside it could be undone and the new track restarted on the other player | The second skip is a plain load on the player that took over and ends the wait |
| Rows appended after Play, when another queue has started | Yes: another seller's rows were appended | Appends name their queue |
| Queue ran out before the rest of the rows arrived | Yes: Next stopped playback for good, which looks like a failed skip | Carries on with the first row that arrives |
| Next on the last item | Not a bug: playback stops on the last item; Play resumes it, Next does nothing more | Unchanged; there is no end-of-queue cue in the UI |
| Every video failing | No loop: errors remove items until the queue is empty | Unchanged |
| Every video never starting | Yes with repeat on: skipped round forever | Pauses after three in a row without a start, in any queue (three dead in a row points at the connection); a skip by the user starts the count again |
| Play after pausing a load | Yes: the stall wait kept counting while paused and skipped at once | Fresh wait on Play |
| Controls while loading | Not disabled, on purpose: skipping a slow track is the point | Unchanged |
| Background script's re-play during a skip | No: a new video empties the element, which clears the pending re-play | Unchanged |
| Returning from the background mid-skip | No: the queue only takes the player's paused state when it isn't loading | Unchanged |

The sequencing tests script each race with fake timers and fail without the guards. Lock-screen buttons can't be
pressed in the simulator; they take the same path as the in-app buttons.

### Second review
A read-only review of the branch found eight more. Each was checked against the code and, where it could be, made
to fail in a test first.

| Finding | Real bug? | Now |
|---|---|---|
| A late error of A after `loadVideoById(B)` was tagged with the video asked for, so it removed B | Yes: page tests got B for A's error and ENDED, and C for A's error after A → B → C | Tagged with the video the embed held (above); a late error of A no longer stops B's retry either |
| Pause then Play before the PAUSED report arrives: the report paused again and the Play was lost | Yes: reproduced in the simulator with reports held back 400 ms | Each Play / Pause is an intent for 3 s; a report against an intent not yet answered is taken as stale. Away, a stale PLAYING after a lock-screen pause doesn't restart either |
| Hand-over wait: per swap not per load, other players' and videos' starts counted, gave up while paused | Yes | `HandOverWatch`: only the player that took over and its video count; a skip on it ends the wait; a pause stops the clock and Play starts a full window. Simulator, with the take-over's start dropped: a second skip 1.3 s after the swap played on that player with no restart; a pause right after the swap stayed put for 10 s and Play then started it |
| The standby player may never learn it is standby | No: the role rides on the volume prop, which alternates between the record and the standby value on every change of role, and the library posts nothing before the player is ready and posts it again then, so the embed exists. Logs show the standby page dropping the lock screen at start and after every swap | Unchanged |
| The dead-video count survived a skip by the user, and paused without repeat | The first, yes; the pause applies to any queue on purpose | Reset on a skip by the user |
| Starting the same video again: if YouTube reports nothing after `seekTo(0)`, a spinner, then a stall skip | Possible, not seen: in the simulator YouTube reported BUFFERING then PLAYING after the seek, but nothing promises it | A restart from PLAYING counts as started at once; from any other state the wait is as before |
| Lock-screen Previous waits up to 2 s for the position, then could undo a Next made meanwhile | Yes | Dropped if the track changed while waiting |
| No tests for the hand-over or for the two above | Yes | Page-script, hand-over and intent tests |

## Shipping it
**Expo Go (now):** nothing beyond this branch. Publish with EAS Update as usual; runtime version policy is
`sdkVersion`, so the update reaches Expo Go on SDK 58.

**Check on the phone** (the simulator can't show these):
1. Play, lock the phone: audio carries on, and is still playing after a few minutes and across a track change.
2. Play, switch to another app: same.
3. Lock screen and Control Center: play / pause, next and previous work, and the app shows the right track on return.
   Previous / Next show and keep playing for 10–15 minutes (confirmed).
4. In the app after time in the background: Next track, Next record, Previous and a Queue row each change the
   audible track; dragging the scrub bar seeks.
5. A call or Siri pauses it, and it doesn't restart by itself afterwards.
6. Settings → "Play in background" off: it pauses on the way out and resumes on return.
7. Opening the app after a long time away shows the right track, position and play state.
8. Locked, across a few track changes: how long the silence between tracks is (the simulator throttles the page
   after ~30 s away; see "Gaps in the background"), and that skim keeps moving.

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
