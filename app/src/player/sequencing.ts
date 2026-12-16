import { PLAYER_STATES } from 'react-native-youtube-iframe';

import type { PlayerAction, PlayerState } from './reducer';

/**
 * How player events, timers and polls are tied to one load of one video, so
 * that nothing left over from an earlier load (an ENDED or error still on
 * its way, a stall timer, a position read) can move the queue on again.
 *
 * Every load has a token (the reducer's `startCount`). The page tags each
 * player event with the video it is about; an event about another video is
 * dropped here, and whatever is dispatched for a load goes through
 * `forLoad`, which the reducer drops once that load is no longer current.
 */

/**
 * A video that never starts is skipped; after this many in a row (with no
 * skip or jump by the user in between) the queue pauses instead, in any
 * queue: that many dead in a row points at the connection, not the videos.
 */
export const MAX_DEAD_IN_A_ROW = 3;
/** A player report that contradicts what the app just asked for is believed only after this long. */
export const INTENT_MS = 3000;

export interface Load {
  /** The reducer's `startCount` when this load began. */
  token: number;
  key: string | null;
  videoId: string | null;
  /** When the load began (ms). */
  since: number;
  /** The player has reported a state for this video since the load began. */
  answered: boolean;
  /** The video has reached PLAYING in this load. */
  started: boolean;
}

/** The latest play or pause the app asked for, and whether the player has acted on it. */
export interface Intent {
  playing: boolean;
  at: number;
  confirmed: boolean;
}

export interface Tracker {
  load: Load;
  /** Videos skipped in a row because they never started (FR-5.8). */
  deadInARow: number;
  /** The load the last of those skips moved on from. */
  skippedLoad: number;
  /** The queue the streak belongs to. */
  queue: number;
  intent: Intent;
}

export const initialTracker: Tracker = {
  load: { token: -1, key: null, videoId: null, since: 0, answered: false, started: false },
  deadInARow: 0,
  skippedLoad: -1,
  queue: 0,
  intent: { playing: false, at: 0, confirmed: true },
};

/** The tracker for the load the state is on now (unchanged if it already is). */
export function trackLoad(t: Tracker, s: PlayerState, now: number): Tracker {
  if (t.load.token === s.startCount && t.queue === s.queue) return t;
  const item = s.index >= 0 ? s.items[s.index] : undefined;
  return {
    load:
      t.load.token === s.startCount
        ? t.load
        : {
            token: s.startCount,
            key: item?.key ?? null,
            videoId: item?.video.id ?? null,
            since: now,
            answered: false,
            started: false,
          },
    // The streak only runs through loads that stall skips started.
    deadInARow:
      t.queue === s.queue && (t.load.token === s.startCount || t.skippedLoad === t.load.token) ? t.deadInARow : 0,
    skippedLoad: t.skippedLoad,
    queue: s.queue,
    intent: t.intent,
  };
}

/** The app asked to play or to pause (the queue's `playing` changed). */
export function trackIntent(t: Tracker, playing: boolean, now: number): Tracker {
  return t.intent.playing === playing ? t : { ...t, intent: { playing, at: now, confirmed: false } };
}

/** A player event, with the video the page says it is about (null: not known). */
export type PlayerEvent =
  | { type: 'state'; state: PLAYER_STATES; videoId: string | null }
  | { type: 'error'; error: string; videoId: string | null };

export interface Outcome {
  tracker: Tracker;
  /** Dispatch these, in order. */
  actions: PlayerAction[];
  /** The event was about this load (otherwise it was dropped). */
  accepted: boolean;
  /** The first PLAYING of this load. */
  firstPlay?: boolean;
  /** The current video can't be played (FR-5.8). */
  unplayable?: boolean;
}

export interface EventContext {
  s: PlayerState;
  /** Away from the app with background play on. */
  away: boolean;
  /** The app paused on the way out and will resume on return (background play off). */
  held: boolean;
  now: number;
}

const guard = (load: number, action: PlayerAction): PlayerAction => ({ type: 'forLoad', load, action });

