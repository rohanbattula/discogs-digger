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
