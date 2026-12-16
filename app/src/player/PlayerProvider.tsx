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
import { initialPlayerState, playerReducer } from './reducer';
import { useAppActive } from './useAppActive';

const KEEP_AWAKE_TAG = 'digger-player';
const PREFETCH_AHEAD = 2;
const TAP_MARK = 'tap-to-audio';
/** After a seek, a reported time far from the target is believed only after this long. */
const SEEK_SETTLE_MS = 2000;

/** What the persistent host (PlayerHost) needs from the provider. */
export interface PlayerInternals {
  playerRef: React.MutableRefObject<YoutubeIframeRef | null>;
  onChangeState(state: PLAYER_STATES): void;
  onError(error: string): void;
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
  /** Key of the item whose first PLAYING has been handled. */
  const startedKey = useRef<string | null>(null);
  const lastVideoId = useRef<string | null>(null);
  const background = useRef<{ key: string; position: number; wasPlaying: boolean } | null>(null);
  /** What the web player last reported. */
  const playerState = useRef<PLAYER_STATES | null>(null);

  const current = state.index >= 0 ? (state.items[state.index] ?? null) : null;

  const getPosition = useCallback(async () => {
    const started = Date.now();
    let t: number | undefined;
    try {
      t = await playerRef.current?.getCurrentTime();
    } catch {
      // The webview may be gone or suspended; use the last known time.
    }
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

  const getDuration = useCallback(async () => {
    try {
      return (await playerRef.current?.getDuration()) ?? 0;
    } catch {
      return 0;
    }
  }, []);

  // A new start of the same video (jump to the current item, a record
  // repeated back to back, previous within 3 s) doesn't change videoId, so
  // the player wouldn't restart on its own.
  useEffect(() => {
    const id = current?.video.id ?? null;
    if (id !== null && id === lastVideoId.current) {
      playerRef.current?.seekTo(0, true);
      lastPosition.current = 0;
      skimBase.current = 0;
    }
    lastVideoId.current = id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.startCount]);

  // Reset per-track bookkeeping when the item changes.
  const currentKey = current?.key ?? null;
  useEffect(() => {
    lastPosition.current = 0;
    lastSeek.current = null;
    skimBase.current = 0;
    startedKey.current = null;
  }, [currentKey, state.startCount]);

  // A video that never starts (blocked, removed, webview stuck) is skipped
  // after a while rather than spinning for good. The wait counts from when
  // loading began, so leaving or coming back mid-load keeps the time spent.
  const loadingSince = useRef(0);
  /** When the player last reported a state: a load it answers isn't dead. */
  const lastPlayerEvent = useRef(0);
  useEffect(() => {
    if (state.loading) loadingSince.current = Date.now();
  }, [state.loading, state.startCount, currentKey]);
  useEffect(() => {
    if (!state.playing || !state.loading || !currentKey) return;
    let id: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const s = stateRef.current;
      if (!s.playing || !s.loading || s.items[s.index]?.key !== currentKey) return;
      const wait = stallWait({
        away: !appActive && backgroundPlayback,
        started: startedKey.current === currentKey,
        answered: lastPlayerEvent.current >= loadingSince.current,
        loadingForMs: Date.now() - loadingSince.current,
      });
      // Checked again when the short wait ends: the player may have answered since.
      if (wait > 0) id = setTimeout(check, wait);
      else {
        eventsRef.current?.onSkipped?.('unavailable');
        dispatch({ type: 'next' });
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
    const id = setInterval(async () => {
      const p = await getPosition();
      if (p - skimBase.current >= skimRef.current.advance) dispatch({ type: 'next' });
    }, 1000);
    return () => clearInterval(id);
  }, [state.skim, state.playing, state.loading, getPosition, skimRef]);

  const applySkim = useCallback(
    async (key: string) => {
      const duration = await getDuration();
      if (stateRef.current.items[stateRef.current.index]?.key !== key) return;
      const start = skimStartSeconds(duration, skimRef.current.start);
      skimBase.current = start;
      if (start > 0) {
        playerRef.current?.seekTo(start, true);
        lastPosition.current = start;
      }
    },
    [getDuration, stateRef, skimRef],
  );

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
      onChangeState(event) {
        const s = stateRef.current;
        const cur = s.index >= 0 ? s.items[s.index] : undefined;
        playerState.current = event;
        lastPlayerEvent.current = Date.now();
        const awayPlaying = backgroundRef.current && AppState.currentState !== 'active';
        switch (event) {
          case PLAYER_STATES.PLAYING:
            dispatch({ type: 'started' });
            // Started from the lock screen or Control Center.
            if (awayPlaying && !s.playing) dispatch({ type: 'play' });
            if (cur && startedKey.current !== cur.key) {
              startedKey.current = cur.key;
              perf.measure('Tap to audio', TAP_MARK);
              eventsRef.current?.onPlayed?.(cur.listingId, cur.video.id);
              if (s.skim) void applySkim(cur.key);
            }
            break;
          case PLAYER_STATES.PAUSED:
            // Paused from inside the video (or by iOS) while we meant to play.
            // Away with background play on, the page plays it again (backgroundScript).
            if (s.playing && !s.loading && !background.current && !awayPlaying) dispatch({ type: 'pause' });
            break;
          case PLAYER_STATES.BUFFERING:
            dispatch({ type: 'buffering' });
            break;
          case PLAYER_STATES.ENDED:
            dispatch({ type: 'next' });
            break;
          default:
            break;
        }
      },
      setPreloaded,
      onPageCommand(command) {
        // From the lock screen or Control Center (backgroundScript).
        if (command === 'play' || command === 'pause') {
          if (stateRef.current.index >= 0) dispatch({ type: command });
        } else if (command === 'next') dispatch({ type: 'next' });
        // The time is only polled while the app is in front: read it first.
        else void getPosition().finally(goPrevious);
      },
      onError() {
        const s = stateRef.current;
        const cur = s.index >= 0 ? s.items[s.index] : undefined;
        if (!cur) return;
        // FR-5.8: skip it, tell the owner of the data, tell the toast.
        eventsRef.current?.onUnplayable?.(cur.listingId, cur.video.id);
        eventsRef.current?.onSkipped?.('unavailable');
        dispatch({ type: 'remove', key: cur.key });
      },
    }),
    [applySkim, eventsRef, stateRef, backgroundRef, getPosition, goPrevious],
  );

  const actions = useMemo<PlayerActions>(() => {
    const playQueue: PlayerActions['playQueue'] = (items, options) => {
      perf.mark(TAP_MARK);
      dispatch({
        type: 'load',
        items,
        startKey: options?.startKey,
        shuffle: options?.shuffle ?? stateRef.current.shuffle,
        skim: skimDefaultRef.current,
        source: options?.source,
      });
    };
    return {
      playQueue,
      appendQueue: (items) => dispatch({ type: 'append', items }),
      playListing: (listing) => playQueue(listingToQueueItems(listing), { shuffle: false }),
      playVideo: (listing, videoId) =>
        playQueue(listingToQueueItems(listing), { shuffle: false, startKey: `${listing.id}:${videoId}` }),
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
