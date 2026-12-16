import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  createContext,
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { PLAYER_STATES, type YoutubeIframeRef } from 'react-native-youtube-iframe';

import { perf } from '../perf/perf';
import {
  CurrentKeyContext,
  CurrentListingIdContext,
  HasCurrentContext,
  noopTriage,
  PlayerActionsContext,
  PreloadedContext,
  PlayerStateContext,
  TriageContext,
  VideoFrameContext,
  type PlayerActions,
  type PlayerContextState,
  type PlayerEvents,
  type TriageHandlers,
  type VideoFrame,
} from './contexts';
import type { PageCommand } from './backgroundScript';
import { listingToQueueItems, previousAction, skimStartSeconds, stallWait } from './queue';
import { initialPlayerState, playerReducer, type PlayerAction } from './reducer';
import {
  initialTracker,
  onPlayerEvent,
  onRestart,
  onStall,
  trackIntent,
  trackLoad,
  type Outcome,
  type PlayerEvent,
} from './sequencing';
import { useAppActive } from './useAppActive';

const KEEP_AWAKE_TAG = 'digger-player';
const PREFETCH_AHEAD = 2;
const TAP_MARK = 'tap-to-audio';
/** After a seek, a reported time far from the target is believed only after this long. */
const SEEK_SETTLE_MS = 2000;
/** A read of the player's time that takes longer is given up (the page may not answer). */
const READ_TIMEOUT_MS = 2000;

/** The player's answer, or undefined if it doesn't come in time. */
function within<T>(p: Promise<T> | undefined, ms: number): Promise<T | undefined> {
  if (!p) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const id = setTimeout(() => resolve(undefined), ms);
    p.then(
      (v) => (clearTimeout(id), resolve(v)),
      () => (clearTimeout(id), resolve(undefined)),
    );
  });
}

/** What the persistent host (PlayerHost) needs from the provider. */
export interface PlayerInternals {
  playerRef: React.MutableRefObject<YoutubeIframeRef | null>;
  /** A state change or error of the playing player, tagged by the page with its video. */
  onPlayerEvent(event: PlayerEvent): void;
  /** The host reports which next video is buffered (null: none). */
  setPreloaded(videoId: string | null): void;
  /** Lock screen / Control Center next and previous, from the player page. */
  onPageCommand(command: PageCommand): void;
}

export const PlayerInternalsContext = createContext<PlayerInternals | null>(null);

