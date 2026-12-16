/**
 * FR-5.9 / NFR-8: two YouTube players. One plays; the other loads the next
 * video muted, pauses as soon as it is playing (so its stream is buffered),
 * and takes over when the queue advances. The playing iframe is never
 * remounted (NFR-9). Only while the app is in front: away, the playing
 * player loads each video itself, which is what keeps audio going.
 */
export const PRELOAD_NEXT_VIDEO = true;

export type SlotPhase = "idle" | "warming" | "warm";

export interface SlotState {
  /** Which of the two players is the audible one. */
  active: 0 | 1;
  /** Video each player was last given; kept once set (never cleared). */
  vid: [string | null, string | null];
  /** idle: holds whatever it last had; warming: loading muted; warm: buffered and paused. */
  phase: [SlotPhase, SlotPhase];
}

export const initialSlots: SlotState = {
  active: 0,
  vid: [null, null],
  phase: ["idle", "idle"],
};

/**
 * Where each player stands once `curId` is the video to play and `nextId`
 * the one to buffer (null: nothing to buffer yet). Pure; returns `prev`
 * itself when nothing changes.
 */
export function assignSlots(
  prev: SlotState,
  curId: string | null,
  nextId: string | null,
  preload: boolean = PRELOAD_NEXT_VIDEO,
  /** False keeps the playing player even when the other one is warm. */
  swap: boolean = true,
): SlotState {
  let { active } = prev;
  const vid: [string | null, string | null] = [prev.vid[0], prev.vid[1]];
  const phase: [SlotPhase, SlotPhase] = [prev.phase[0], prev.phase[1]];
  let standby: 0 | 1 = active === 0 ? 1 : 0;

  if (curId !== null && vid[active] !== curId) {
    if (swap && vid[standby] === curId && phase[standby] === "warm") {
      // The preloaded player takes over; the one that played goes quiet.
      phase[active] = "idle";
      active = standby;
      standby = active === 0 ? 1 : 0;
    } else {
      vid[active] = curId;
    }
    phase[active] = "idle";
  }

  if (
    preload &&
    nextId !== null &&
    nextId !== vid[active] &&
    vid[standby] !== nextId
  ) {
    vid[standby] = nextId;
    phase[standby] = "warming";
  }

  const same =
    active === prev.active &&
    vid[0] === prev.vid[0] &&
    vid[1] === prev.vid[1] &&
    phase[0] === prev.phase[0] &&
    phase[1] === prev.phase[1];
  return same ? prev : { active, vid, phase };
}

/** The standby player reported PLAYING for its video: it is buffered, so pause it. */
export function markWarm(prev: SlotState, slot: 0 | 1): SlotState {
  if (prev.phase[slot] !== "warming" || prev.active === slot) return prev;
  const phase: [SlotPhase, SlotPhase] = [prev.phase[0], prev.phase[1]];
  phase[slot] = "warm";
  return { ...prev, phase };
}

/** The standby player can't play its video: forget it so the swap path is not taken. */
export function markFailed(prev: SlotState, slot: 0 | 1): SlotState {
  if (prev.active === slot) return prev;
  const phase: [SlotPhase, SlotPhase] = [prev.phase[0], prev.phase[1]];
  phase[slot] = "idle";
  return { ...prev, phase };
}

/**
 * The player that took over didn't start: go back to the other one and load
 * the video there, as without preloading.
 */
export function abandonSwap(prev: SlotState): SlotState {
  const other: 0 | 1 = prev.active === 0 ? 1 : 0;
  const vid: [string | null, string | null] = [prev.vid[0], prev.vid[1]];
  vid[other] = prev.vid[prev.active];
  return { active: other, vid, phase: ["idle", "idle"] };
}

/** The player that took over must start within this long, or the other one loads the video. */
export const HANDOVER_MS = 1500;

/**
 * Watches a swap: after the playing player changes, the one that took over
 * must report PLAYING or BUFFERING for its video within HANDOVER_MS of being
 * asked to play, or `abandon` runs and the other player loads the video
 * (abandonSwap), so a skip never hangs. Only that player's reports about that
 * video count. A skip to another video on it (a plain load) ends the wait; a
 * pause stops the clock, and playing again starts a full window.
 */
export class HandOverWatch {
  private waiting: { slot: 0 | 1; videoId: string } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private playing = false;

  constructor(
    private readonly abandon: () => void,
    private readonly ms: number = HANDOVER_MS,
  ) {}

  /** Whether the playing player is asked to play. */
  setPlaying(playing: boolean): void {
    this.playing = playing;
    if (!playing) this.clearTimer();
    else if (this.waiting && !this.timer) this.arm();
  }

  /** After each change of slots; `abandoned` when the change is abandonSwap's own. */
  update(prev: SlotState, next: SlotState, abandoned: boolean): void {
    const swapped = next.active !== prev.active;
    const videoId = next.vid[next.active];
    if (swapped && !abandoned && videoId) {
      this.stop();
      this.waiting = { slot: next.active, videoId };
      if (this.playing) this.arm();
    } else if (swapped || (this.waiting && videoId !== this.waiting.videoId)) {
      this.stop();
    }
  }

  /** The playing player reported PLAYING or BUFFERING for `videoId`. */
  started(slot: 0 | 1, videoId: string | null): void {
    if (this.waiting && slot === this.waiting.slot && videoId === this.waiting.videoId) this.stop();
  }

  stop(): void {
    this.clearTimer();
    this.waiting = null;
  }

  private arm(): void {
    this.timer = setTimeout(() => {
      this.timer = null;
      this.waiting = null;
      this.abandon();
    }, this.ms);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
