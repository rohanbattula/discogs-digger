import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Pressable, StyleSheet, View } from "react-native";
import YoutubeIframe, {
  PLAYER_STATES,
  type YoutubeIframeRef,
} from "react-native-youtube-iframe";

import { colors, radii } from "../theme/tokens";
import {
  usePlayerActions,
  usePlayerState,
  VideoFrameContext,
} from "./contexts";
import {
  BACKGROUND_SCRIPT,
  nowPlayingVolume,
  parsePageCommand,
  STANDBY_VOLUME,
} from "./backgroundScript";
import { PlayerInternalsContext } from "./PlayerProvider";
import { PLAYER_PAGE_SCRIPT } from "./playerPageScript";
import { parsePlayerEvent, type PlayerEvent } from "./sequencing";
import {
  abandonSwap,
  assignSlots,
  initialSlots,
  markFailed,
  markWarm,
  PRELOAD_NEXT_VIDEO,
  type SlotState,
} from "./slots";
import { useAppActive } from "./useAppActive";

/** iOS only keeps a web player running at 200x200 or larger. */
const HIDDEN_SIZE = 200;
/** A player that takes over must be playing or buffering by then, or the other one loads the video. */
const HANDOVER_MS = 1500;

const PARAMS = {
  controls: false,
  preventFullScreen: true,
  rel: false,
} as const;

const WEB_VIEW_PROPS = {
  allowsInlineMediaPlayback: true,
  mediaPlaybackRequiresUserAction: false,
  injectedJavaScript: PLAYER_PAGE_SCRIPT,
  injectedJavaScriptBeforeContentLoaded: BACKGROUND_SCRIPT,
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly: false,
} as const;

/**
 * The YouTube players. Mount once, after the navigator, so every screen and
 * modal is beneath it. Neither ever unmounts: when the video isn't on show
 * they stay at full size but invisible and untouchable. While the app is in
 * front, the second one buffers the next video and takes over when the
 * queue advances (FR-5.9); only the playing one has the lock screen.
 */
