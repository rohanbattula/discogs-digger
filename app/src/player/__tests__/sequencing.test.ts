import { PLAYER_STATES } from 'react-native-youtube-iframe';

import { listingsToQueue, stallWait } from '../queue';
import { initialPlayerState, playerReducer, type PlayerAction, type PlayerState } from '../reducer';
import {
  initialTracker,
  INTENT_MS,
  MAX_DEAD_IN_A_ROW,
  onPlayerEvent,
  onRestart,
  onStall,
  parsePlayerEvent,
  trackIntent,
  trackLoad,
  type PlayerEvent,
  type Tracker,
} from '../sequencing';
import { listing } from '../__fixtures__/testListings';

// The library's entry pulls in the native web view; only its state names are needed.
jest.mock('react-native-youtube-iframe', () => ({
  PLAYER_STATES: {
    UNSTARTED: 'unstarted',
    ENDED: 'ended',
    PLAYING: 'playing',
    PAUSED: 'paused',
    BUFFERING: 'buffering',
    VIDEO_CUED: 'video cued',
  },
}));

/**
 * The provider's wiring around the pure parts: actions are reduced at once,
 * but the load tracker only moves on at "commit" (the provider's layout
 * effect), so events can be scripted to land before or after it. The stall
 * timer is armed per load as the provider does, on fake timers.
 */
class Sim {
  s: PlayerState = initialPlayerState;
  t: Tracker = initialTracker;
  unplayable: string[] = [];
  played: string[] = [];
  skipped = 0;
  away = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private since = 0;
  private deps = '';

  dispatch(...as: PlayerAction[]) {
    for (const a of as) this.s = playerReducer(this.s, a);
  }
  /** React commits: the tracker follows the state and the stall timer is re-armed. */
  commit() {
    this.t = trackLoad(this.t, this.s, Date.now());
    this.t = trackIntent(this.t, this.s.playing, Date.now());
    const deps = `${this.s.loading}/${this.s.playing}/${this.s.startCount}`;
    if (deps !== this.deps && this.s.loading && this.s.playing) this.since = Date.now();
    this.deps = deps;
    this.armStall();
  }
  act(...as: PlayerAction[]) {
    this.dispatch(...as);
    this.commit();
  }
  /** A tagged event from the playing player. */
  event(ev: PlayerEvent) {
    const r = onPlayerEvent(this.t, ev, { s: this.s, away: this.away, held: false, now: Date.now() });
    if (!r.accepted) return;
    this.t = r.tracker;
    if (r.firstPlay && r.tracker.load.videoId) this.played.push(r.tracker.load.videoId);
    if (r.unplayable && r.tracker.load.videoId) this.unplayable.push(r.tracker.load.videoId);
    this.dispatch(...r.actions);
  }
  state(state: PLAYER_STATES, videoId: string | null) {
    this.event({ type: 'state', state, videoId });
  }
  get id() {
    return this.s.items[this.s.index]?.video.id ?? null;
  }
  private armStall() {
    clearTimeout(this.timer);
    if (!this.s.playing || !this.s.loading || this.s.index < 0) return;
    const token = this.s.startCount;
    const check = () => {
      const l = this.t.load;
      if (!this.s.playing || !this.s.loading || l.token !== token) return;
      const wait = stallWait({
        away: this.away,
        started: l.started,
        answered: l.answered,
        loadingForMs: Date.now() - this.since,
      });
      if (wait > 0) this.timer = setTimeout(check, wait);
      else {
        const r = onStall(this.t);
        this.t = r.tracker;
        if (r.skipped) this.skipped++;
        this.act(...r.actions);
      }
    };
    check();
  }
}

const queue = () =>
  listingsToQueue([listing(1, ['a1', 'a2']), listing(2, ['b1', 'b2']), listing(3, ['c1', 'c2'])]);

