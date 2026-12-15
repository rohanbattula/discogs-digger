/**
 * Background playback for the YouTube web player (docs/background-playback.md).
 *
 * Injected at document start into every frame of the player's WKWebView;
 * it acts in the top page and in YouTube's embed frame, where the <video>
 * lives. Three things stop audio when the app leaves the foreground, and
 * this answers each:
 *
 * 1. The page becomes hidden and YouTube's player reacts by unloading the
 *    video. The page is made to look visible at all times, and
 *    visibilitychange / pagehide never reach YouTube's listeners.
 * 2. WebKit on iOS pauses any playing video when the app goes to the
 *    background or the screen locks. When a pause that no script asked for
 *    comes within a few seconds of the page really going hidden, the video
 *    is played again. A pause the app asks for (it sends one on the way
 *    out when background play is off) holds it: the top page passes it on
 *    to the embed frame. Pauses at other times (a call, Siri, another
 *    app's audio) are left alone.
 * 3. Lock screen and Control Center next / previous are claimed from
 *    YouTube (which clears them) and passed to the app.
 *
 * Messages to the app ride on the player's quality-change event:
 * react-native-youtube-iframe hands its data to onPlaybackQualityChange
 * untouched, and lets no other handler see the page's messages.
 */
export const BACKGROUND_SCRIPT = `(function () {
  if (window.__diggerBackground) return;
  window.__diggerBackground = true;
  var embed = /(^|\\.)youtube(-nocookie)?\\.com$/.test(location.hostname);
  if (!embed && window !== window.top) return;

  var proto = Document.prototype;
  var hiddenProp = Object.getOwnPropertyDescriptor(proto, 'hidden');
  if (!hiddenProp || !hiddenProp.get) return;
  var reallyHidden = function () { return hiddenProp.get.call(document); };
  try {
    Object.defineProperty(proto, 'hidden', { configurable: true, get: function () { return false; } });
    Object.defineProperty(proto, 'visibilityState', { configurable: true, get: function () { return 'visible'; } });
  } catch (e) {}
  var hiddenAt = 0;
  ['visibilitychange', 'webkitvisibilitychange', 'pagehide'].forEach(function (type) {
    window.addEventListener(type, function (e) {
      if (type !== 'pagehide' && reallyHidden()) {
        hiddenAt = Date.now();
        resume();
      }
      e.stopImmediatePropagation();
    }, true);
  });
  if (!embed) {
    // A pause from the app holds the embed frame's restart (below).
    window.addEventListener('message', function (e) {
      if (typeof e.data !== 'string' || e.data.indexOf('"eventName":"pauseVideo"') < 0) return;
      var frame = document.querySelector('iframe');
      if (frame && frame.contentWindow) frame.contentWindow.postMessage('digger:hold', '*');
    }, true);
    return;
  }

  function tell(command) {
    try {
      window.webkit.messageHandlers.ReactNativeWebView.postMessage(
        JSON.stringify({ eventType: 'playerQualityChange', data: 'digger:' + command }));
    } catch (e) {}
  }

  var media = HTMLMediaElement.prototype;
  var pause = media.pause, play = media.play;
  var scriptPausedAt = 0, heldAt = 0, stopped = null;
  media.pause = function () {
    scriptPausedAt = Date.now();
    return pause.apply(this, arguments);
  };
  window.addEventListener('message', function (e) {
    if (e.data !== 'digger:hold') return;
    heldAt = Date.now();
    e.stopImmediatePropagation();
  }, true);
  document.addEventListener('pause', function (e) {
    var now = Date.now();
    if (now - scriptPausedAt < 250) return;
    stopped = { video: e.target, at: now };
    [500, 1000, 2000, 4000].forEach(function (ms) { setTimeout(resume, ms); });
  }, true);
  function resume() {
    var s = stopped;
    if (!s || !s.video.paused || s.video.ended || !reallyHidden()) return;
    if (Math.abs(s.at - hiddenAt) > 3000) return;
    if (heldAt > s.at - 1000 || scriptPausedAt > s.at) { stopped = null; return; }
    var r = play.call(s.video);
    if (r && r.catch) r.catch(function () {});
  }

  var session = navigator.mediaSession;
  function claim() {
    if (!session) return;
    try {
      session.setActionHandler('nexttrack', function () { tell('next'); });
      session.setActionHandler('previoustrack', function () { tell('previous'); });
    } catch (e) {}
  }
  document.addEventListener('playing', function () {
    setTimeout(claim, 100);
    setTimeout(claim, 1500);
  }, true);
})(); true;`;

export type PageCommand = 'next' | 'previous';

/** The command a quality-change message carries, or null for a real quality change. */
export function parsePageCommand(data: unknown): PageCommand | null {
  if (data === 'digger:next') return 'next';
  if (data === 'digger:previous') return 'previous';
  return null;
}
