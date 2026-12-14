import { memo, useContext } from 'react';
import { StyleSheet, View } from 'react-native';
import YoutubeIframe from 'react-native-youtube-iframe';

import { colors, radii } from '../theme/tokens';
import { usePlayerState, VideoFrameContext } from './contexts';
import { PlayerInternalsContext } from './PlayerProvider';

/** iOS only keeps a web player running at 200x200 or larger. */
const HIDDEN_SIZE = 200;

const PARAMS = { controls: false, preventFullScreen: true, rel: false } as const;

/**
 * The one YouTube player. Mount it once, after the navigator, so every
 * screen and modal is beneath it. It never unmounts: when the video isn't
 * on show it stays at full size but invisible and untouchable.
 */
export const PlayerHost = memo(function PlayerHost() {
  const internals = useContext(PlayerInternalsContext);
  const { current, playing, videoMode } = usePlayerState();
  const frame = useContext(VideoFrameContext);
  if (!internals) return null;

  const shown = videoMode && frame !== null;
  const box = shown
    ? { left: frame.x, top: frame.y, width: frame.width, height: frame.height }
    : { left: 0, bottom: 0, width: HIDDEN_SIZE, height: HIDDEN_SIZE };

  return (
    <View
      pointerEvents={shown ? 'auto' : 'none'}
      style={[styles.box, box, shown ? styles.shown : styles.hidden]}
    >
      <YoutubeIframe
        ref={internals.playerRef}
        width={shown ? frame.width : HIDDEN_SIZE}
        height={shown ? frame.height : HIDDEN_SIZE}
        videoId={current?.video.id}
        play={playing}
        onChangeState={internals.onChangeState}
        onError={internals.onError}
        initialPlayerParams={PARAMS}
        forceAndroidAutoplay
        webViewProps={{ allowsInlineMediaPlayback: true, mediaPlaybackRequiresUserAction: false }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  box: { position: 'absolute', overflow: 'hidden', zIndex: 100, backgroundColor: '#000' },
  shown: { borderRadius: radii.gridArt, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  hidden: { opacity: 0 },
});
