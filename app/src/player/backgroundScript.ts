import type { QueueItem } from '../model/types';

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
 * 3. The lock screen and Control Center show whatever the embed frame's
 *    media session offers. YouTube offers 10 s skips and clears next and
 *    previous, and sets its own title, every time its state changes. Once
 *    playback starts, the script owns those actions: next and previous go
 *    to the queue, the skips are removed, and play / pause run YouTube's
 *    own handlers and tell the queue. The record's title, artist, release
 *    and cover replace YouTube's. With two players (preloading), only the
 *    playing one owns them: the app marks the other as standby, and that
 *    one clears its actions, ignores YouTube's and never resumes.
 *
 * Messages to the app ride on the player's quality-change event:
 * react-native-youtube-iframe hands its data to onPlaybackQualityChange
 * untouched, and lets no other handler see the page's messages. Data from
 * the app rides on its volume message (see nowPlayingVolume).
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
    // Pass the app's pauses and the record shown on the lock screen to the embed frame.
    var toEmbed = function (data) {
      var frame = document.querySelector('iframe');
      if (frame && frame.contentWindow) frame.contentWindow.postMessage(data, '*');
    };
    window.addEventListener('message', function (e) {
      if (typeof e.data !== 'string') return;
      if (e.data.indexOf('"eventName":"pauseVideo"') >= 0) toEmbed('digger:hold');
      if (e.data.indexOf('"diggerNowPlaying"') < 0) return;
      e.stopImmediatePropagation();
      try { toEmbed({ digger: 'nowPlaying', data: JSON.parse(e.data).meta.volume.diggerNowPlaying }); } catch (err) {}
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
  // The preloading player is standby until the app makes it the playing one.
  var scriptPausedAt = 0, heldAt = 0, stopped = null, standby = false;
  media.pause = function () {
    scriptPausedAt = Date.now();
    return pause.apply(this, arguments);
  };
  document.addEventListener('pause', function (e) {
    var now = Date.now();
    if (now - scriptPausedAt < 250) return;
    stopped = { video: e.target, at: now };
    [500, 1000, 2000, 4000].forEach(function (ms) { setTimeout(resume, ms); });
  }, true);
  // A new video empties the element: what was stopped before isn't brought back.
  document.addEventListener('emptied', function (e) {
    if (stopped && stopped.video === e.target) stopped = null;
  }, true);
  // Only one video sounds: whatever else is still playing stops when one starts.
  document.addEventListener('playing', function (e) {
    document.querySelectorAll('video, audio').forEach(function (m) {
      if (m !== e.target && !m.paused) m.pause();
    });
  }, true);
  function resume() {
    var s = stopped;
    if (!s || standby || !s.video.paused || s.video.ended || !reallyHidden()) return;
    if (Math.abs(s.at - hiddenAt) > 3000) return;
    if (heldAt > s.at - 1000 || scriptPausedAt > s.at) { stopped = null; return; }
    var r = play.call(s.video);
    if (r && r.catch) r.catch(function () {});
  }

  var session = navigator.mediaSession;
  var MS = window.MediaSession && MediaSession.prototype;
  var setHandler = MS && MS.setActionHandler;
  var metaProp = MS && Object.getOwnPropertyDescriptor(MS, 'metadata');
  var theirs = {}, owned = false, nowPlaying = null;
  var mine = {
    play: function (d) {
      if (theirs.play) theirs.play(d);
      tell('play');
    },
    pause: function (d) {
      if (theirs.pause) theirs.pause(d);
      tell('pause');
    },
    previoustrack: function () { tell('previous'); },
    nexttrack: function () { tell('next'); },
    seekbackward: null,
    seekforward: null,
  };
  function own() {
    if (!session || !setHandler) return;
    owned = true;
    Object.keys(mine).forEach(function (action) {
      try { setHandler.call(session, action, mine[action]); } catch (e) {}
    });
    showNowPlaying();
  }
  // A standby player leaves the lock screen to the playing one.
  function release() {
    if (!session || !setHandler) return;
    owned = false;
    Object.keys(mine).forEach(function (action) {
      try { setHandler.call(session, action, null); } catch (e) {}
    });
    try { if (metaProp && metaProp.set) metaProp.set.call(session, null); } catch (e) {}
  }
  function playingNow() {
    return [].some.call(document.querySelectorAll('video, audio'), function (m) { return !m.paused; });
  }
  function showNowPlaying() {
    if (!owned || !nowPlaying || !metaProp || !metaProp.set) return;
    try { metaProp.set.call(session, new MediaMetadata(nowPlaying)); } catch (e) {}
  }
  if (session && setHandler) {
    // YouTube sets these again on every state change; once owned, its calls are only remembered.
    MS.setActionHandler = function (action, handler) {
      if (this === session && Object.prototype.hasOwnProperty.call(mine, action)) {
        theirs[action] = handler;
        if (owned || standby) return;
      }
      return setHandler.apply(this, arguments);
    };
    if (metaProp && metaProp.set) {
      Object.defineProperty(MS, 'metadata', {
        configurable: true,
        enumerable: metaProp.enumerable,
        get: metaProp.get,
        set: function (value) {
          if (this === session && (standby || (owned && nowPlaying))) return;
          metaProp.set.call(this, value);
        },
      });
    }
    // Only once playing: taking the actions over before any media exists lost the lock screen card.
    document.addEventListener('playing', function () { if (!owned && !standby) own(); }, true);
  }

  window.addEventListener('message', function (e) {
    if (e.data === 'digger:hold') heldAt = Date.now();
    else if (e.data && e.data.digger === 'nowPlaying') {
      // A record makes this the playing player; none makes it the standby.
      nowPlaying = e.data.data || null;
      standby = !nowPlaying;
      if (standby) release();
      else if (owned) showNowPlaying();
      else if (playingNow()) own();
    } else return;
    e.stopImmediatePropagation();
  }, true);
})(); true;`;

export type PageCommand = 'next' | 'previous' | 'play' | 'pause';

const COMMANDS: Record<string, PageCommand> = {
  'digger:next': 'next',
  'digger:previous': 'previous',
  'digger:play': 'play',
  'digger:pause': 'pause',
};

/** The command a quality-change message carries, or null for a real quality change. */
export function parsePageCommand(data: unknown): PageCommand | null {
  return typeof data === 'string' ? (COMMANDS[data] ?? null) : null;
}

/** What the lock screen and Control Center show for a queue item. */
export interface NowPlaying {
  title: string;
  artist: string;
  album: string;
  artwork: { src: string }[];
}

export function nowPlayingOf(item: QueueItem): NowPlaying {
  return {
    title: item.video.title || item.title,
    artist: item.artist,
    album: item.title,
    artwork: item.thumb ? [{ src: item.thumb }] : [],
  };
}

/**
 * react-native-youtube-iframe offers no way to send the page anything but
 * its own commands. Its volume prop is posted to the page as JSON
 * ({eventName: 'setVolume', meta: {volume}}) whenever it changes, and the
 * page ignores setVolume, so the record to show rides there and the page
 * script picks it out. The player's volume itself is never changed.
 */
export function nowPlayingVolume(item: QueueItem | null): number | undefined {
  if (!item) return undefined;
  return { diggerNowPlaying: nowPlayingOf(item) } as unknown as number;
}

/** Sent the same way to the preloading player: it stays off the lock screen. */
export const STANDBY_VOLUME = { diggerNowPlaying: null } as unknown as number;