function playing(): Sim {
  const sim = new Sim();
  sim.act({ type: 'load', items: queue(), shuffle: false });
  sim.state(PLAYER_STATES.UNSTARTED, 'a1');
  sim.state(PLAYER_STATES.PLAYING, 'a1');
  sim.commit();
  return sim;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('player events after a skip', () => {
  it("an ENDED from the track that was skipped doesn't skip the next one (tagged)", () => {
    const sim = playing();
    sim.act({ type: 'next' });
    sim.state(PLAYER_STATES.ENDED, 'a1');
    expect(sim.id).toBe('a2');
  });

  it('nor when it lands before the skip has rendered', () => {
    const sim = playing();
    sim.dispatch({ type: 'next' });
    sim.state(PLAYER_STATES.ENDED, 'a1');
    sim.commit();
    expect(sim.id).toBe('a2');
  });

  it('nor untagged, because the new video has not played yet', () => {
    const sim = playing();
    sim.act({ type: 'next' });
    sim.state(PLAYER_STATES.ENDED, null);
    expect(sim.id).toBe('a2');
  });

  it('an ENDED of the playing track still moves on', () => {
    const sim = playing();
    sim.act({ type: 'next' });
    sim.state(PLAYER_STATES.PLAYING, 'a2');
    sim.state(PLAYER_STATES.ENDED, 'a2');
    sim.commit();
    expect(sim.id).toBe('b1');
  });

  it('a stale ENDED of the same video restarted is dropped', () => {
    const sim = playing();
    sim.act({ type: 'jump', key: '1:a1' });
    sim.state(PLAYER_STATES.ENDED, 'a1');
    expect(sim.id).toBe('a1');
    expect(sim.s.playing).toBe(true);
  });

  it("an error from the skipped video doesn't remove or flag the new one", () => {
    const sim = playing();
    sim.act({ type: 'next' });
    sim.event({ type: 'error', error: '150', videoId: 'a1' });
    expect(sim.id).toBe('a2');
    expect(sim.s.items).toHaveLength(6);
    expect(sim.unplayable).toEqual([]);
  });

  it('an error that lands before the skip renders flags the old video only', () => {
    const sim = playing();
    sim.dispatch({ type: 'next' });
    sim.event({ type: 'error', error: '150', videoId: 'a1' });
    sim.commit();
    expect(sim.id).toBe('a2');
    expect(sim.unplayable).toEqual(['a1']);
  });

  it('an error of the current video skips it once', () => {
    const sim = playing();
    sim.act({ type: 'next' });
    sim.event({ type: 'error', error: '150', videoId: 'a2' });
    sim.commit();
    sim.event({ type: 'error', error: '150', videoId: 'a2' });
    sim.commit();
    expect(sim.id).toBe('b1');
    expect(sim.unplayable).toEqual(['a2']);
  });

  it('a stale PLAYING of the old video neither clears loading nor counts as played', () => {
    const sim = playing();
    sim.act({ type: 'next' });
    sim.state(PLAYER_STATES.PLAYING, 'a1');
    expect(sim.s.loading).toBe(true);
    expect(sim.played).toEqual(['a1']);
  });

  it('Next hammered five times lands five items on, whatever the old videos report', () => {
    const sim = playing();
    for (let i = 0; i < 5; i++) {
      sim.dispatch({ type: 'next' });
      sim.state(PLAYER_STATES.ENDED, 'a1');
      sim.event({ type: 'error', error: '5', videoId: 'a1' });
      sim.commit();
    }
    expect(sim.s.index).toBe(5);
    expect(sim.id).toBe('c2');
    expect(sim.s.items).toHaveLength(6);
  });

  it('ENDED racing a manual Next moves on once when the tap lands first', () => {
    const sim = playing();
    sim.act({ type: 'next' });
    sim.state(PLAYER_STATES.ENDED, 'a1');
    sim.state(PLAYER_STATES.PLAYING, 'a2');
    expect(sim.id).toBe('a2');
  });
});

describe('timers tied to a load', () => {
  it('a stall timer of a skipped load never fires a skip', () => {
    const sim = new Sim();
    sim.act({ type: 'load', items: queue(), shuffle: false });
    jest.advanceTimersByTime(10000);
    sim.act({ type: 'next' });
    sim.state(PLAYER_STATES.PLAYING, 'a2');
    sim.commit();
    jest.advanceTimersByTime(60000);
    expect(sim.id).toBe('a2');
    expect(sim.skipped).toBe(0);
  });

  it('a forLoad action for an old load is ignored (skim, stall)', () => {
    const sim = playing();
    const old = sim.s.startCount;
    sim.act({ type: 'next' });
    sim.act({ type: 'forLoad', load: old, action: { type: 'next' } });
    sim.act({ type: 'forLoad', load: old, action: { type: 'pause' } });
    expect(sim.id).toBe('a2');
    expect(sim.s.playing).toBe(true);
  });

  it('away, a load the player never answers is skipped after 5 s; one it answers gets 15 s', () => {
    const sim = playing();
    sim.away = true;
    sim.act({ type: 'next' });
    jest.advanceTimersByTime(5000);
    expect(sim.id).toBe('b1');
    sim.state(PLAYER_STATES.BUFFERING, 'b1');
    jest.advanceTimersByTime(14000);
    expect(sim.id).toBe('b1');
    jest.advanceTimersByTime(1000);
    expect(sim.id).toBe('b2');
  });

  it(`pauses after ${MAX_DEAD_IN_A_ROW} videos in a row never start, so repeat can't loop on them`, () => {
    const sim = new Sim();
    sim.act({ type: 'repeat', on: true }, { type: 'load', items: queue(), shuffle: false });
    jest.advanceTimersByTime(15000 * 10);
    expect(sim.skipped).toBe(MAX_DEAD_IN_A_ROW - 1);
    expect(sim.s).toMatchObject({ playing: false });
    // Play tries again, with a fresh count.
    sim.act({ type: 'play' });
    sim.state(PLAYER_STATES.PLAYING, sim.id);
    sim.commit();
    expect(sim.s.loading).toBe(false);
  });

  it("a skip by the user between dead videos starts the count again", () => {
    const sim = new Sim();
    sim.act({ type: 'load', items: queue(), shuffle: false });
    jest.advanceTimersByTime(15000 * (MAX_DEAD_IN_A_ROW - 1));
    expect(sim.skipped).toBe(MAX_DEAD_IN_A_ROW - 1);
    sim.act({ type: 'next' });
    jest.advanceTimersByTime(15000);
    expect(sim.s.playing).toBe(true);
    expect(sim.skipped).toBe(MAX_DEAD_IN_A_ROW);
  });

  it('a video that plays resets the count', () => {
    const sim = new Sim();
    sim.act({ type: 'load', items: queue(), shuffle: false });
    jest.advanceTimersByTime(15000 * (MAX_DEAD_IN_A_ROW - 1));
    sim.state(PLAYER_STATES.PLAYING, sim.id);
    sim.state(PLAYER_STATES.ENDED, sim.id);
    sim.commit();
    jest.advanceTimersByTime(15000 * (MAX_DEAD_IN_A_ROW - 1));
    expect(sim.s.playing).toBe(true);
  });
});

describe('play and pause in quick succession', () => {
  it("a PAUSED from before the user's Play doesn't pause again", () => {
    const sim = playing();
    sim.act({ type: 'pause' });
    sim.act({ type: 'play' });
    // The pause the app asked for, reported after Play was tapped.
    sim.state(PLAYER_STATES.PAUSED, 'a1');
    sim.commit();
    expect(sim.s.playing).toBe(true);
    // Once the player plays again, a pause from inside the video counts.
    sim.state(PLAYER_STATES.PLAYING, 'a1');
    sim.state(PLAYER_STATES.PAUSED, 'a1');
    sim.commit();
    expect(sim.s.playing).toBe(false);
  });

  it('a pause the player keeps reporting is believed after a while', () => {
    const sim = playing();
    sim.act({ type: 'pause' }, { type: 'play' });
    sim.commit();
    jest.advanceTimersByTime(INTENT_MS);
    sim.state(PLAYER_STATES.PAUSED, 'a1');
    sim.commit();
    expect(sim.s.playing).toBe(false);
  });

  it("away, a PLAYING from before a lock-screen pause doesn't start the queue again", () => {
    const sim = playing();
    sim.away = true;
    sim.act({ type: 'pause' });
    sim.state(PLAYER_STATES.PLAYING, 'a1');
    sim.commit();
    expect(sim.s.playing).toBe(false);
    // A start from the lock screen later on does.
    sim.state(PLAYER_STATES.PAUSED, 'a1');
    sim.state(PLAYER_STATES.PLAYING, 'a1');
    sim.commit();
    expect(sim.s.playing).toBe(true);
  });
});

describe('the same video started again', () => {
  it('counts as started when the player was playing, instead of spinning into a stall skip', () => {
    const sim = playing();
    sim.act({ type: 'jump', key: '1:a1' });
    expect(sim.s.loading).toBe(true);
    const r = onRestart(sim.t, PLAYER_STATES.PLAYING);
    sim.t = r.tracker;
    sim.act(...r.actions);
    expect(sim.s.loading).toBe(false);
    jest.advanceTimersByTime(60000);
    expect(sim.id).toBe('a1');
    expect(sim.skipped).toBe(0);
  });

  it("waits for the player when it wasn't playing", () => {
    const sim = playing();
    sim.act({ type: 'jump', key: '1:a1' });
    expect(onRestart(sim.t, PLAYER_STATES.ENDED).accepted).toBe(false);
    sim.state(PLAYER_STATES.PLAYING, 'a1');
    sim.commit();
    expect(sim.s.loading).toBe(false);
  });
});

describe('every video failing', () => {
  it('runs through and stops with an empty queue, repeat or not', () => {
    for (const repeat of [false, true]) {
      const sim = new Sim();
      sim.act({ type: 'repeat', on: repeat }, { type: 'load', items: queue(), shuffle: false });
      for (let i = 0; i < 20 && sim.id; i++) {
        sim.event({ type: 'error', error: '150', videoId: sim.id });
        sim.commit();
      }
      expect(sim.s).toMatchObject({ index: -1, playing: false, loading: false });
      expect(sim.unplayable).toHaveLength(6);
    }
  });
});

describe('parsePlayerEvent', () => {
  it('reads tagged states and errors and ignores the rest', () => {
    expect(parsePlayerEvent('digger:state:0:abc')).toEqual({ type: 'state', state: PLAYER_STATES.ENDED, videoId: 'abc' });
    expect(parsePlayerEvent('digger:state:-1:')).toEqual({ type: 'state', state: PLAYER_STATES.UNSTARTED, videoId: null });
    expect(parsePlayerEvent('digger:error:150:x_y-Z')).toEqual({ type: 'error', error: '150', videoId: 'x_y-Z' });
    expect(parsePlayerEvent('digger:next')).toBeNull();
    expect(parsePlayerEvent('hd720')).toBeNull();
    expect(parsePlayerEvent('digger:state:9:abc')).toBeNull();
  });
});