interface Props {
  children: ReactNode;
  events?: PlayerEvents;
  triage?: TriageHandlers;
  /** Skim: start each track at this percent (Settings, wave 2). */
  skimStartPercent?: number;
  /** Skim: advance after this many seconds (Settings, wave 2). */
  skimAdvanceSeconds?: number;
  /** Settings: start every new queue with skim on. */
  skimByDefault?: boolean;
  /** Settings: keep the screen awake while playing (FR-5.6). */
  keepAwake?: boolean;
  /** Settings: keep playing when the app leaves the foreground (replaces FR-5.7's pause). */
  backgroundPlayback?: boolean;
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

function buzz() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function PlayerProvider({
  children,
  events,
  triage = noopTriage,
  skimStartPercent = 30,
  skimAdvanceSeconds = 20,
  skimByDefault = false,
  keepAwake = true,
  backgroundPlayback = false,
}: Props) {
  const [state, dispatch] = useReducer(playerReducer, initialPlayerState);
  const [frame, setFrame] = useState<VideoFrame | null>(null);
  const [preloaded, setPreloaded] = useState<string | null>(null);
  const stateRef = useLatest(state);
  const skimDefaultRef = useLatest(skimByDefault);
  const eventsRef = useLatest(events);
  const skimRef = useLatest({ start: skimStartPercent, advance: skimAdvanceSeconds });
  const backgroundRef = useLatest(backgroundPlayback);
  const appActive = useAppActive();
  const playerRef = useRef<YoutubeIframeRef | null>(null);

  const lastPosition = useRef(0);
  /** The latest seek, so a read of the player that predates it isn't believed. */
  const lastSeek = useRef<{ to: number; at: number } | null>(null);
  /** Position where the current track's skim window began. */
  const skimBase = useRef(0);
  /** The current load: what player events, timers and polls are checked against. */
  const tracker = useRef(initialTracker);
  /** A read of the player's time in flight (one at a time: the library answers all waiters with one reply). */
  const reading = useRef<Promise<number | undefined> | null>(null);
  const queueSeq = useRef(0);
  const lastVideoId = useRef<string | null>(null);
  const background = useRef<{ key: string; position: number; wasPlaying: boolean } | null>(null);
  /** What the web player last reported. */
  const playerState = useRef<PLAYER_STATES | null>(null);

  const current = state.index >= 0 ? (state.items[state.index] ?? null) : null;

  const getPosition = useCallback(async () => {
    const started = Date.now();
    const token = tracker.current.load.token;
    // The webview may be gone, suspended or not ready: then the last known time.
    if (!reading.current) {
      const read = within(playerRef.current?.getCurrentTime(), READ_TIMEOUT_MS);
      reading.current = read;
      void read.finally(() => {
        if (reading.current === read) reading.current = null;
      });
    }
    let t = await reading.current;
    // The answer is about the video that was loaded when it was asked.
    if (tracker.current.load.token !== token) t = undefined;
    const now = Date.now();
    const sk = lastSeek.current;
    if (sk && now - sk.at < SEEK_SETTLE_MS) {
      // Just sought: the player may still report the old time (or the read
      // began before the seek). Until it catches up, count on from the target.
      const s = stateRef.current;
      const est = sk.to + (s.playing && !s.loading ? (now - sk.at) / 1000 : 0);
      const read = typeof t === 'number' && Number.isFinite(t) ? t : null;
      if (sk.at > started || read === null || Math.abs(read - est) > 1.5) {
        lastPosition.current = est;
        return est;
      }
      lastSeek.current = null;
    }
    if (typeof t === 'number' && Number.isFinite(t)) lastPosition.current = t;
    return lastPosition.current;
  }, [stateRef]);

  const getDuration = useCallback(async () => (await within(playerRef.current?.getDuration(), READ_TIMEOUT_MS)) ?? 0, []);

  // A new load: reset per-track bookkeeping. Before paint, so events that
  // arrive after this commit are checked against the new load.
  const currentKey = current?.key ?? null;
  useLayoutEffect(() => {
    const next = trackLoad(tracker.current, state, Date.now());
    if (next.load !== tracker.current.load) {
      lastPosition.current = 0;
      lastSeek.current = null;
      skimBase.current = 0;
      reading.current = null;
    }
    tracker.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.startCount, state.queue]);
  // What the app last asked the player for, so its older reports don't undo it.
  useLayoutEffect(() => {
    tracker.current = trackIntent(tracker.current, state.playing, Date.now());
  }, [state.playing]);
  const run = useCallback((actions: PlayerAction[]) => actions.forEach(dispatch), []);

  // A video that never starts (blocked, removed, webview stuck) is skipped
  // after a while rather than spinning for good. The wait counts from when
  // loading (with play on) began, so leaving or coming back mid-load keeps
  // the time spent, while Play after a pause gives a fresh wait.
  const loadingSince = useRef(0);
  useEffect(() => {
    if (state.loading && state.playing) loadingSince.current = Date.now();
  }, [state.loading, state.playing, state.startCount]);
  useEffect(() => {
    if (!state.playing || !state.loading || !currentKey) return;
    const token = state.startCount;
    let id: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const s = stateRef.current;
      const l = tracker.current.load;
      if (!s.playing || !s.loading || l.token !== token) return;
      const wait = stallWait({
        away: !appActive && backgroundPlayback,
        started: l.started,
        answered: l.answered,
        loadingForMs: Date.now() - loadingSince.current,
      });
      // Checked again when the short wait ends: the player may have answered since.
      if (wait > 0) id = setTimeout(check, wait);
      else {
        const r = onStall(tracker.current);
        tracker.current = r.tracker;
        if (r.skipped) eventsRef.current?.onSkipped?.('unavailable');
        run(r.actions);
      }
    };
    check();
    return () => clearTimeout(id);
  }, [
    state.playing,
    state.loading,
    state.startCount,
    currentKey,
    appActive,
    backgroundPlayback,
    stateRef,
    eventsRef,
    run,
  ]);