/** What an event from the playing player does to the queue. */
export function onPlayerEvent(t: Tracker, ev: PlayerEvent, ctx: EventContext): Outcome {
  const l = t.load;
  if (l.key === null || (ev.videoId && l.videoId && ev.videoId !== l.videoId)) {
    return { tracker: t, actions: [], accepted: false };
  }
  const load = { ...l, answered: true };
  const token = l.token;
  const intent = t.intent;
  // The app just asked for the opposite and the player hasn't acted on it
  // yet: this report predates the request (Pause then Play in quick
  // succession), so it mustn't undo it.
  const pending = !intent.confirmed && ctx.now - intent.at < INTENT_MS;
  const confirm = (playing: boolean) =>
    intent.playing === playing && !intent.confirmed ? { ...intent, confirmed: true } : intent;
  const out = (actions: PlayerAction[], tracker: Tracker = { ...t, load }): Outcome => ({
    tracker,
    actions,
    accepted: true,
  });
  if (ev.type === 'error') {
    return { ...out([guard(token, { type: 'remove', key: l.key })]), unplayable: true };
  }
  switch (ev.state) {
    case PLAYER_STATES.PLAYING: {
      const actions: PlayerAction[] = [guard(token, { type: 'started' })];
      // Started from the lock screen or Control Center.
      if (ctx.away && !ctx.s.playing && !(pending && !intent.playing)) actions.push(guard(token, { type: 'play' }));
      return {
        ...out(actions, { ...t, load: { ...load, started: true }, deadInARow: 0, intent: confirm(true) }),
        firstPlay: !l.started,
      };
    }
    case PLAYER_STATES.PAUSED: {
      // Paused from inside the video (or by iOS) while we meant to play.
      // Away with background play on, the page plays it again (backgroundScript).
      const external = ctx.s.playing && !ctx.s.loading && !ctx.held && !ctx.away && !(pending && intent.playing);
      return out(external ? [guard(token, { type: 'pause' })] : [], { ...t, load, intent: confirm(false) });
    }
    case PLAYER_STATES.BUFFERING:
      return out([guard(token, { type: 'buffering' })], { ...t, load, intent: confirm(true) });
    case PLAYER_STATES.ENDED:
      // Only a video that played in this load can have ended in it.
      return out(l.started ? [guard(token, { type: 'next' })] : []);
    default:
      return out([]);
  }
}

/** The current video never started: skip it, or pause after too many in a row. */
export function onStall(t: Tracker): Outcome & { skipped: boolean } {
  const dead = t.deadInARow + 1;
  const token = t.load.token;
  if (dead >= MAX_DEAD_IN_A_ROW) {
    return { tracker: { ...t, deadInARow: 0 }, actions: [guard(token, { type: 'pause' })], accepted: true, skipped: false };
  }
  return {
    tracker: { ...t, deadInARow: dead, skippedLoad: token },
    actions: [guard(token, { type: 'next' })],
    accepted: true,
    skipped: true,
  };
}

/**
 * The current video was started again from 0 (a jump to the current row, the
 * same video twice in a row, repeat of a one-track queue). The player only
 * seeks, so if it was playing it may report nothing new: it counts as
 * started, rather than spinning until the stall skip.
 */
export function onRestart(t: Tracker, playerState: PLAYER_STATES | null): Outcome {
  if (playerState !== PLAYER_STATES.PLAYING || t.load.started) return { tracker: t, actions: [], accepted: false };
  return {
    tracker: { ...t, load: { ...t.load, answered: true, started: true } },
    actions: [guard(t.load.token, { type: 'started' })],
    accepted: true,
    firstPlay: true,
  };
}

const STATE_CODES: Record<string, PLAYER_STATES> = {
  '-1': PLAYER_STATES.UNSTARTED,
  '0': PLAYER_STATES.ENDED,
  '1': PLAYER_STATES.PLAYING,
  '2': PLAYER_STATES.PAUSED,
  '3': PLAYER_STATES.BUFFERING,
  '5': PLAYER_STATES.VIDEO_CUED,
};

/**
 * A tagged player event from the page (PLAYER_PAGE_SCRIPT):
 * `digger:state:<code>:<videoId>` or `digger:error:<code>:<videoId>`.
 */
export function parsePlayerEvent(data: unknown): PlayerEvent | null {
  if (typeof data !== 'string') return null;
  const m = /^digger:(state|error):(-?\d+):(.*)$/.exec(data);
  if (!m) return null;
  const videoId = m[3] || null;
  if (m[1] === 'error') return { type: 'error', error: m[2], videoId };
  const state = STATE_CODES[m[2]];
  return state ? { type: 'state', state, videoId } : null;
}
