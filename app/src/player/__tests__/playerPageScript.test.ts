import { PLAYER_PAGE_SCRIPT } from '../playerPageScript';

type Listener = (e: { data: number }) => void;

/**
 * The script in a stand-in page: a fake YouTube player whose video data,
 * like the real API's, is empty from loadVideoById until the embed reports
 * the new video (seen in the simulator), and whose events are fired by hand.
 */
function page() {
  const posted: string[] = [];
  const listeners: Record<string, Listener[]> = {};
  let videoId = '';
  const load = jest.fn(() => {
    videoId = '';
  });
  const player = {
    getPlayerState: () => 1,
    getVideoData: () => ({ video_id: videoId }),
    getVideoUrl: () => `https://www.youtube.com/watch${videoId ? `?v=${videoId}` : ''}`,
    isMuted: () => false,
    mute: jest.fn(),
    unMute: jest.fn(),
    playVideo: jest.fn(),
    pauseVideo: jest.fn(),
    loadVideoById: load as (a: { videoId: string }) => void,
    cueVideoById: jest.fn(() => {
      videoId = '';
    }),
    addEventListener: (name: string, fn: Listener) => {
      (listeners[name] ??= []).push(fn);
    },
  };
  const win = {
    player,
    ReactNativeWebView: { postMessage: (m: string) => posted.push(JSON.parse(m).data) },
    addEventListener: jest.fn(),
  };
  new Function('window', PLAYER_PAGE_SCRIPT)(win);
  // The script wraps the player once it is there (it polls every 100 ms).
  jest.advanceTimersByTime(100);
  return {
    player,
    /** What reached the real player's loadVideoById. */
    load,
    posted,
    fire: (name: 'onStateChange' | 'onError', data: number) => listeners[name].forEach((f) => f({ data })),
    /** The embed reports the video it now holds. */
    deliver: (id: string) => {
      videoId = id;
    },
    last: () => posted[posted.length - 1],
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('PLAYER_PAGE_SCRIPT', () => {
  it('is valid JavaScript', () => {
    expect(() => new Function(PLAYER_PAGE_SCRIPT)).not.toThrow();
  });

  it('tags state changes with the video they are about', () => {
    const p = page();
    p.player.loadVideoById({ videoId: 'aaaaaaaaaaa' });
    p.deliver('aaaaaaaaaaa');
    p.fire('onStateChange', 1);
    expect(p.last()).toBe('digger:state:1:aaaaaaaaaaa');
  });

  it("tags a late error of the old video with the old video, not the one being loaded", () => {
    const p = page();
    p.player.loadVideoById({ videoId: 'aaaaaaaaaaa' });
    p.deliver('aaaaaaaaaaa');
    p.player.loadVideoById({ videoId: 'bbbbbbbbbbb' });
    // Still on its way from the embed when the next load was sent.
    p.fire('onError', 150);
    expect(p.last()).toBe('digger:error:150:aaaaaaaaaaa');
    p.fire('onStateChange', 0);
    expect(p.last()).toBe('digger:state:0:aaaaaaaaaaa');
    // Once the embed holds the new video, its own error is its own.
    p.deliver('bbbbbbbbbbb');
    p.fire('onError', 150);
    expect(p.last()).toBe('digger:error:150:bbbbbbbbbbb');
  });

  it('tags with the earliest video still unreported when loads follow each other', () => {
    const p = page();
    p.player.loadVideoById({ videoId: 'aaaaaaaaaaa' });
    p.deliver('aaaaaaaaaaa');
    p.player.loadVideoById({ videoId: 'bbbbbbbbbbb' });
    p.player.loadVideoById({ videoId: 'ccccccccccc' });
    p.fire('onError', 150);
    expect(p.last()).toBe('digger:error:150:aaaaaaaaaaa');
  });

  it("tags the first video's error with it even before the embed reports it", () => {
    const p = page();
    p.player.loadVideoById({ videoId: 'bbbbbbbbbbb' });
    p.fire('onError', 150);
    expect(p.last()).toBe('digger:error:150:bbbbbbbbbbb');
  });

  it("a late error of the old video doesn't stop the check that the new one loaded", () => {
    const p = page();
    p.player.loadVideoById({ videoId: 'aaaaaaaaaaa' });
    p.deliver('aaaaaaaaaaa');
    p.player.loadVideoById({ videoId: 'bbbbbbbbbbb' });
    p.fire('onError', 150);
    p.load.mockClear();
    jest.advanceTimersByTime(1500);
    // The embed never reported b: the load is sent again.
    expect(p.load).toHaveBeenCalledWith({ videoId: 'bbbbbbbbbbb' });
  });
});
