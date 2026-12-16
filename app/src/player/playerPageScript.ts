/**
 * Runs in the player page. It carries out play, pause and mute from the app,
 * which the hosted page ignores (see the message listener).
 *
 * Some WebKit setups (the iOS simulator) refuse a script-driven start with
 * sound: the YouTube player stays cued with its own play button showing. A
 * muted start is allowed, and unmuting a video that is already playing keeps
 * it playing. This runs in the player page and only steps in when an audible
 * start is refused: if the player isn't playing or buffering 1.5 s after
 * playVideo / loadVideoById, it starts again muted and unmutes on PLAYING.
 * Where audible starts work (a device) it does nothing.
 *
 * The same check makes sure a skip took: if the player still holds another
 * video 1.5 s after loadVideoById, the load is sent again. An error stops it.
 *
 * Every state change and error is also reported with the video it is about
 * (`digger:state:<code>:<id>`, `digger:error:<code>:<id>`), so the app can
 * drop what an earlier video says after a skip (sequencing.ts). The API's
 * video data is empty from loadVideoById until the embed reports the new
 * video, and the embed's events arrive in order, so an event in that gap is
 * about the video before: it is tagged with that one, not the one asked for.
 */
export const PLAYER_PAGE_SCRIPT = `(function () {
  // pending: unmute once PLAYING; guarded: a muted restart is under way.
  var wantSound = true, pending = false, guarded = false, listening = false, timer = null;
  // The player swaps in its own methods once ready, so wrap again whenever that happens.
  function wrap(p, name, make) {
    var orig = p[name];
    if (typeof orig !== 'function' || orig.digger) return;
    var fn = make(orig.bind(p));
    fn.digger = true;
    fn.raw = orig.bind(p);
    p[name] = fn;
  }
  function raw(p, name) { return p[name].raw || p[name]; }
  function tell(m) {
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify({ eventType: 'playerQualityChange', data: 'digger:' + m }));
    } catch (e) {}
  }
  // wanted: the video last asked for; before: the one the embed held then.
  var tries = 0, wanted = null, before = null;
  function loaded(p) {
    try {
      var d = p.getVideoData && p.getVideoData();
      if (d && d.video_id) return d.video_id;
      var m = /[?&]v=([^&#]+)/.exec(p.getVideoUrl());
      return m ? m[1] : null;
    } catch (e) { return null; }
  }
  function about(p) { return loaded(p) || before || wanted || ''; }
  function watch(again) {
    if (!again) tries = 0;
    clearTimeout(timer);
    timer = setTimeout(function () {
      var p = window.player, st = p.getPlayerState();
      if (wanted && loaded(p) !== wanted) {
        raw(p, 'loadVideoById')({ videoId: wanted });
        tries++; if (tries < 6) watch(true);
        return;
      }
      if (st === 1 || st === 3) return;
      if (wantSound) { raw(p, 'mute')(); pending = true; guarded = true; }
      raw(p, 'playVideo')();
      tries++; if (tries < 6) watch(true);
    }, 1500);
  }
  function patch(p) {
    wrap(p, 'mute', function (o) { return function () { wantSound = false; pending = guarded = false; o(); }; });
    wrap(p, 'unMute', function (o) {
      return function () {
        wantSound = true;
        // A muted restart unmutes itself once playing.
        if (guarded && p.getPlayerState() !== 1) return;
        // Not playing yet (a preloaded player taking over): unmute now, and
        // again once it plays in case this one doesn't stick.
        pending = p.getPlayerState() !== 1;
        o();
      };
    });
    wrap(p, 'loadVideoById', function (o) {
      return function (a) {
        before = loaded(p) || before;
        wanted = a && typeof a === 'object' ? a.videoId : a;
        o(a);
        watch();
      };
    });
    wrap(p, 'cueVideoById', function (o) {
      return function (a) { before = loaded(p) || before; wanted = null; clearTimeout(timer); o(a); };
    });
    wrap(p, 'pauseVideo', function (o) { return function () { clearTimeout(timer); o(); }; });
    if (!listening) {
      listening = true;
      p.addEventListener('onStateChange', function (e) {
        tell('state:' + e.data + ':' + about(p));
        // The old video may still report PLAYING while the new one loads.
        if (e.data === 1 && (!wanted || loaded(p) === wanted)) clearTimeout(timer);
        if (e.data === 1 && pending && wantSound) {
          pending = guarded = false;
          // Unmuting in the same breath as the first PLAYING is ignored: retry until it sticks.
          var n = 0;
          var unmute = function () {
            if (!wantSound || !p.isMuted() || n++ > 8) return;
            raw(p, 'unMute')();
            setTimeout(unmute, 400);
          };
          setTimeout(unmute, 300);
        }
      });
      p.addEventListener('onError', function (e) {
        var id = about(p);
        // The video asked for can't play: stop sending it again.
        if (id === wanted) clearTimeout(timer);
        tell('error:' + e.data + ':' + id);
      });
    }
  }
  function hasVideo(p) {
    try {
      var d = p.getVideoData && p.getVideoData();
      if (d) return !!d.video_id;
      return /[?&]v=/.test(p.getVideoUrl());
    } catch (e) { return false; }
  }
  // Play, pause and mute from the app arrive as JSON messages ({eventName}),
  // which the hosted player page doesn't understand (it only matches bare
  // strings), so they are carried out here. A play before any video is
  // loaded is left to loadVideoById: the player reports it as an error.
  window.addEventListener('message', function (e) {
    if (typeof e.data !== 'string' || e.data.indexOf('"eventName"') < 0) return;
    var name, p = window.player;
    try { name = JSON.parse(e.data).eventName; } catch (err) { return; }
    if (!p || typeof p.playVideo !== 'function') return;
    patch(p);
    if (name === 'playVideo') { if (hasVideo(p)) p.playVideo(); watch(); }
    else if (name === 'pauseVideo') p.pauseVideo();
    else if (name === 'muteVideo') p.mute();
    else if (name === 'unMuteVideo') p.unMute();
  }, true);
  setInterval(function () { var p = window.player; if (p && p.getPlayerState && p.mute) patch(p); }, 100);
})(); true;`;