export const PlayerHost = memo(function PlayerHost() {
  const internals = useContext(PlayerInternalsContext);
  const { current, items, index, playing, loading, videoMode, repeat } =
    usePlayerState();
  const appActive = useAppActive();
  const { setVideoMode } = usePlayerActions();
  const frame = useContext(VideoFrameContext);
  const refs = [
    useRef<YoutubeIframeRef | null>(null),
    useRef<YoutubeIframeRef | null>(null),
  ] as const;

  const curId = current?.video.id ?? null;
  // What plays next in queue order (shuffle reorders the items; repeat wraps).
  const nextId = (items[index + 1] ?? (repeat ? items[0] : undefined))?.video
    .id;
  // Buffer the next video only once this one is playing, so they don't
  // compete, and only in front: away, the playing player loads each video
  // itself, which is what keeps the audio going.
  const wantNext =
    appActive && !loading && playing && nextId !== undefined && nextId !== curId
      ? nextId
      : null;

  const [stored, setStored] = useState<SlotState>(initialSlots);
  const slots = assignSlots(
    stored,
    curId,
    wantNext,
    PRELOAD_NEXT_VIDEO,
    appActive,
  );
  if (slots !== stored) setStored(slots);

  // The player that took over must start within HANDOVER_MS; if not, the
  // other one loads the video, so a skip never hangs.
  const handedOver = useRef(true);
  const abandoning = useRef(false);
  const lastActive = useRef(slots.active);
  useEffect(() => {
    if (lastActive.current === slots.active) return;
    lastActive.current = slots.active;
    if (abandoning.current) {
      abandoning.current = false;
      return;
    }
    handedOver.current = false;
    const id = setTimeout(() => {
      if (handedOver.current) return;
      abandoning.current = true;
      setStored((s) => abandonSwap(s));
    }, HANDOVER_MS);
    return () => clearTimeout(id);
  }, [slots.active]);
  const onPlayerEvent = internals?.onPlayerEvent;
  const onActiveEvent = useCallback(
    (ev: PlayerEvent) => {
      if (
        ev.type === "state" &&
        (ev.state === PLAYER_STATES.PLAYING ||
          ev.state === PLAYER_STATES.BUFFERING)
      )
        handedOver.current = true;
      onPlayerEvent?.(ev);
    },
    [onPlayerEvent],
  );

  const playerRef = internals?.playerRef;
  useLayoutEffect(() => {
    if (playerRef) playerRef.current = refs[slots.active].current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots.active, playerRef]);

  const standby = slots.active === 0 ? 1 : 0;
  const setPreloaded = internals?.setPreloaded;
  const preloadedId =
    slots.phase[standby] === "warm" ? slots.vid[standby] : null;
  useEffect(() => setPreloaded?.(preloadedId), [setPreloaded, preloadedId]);

  const onStandbyEvent = useCallback(
    (slot: 0 | 1, vid: string | null, ev: PlayerEvent) => {
      // Its old video can still report: only the awaited one counts.
      if (!vid || ev.videoId !== vid) return;
      if (ev.type === "error") setStored((s) => markFailed(s, slot));
      else if (ev.state === PLAYER_STATES.PLAYING)
        setStored((s) => markWarm(s, slot));
    },
    [],
  );

  // The record the lock screen shows (see nowPlayingVolume).
  const nowPlaying = useMemo(() => nowPlayingVolume(current), [current]);

  const onPageCommand = internals?.onPageCommand;
  const onPageMessage = useCallback(
    (data: unknown) => {
      const command = parsePageCommand(data);
      if (command) onPageCommand?.(command);
    },
    [onPageCommand],
  );

  if (!internals) return null;
  const shown = videoMode && frame !== null;

  const slot = (i: 0 | 1) => {
    const active = slots.active === i;
    const showing = active && shown;
    const box = showing
      ? {
          left: frame.x,
          top: frame.y,
          width: frame.width,
          height: frame.height,
        }
      : { left: 0, bottom: 0, width: HIDDEN_SIZE, height: HIDDEN_SIZE };
    const vid = slots.vid[i];
    // Player events come tagged with their video (PLAYER_PAGE_SCRIPT), on
    // the same channel as the lock screen's commands.
    const onPageData = (d: unknown) => {
      const ev = parsePlayerEvent(d);
      if (!ev) {
        if (active) onPageMessage(d);
      } else if (active) onActiveEvent(ev);
      else onStandbyEvent(i, vid, ev);
    };
    return (
      <View
        key={i}
        pointerEvents={showing ? "auto" : "none"}
        style={[styles.box, box, showing ? styles.shown : styles.hidden]}
      >
        <YoutubeIframe
          ref={refs[i]}
          width={showing ? frame.width : HIDDEN_SIZE}
          height={showing ? frame.height : HIDDEN_SIZE}
          videoId={vid ?? undefined}
          play={
            active ? playing : slots.phase[i] === "warming" && appActive
          }
          mute={!active}
          volume={active ? nowPlaying : STANDBY_VOLUME}
          initialPlayerParams={PARAMS}
          forceAndroidAutoplay
          webViewProps={WEB_VIEW_PROPS}
          onPlaybackQualityChange={onPageData}
        />
        {showing ? (
          <Pressable
            testID="video-surface"
            style={StyleSheet.absoluteFill}
            onPress={() => setVideoMode(false)}
            accessibilityRole="button"
            accessibilityLabel="Show artwork"
          />
        ) : null}
      </View>
    );
  };

  return (
    <>
      {slot(0)}
      {PRELOAD_NEXT_VIDEO ? slot(1) : null}
    </>
  );
});

const styles = StyleSheet.create({
  box: {
    position: "absolute",
    overflow: "hidden",
    zIndex: 100,
    backgroundColor: "#000",
  },
  shown: {
    borderRadius: radii.gridArt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  hidden: { opacity: 0 },
});