  // FR-5.6: awake only while playing.
  useEffect(() => {
    if (state.playing && keepAwake) activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    else deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
  }, [state.playing, keepAwake]);
  useEffect(() => () => void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {}), []);

  // FR-5.9: artwork of the next items is already cached when they start.
  useEffect(() => {
    if (state.index < 0) return;
    const urls = state.items
      .slice(state.index + 1, state.index + 1 + PREFETCH_AHEAD * 4)
      .map((i) => i.thumb)
      .filter((u): u is string => !!u);
    const unique = [...new Set(urls)].slice(0, PREFETCH_AHEAD);
    if (unique.length > 0) Image.prefetch(unique).catch(() => {});
  }, [state.index, state.items]);

  /**
   * With background play on, the player's own pauses and starts while the
   * app is away (iOS pausing it on the way out, the lock screen) don't
   * steer the queue; on return the queue takes the player's word.
   */
  const matchPlayer = useCallback(() => {
    const s = stateRef.current;
    const st = playerState.current;
    if (s.playing && !s.loading && st === PLAYER_STATES.PAUSED) dispatch({ type: 'pause' });
    else if (!s.playing && st === PLAYER_STATES.PLAYING) dispatch({ type: 'play' });
  }, [stateRef]);

  // FR-5.7: pause in the background, resume where we were (unless background play is on).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const s = stateRef.current;
      const cur = s.index >= 0 ? s.items[s.index] : undefined;
      if (backgroundRef.current) {
        if (next === 'active') matchPlayer();
        return;
      }
      if (next !== 'active') {
        if (background.current || !cur) return;
        background.current = { key: cur.key, position: lastPosition.current, wasPlaying: s.playing };
        const saved = background.current;
        void getPosition().then((p) => {
          if (background.current === saved) saved.position = p;
        });
        if (s.playing) dispatch({ type: 'pause' });
      } else if (background.current) {
        const saved = background.current;
        background.current = null;
        const now = stateRef.current;
        if (now.items[now.index]?.key !== saved.key) return;
        if (saved.position > 0) playerRef.current?.seekTo(saved.position, true);
        if (saved.wasPlaying) dispatch({ type: 'play' });
      }
    });
    return () => sub.remove();
  }, [getPosition, matchPlayer, stateRef, backgroundRef]);

  // Skim: move on once the window has elapsed.
  useEffect(() => {
    if (!state.skim || !state.playing || state.loading) return;
    const token = state.startCount;
    const id = setInterval(async () => {
      const p = await getPosition();
      // A read that comes back after a skip is about the track before it.
      if (tracker.current.load.token !== token) return;
      if (p - skimBase.current >= skimRef.current.advance) dispatch({ type: 'forLoad', load: token, action: { type: 'next' } });
    }, 1000);
    return () => clearInterval(id);
  }, [state.skim, state.playing, state.loading, state.startCount, getPosition, skimRef]);

  const applySkim = useCallback(
    async (token: number) => {
      const duration = await getDuration();
      if (tracker.current.load.token !== token) return;
      const start = skimStartSeconds(duration, skimRef.current.start);
      skimBase.current = start;
      if (start > 0) {
        playerRef.current?.seekTo(start, true);
        lastPosition.current = start;
      }
    },
    [getDuration, skimRef],
  );

  /** Carries out what sequencing decided about an event of the current load. */
  const applyOutcome = useCallback(
    (r: Outcome) => {
      if (!r.accepted) return;
      tracker.current = r.tracker;
      const l = r.tracker.load;
      const s = stateRef.current;
      if (r.firstPlay) {
        perf.measure('Tap to audio', TAP_MARK);
        const cur = s.items.find((i) => i.key === l.key);
        if (cur) eventsRef.current?.onPlayed?.(cur.listingId, cur.video.id);
        if (s.skim) void applySkim(l.token);
      }
      if (r.unplayable) {
        // FR-5.8: skip it, tell the owner of the data, tell the toast.
        const cur = s.items.find((i) => i.key === l.key);
        if (cur) eventsRef.current?.onUnplayable?.(cur.listingId, cur.video.id);
        eventsRef.current?.onSkipped?.('unavailable');
      }
      run(r.actions);
    },
    [applySkim, eventsRef, stateRef, run],
  );

  // A new start of the same video (jump to the current item, a record
  // repeated back to back, previous within 3 s) doesn't change videoId, so
  // the player wouldn't restart on its own.
  useEffect(() => {
    const id = current?.video.id ?? null;
    if (id !== null && id === lastVideoId.current) {
      playerRef.current?.seekTo(0, true);
      lastPosition.current = 0;
      skimBase.current = 0;
      applyOutcome(onRestart(tracker.current, playerState.current));
    }
    lastVideoId.current = id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.startCount]);

  const goPrevious = useCallback(() => {
    // From the last polled time: asking the web player first made a tap wait on it.
    const r = previousAction(stateRef.current.index, lastPosition.current);
    if (r.type === 'restart') {
      playerRef.current?.seekTo(0, true);
      lastPosition.current = 0;
      lastSeek.current = { to: 0, at: Date.now() };
      skimBase.current = 0;
      dispatch({ type: 'play' });
    } else dispatch({ type: 'goto', index: r.index });
  }, [stateRef]);

  const internals = useMemo<PlayerInternals>(
    () => ({
      playerRef,
      onPlayerEvent(event) {
        const r = onPlayerEvent(tracker.current, event, {
          s: stateRef.current,
          away: backgroundRef.current && AppState.currentState !== 'active',
          held: background.current !== null,
          now: Date.now(),
        });
        if (r.accepted && event.type === 'state') playerState.current = event.state;
        applyOutcome(r);
      },
      setPreloaded,
      onPageCommand(command) {
        // From the lock screen or Control Center (backgroundScript).
        if (command === 'play' || command === 'pause') {
          if (stateRef.current.index >= 0) dispatch({ type: command });
        } else if (command === 'next') dispatch({ type: 'next' });
        else {
          // The time is only polled while the app is in front: read it first.
          // The press is about the track it was made on: if that one is gone
          // by the time the read comes back, it is dropped.
          const token = tracker.current.load.token;
          void getPosition().finally(() => {
            if (tracker.current.load.token === token) goPrevious();
          });
        }
      },
    }),
    [applyOutcome, stateRef, backgroundRef, getPosition, goPrevious],
  );

  const actions = useMemo<PlayerActions>(() => {
    const playQueue: PlayerActions['playQueue'] = (items, options) => {
      perf.mark(TAP_MARK);
      const queue = ++queueSeq.current;
      dispatch({
        queue,
        type: 'load',
        items,
        startKey: options?.startKey,
        shuffle: options?.shuffle ?? stateRef.current.shuffle,
        skim: skimDefaultRef.current,
        source: options?.source,
      });
      return queue;
    };
    return {
      playQueue,
      appendQueue: (items, queue) => dispatch({ type: 'append', items, queue }),
      playListing: (listing) => void playQueue(listingToQueueItems(listing), { shuffle: false }),
      playVideo: (listing, videoId) =>
        void playQueue(listingToQueueItems(listing), { shuffle: false, startKey: `${listing.id}:${videoId}` }),
      play: () => dispatch({ type: 'play' }),
      pause: () => dispatch({ type: 'pause' }),
      toggle: () => dispatch({ type: stateRef.current.playing ? 'pause' : 'play' }),
      next: () => {
        buzz();
        perf.mark(TAP_MARK);
        dispatch({ type: 'next' });
      },
      nextRelease: () => {
        buzz();
        perf.mark(TAP_MARK);
        dispatch({ type: 'nextRelease' });
      },
      previous: () => {
        buzz();
        goPrevious();
      },
      seek: (seconds) => {
        playerRef.current?.seekTo(seconds, true);
        lastPosition.current = seconds;
        lastSeek.current = { to: seconds, at: Date.now() };
        skimBase.current = seconds;
      },
      jumpTo: (key) => {
        perf.mark(TAP_MARK);
        dispatch({ type: 'jump', key });
      },
      remove: (key) => dispatch({ type: 'remove', key }),
      setShuffle: (on) => dispatch({ type: 'shuffle', on }),
      setSkim: (on) => {
        dispatch({ type: 'skim', on });
        if (on) void getPosition().then((p) => (skimBase.current = p));
      },
      setRepeat: (on) => dispatch({ type: 'repeat', on }),
      removeRelease: (releaseId) => dispatch({ type: 'removeRelease', releaseId }),
      removeListing: (listingId) => dispatch({ type: 'removeListing', listingId }),
      moveRecord: (from, to) => dispatch({ type: 'moveRecord', from, to }),
      setVideoMode: (on) => dispatch({ type: 'videoMode', on }),
      setVideoFrame: setFrame,
      stop: () => dispatch({ type: 'clear' }),
      getPosition,
      getDuration,
    };
  }, [getDuration, getPosition, goPrevious, stateRef, skimDefaultRef]);

  const value = useMemo<PlayerContextState>(
    () => ({ ...state, current, skimStartPercent, skimAdvanceSeconds }),
    [state, current, skimStartPercent, skimAdvanceSeconds],
  );

  return (
    <PlayerActionsContext.Provider value={actions}>
      <PlayerStateContext.Provider value={value}>
        <PlayerInternalsContext.Provider value={internals}>
          <VideoFrameContext.Provider value={frame}>
            <CurrentListingIdContext.Provider value={current?.listingId ?? null}>
              <CurrentKeyContext.Provider value={current?.key ?? null}>
                <HasCurrentContext.Provider value={current !== null}>
                  <PreloadedContext.Provider value={preloaded}>
                    <TriageContext.Provider value={triage}>{children}</TriageContext.Provider>
                  </PreloadedContext.Provider>
                </HasCurrentContext.Provider>
              </CurrentKeyContext.Provider>
            </CurrentListingIdContext.Provider>
          </VideoFrameContext.Provider>
        </PlayerInternalsContext.Provider>
      </PlayerStateContext.Provider>
    </PlayerActionsContext.Provider>
  );
}
