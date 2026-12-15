import { memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import YoutubeIframe, { PLAYER_STATES, type YoutubeIframeRef } from 'react-native-youtube-iframe';

import { colors, radii } from '../theme/tokens';
import { usePlayerActions, usePlayerState, VideoFrameContext } from './contexts';
import { PlayerInternalsContext } from './PlayerProvider';
import { assignSlots, initialSlots, markFailed, markWarm, PRELOAD_NEXT_VIDEO, type SlotState } from './slots';

/** iOS only keeps a web player running at 200x200 or larger. */
const HIDDEN_SIZE = 200;

const PARAMS = { controls: false, preventFullScreen: true, rel: false } as const;
const WEB_VIEW_PROPS = { allowsInlineMediaPlayback: true, mediaPlaybackRequiresUserAction: false } as const;

/**
 * The YouTube players. Mount once, after the navigator, so every screen and
 * modal is beneath it. Neither ever unmounts: when the video isn't on show
 * they stay at full size but invisible and untouchable. The second one
 * buffers the next video and takes over when the queue advances (FR-5.9).
 */
export const PlayerHost = memo(function PlayerHost() {
  const internals = useContext(PlayerInternalsContext);
  const { current, items, index, playing, loading, videoMode } = usePlayerState();
  const { setVideoMode } = usePlayerActions();
  const frame = useContext(VideoFrameContext);
  const refs = [useRef<YoutubeIframeRef | null>(null), useRef<YoutubeIframeRef | null>(null)] as const;

  const curId = current?.video.id ?? null;
  const nextId = items[index + 1]?.video.id;
  // Buffer the next video only once this one is playing, so they don't compete.
  const wantNext = !loading && playing && nextId !== undefined && nextId !== curId ? nextId : null;

  const [stored, setStored] = useState<SlotState>(initialSlots);
  const slots = assignSlots(stored, curId, wantNext);
  if (slots !== stored) setStored(slots);

  const playerRef = internals?.playerRef;
  useLayoutEffect(() => {
    if (playerRef) playerRef.current = refs[slots.active].current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots.active, playerRef]);

  const standby = slots.active === 0 ? 1 : 0;
  const setPreloaded = internals?.setPreloaded;
  const preloadedId = slots.phase[standby] === 'warm' ? slots.vid[standby] : null;
  useEffect(() => setPreloaded?.(preloadedId), [setPreloaded, preloadedId]);

  const onStandbyState = useCallback(
    (slot: 0 | 1, vid: string | null, state: PLAYER_STATES) => {
      if (state !== PLAYER_STATES.PLAYING || !vid) return;
      // Its old video can report PLAYING too: only the awaited one counts.
      void refs[slot].current
        ?.getVideoUrl()
        .then((url) => {
          if (typeof url === 'string' && url.includes(vid)) setStored((s) => markWarm(s, slot));
        })
        .catch(() => {});
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!internals) return null;
  const shown = videoMode && frame !== null;

  const slot = (i: 0 | 1) => {
    const active = slots.active === i;
    const showing = active && shown;
    const box = showing
      ? { left: frame.x, top: frame.y, width: frame.width, height: frame.height }
      : { left: 0, bottom: 0, width: HIDDEN_SIZE, height: HIDDEN_SIZE };
    const vid = slots.vid[i];
    return (
      <View
        key={i}
        pointerEvents={showing ? 'auto' : 'none'}
        style={[styles.box, box, showing ? styles.shown : styles.hidden]}
      >
        <YoutubeIframe
          ref={refs[i]}
          width={showing ? frame.width : HIDDEN_SIZE}
          height={showing ? frame.height : HIDDEN_SIZE}
          videoId={vid ?? undefined}
          play={active ? playing : slots.phase[i] === 'warming'}
          mute={!active}
          onChangeState={active ? internals.onChangeState : (st: PLAYER_STATES) => onStandbyState(i, vid, st)}
          onError={active ? internals.onError : () => setStored((s) => markFailed(s, i))}
          initialPlayerParams={PARAMS}
          forceAndroidAutoplay
          webViewProps={WEB_VIEW_PROPS}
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
  box: { position: 'absolute', overflow: 'hidden', zIndex: 100, backgroundColor: '#000' },
  shown: { borderRadius: radii.gridArt, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  hidden: { opacity: 0 },
});
