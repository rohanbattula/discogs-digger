import { abandonSwap, assignSlots, initialSlots, markFailed, markWarm } from "../slots";

describe("slots", () => {
  it("loads the current video on the active player and buffers the next on the other", () => {
    const s = assignSlots(initialSlots, "a", "b", true);
    expect(s).toMatchObject({
      active: 0,
      vid: ["a", "b"],
      phase: ["idle", "warming"],
    });
  });

  it("waits to buffer while nothing is requested", () => {
    expect(assignSlots(initialSlots, "a", null, true)).toMatchObject({
      vid: ["a", null],
      phase: ["idle", "idle"],
    });
  });

  it("swaps players when the next video is warm", () => {
    const warm = markWarm(assignSlots(initialSlots, "a", "b", true), 1);
    const s = assignSlots(warm, "b", "c", true);
    expect(s.active).toBe(1);
    expect(s.vid).toEqual(["c", "b"]);
    expect(s.phase).toEqual(["warming", "idle"]);
  });

  it("loads on the active player when the next video is not warm", () => {
    const s = assignSlots(assignSlots(initialSlots, "a", "b"), "b", null, true);
    expect(s.active).toBe(0);
    expect(s.vid[0]).toBe("b");
  });

  it("does not swap to a video that failed", () => {
    const failed = markFailed(assignSlots(initialSlots, "a", "b", true), 1);
    expect(assignSlots(failed, "a", "b", true)).toBe(failed);
    expect(assignSlots(failed, "b", null, true).active).toBe(0);
  });

  it("returns the same state when nothing changes", () => {
    const s = assignSlots(initialSlots, "a", "b", true);
    expect(assignSlots(s, "a", "b", true)).toBe(s);
  });

  it("keeps the playing player when swapping isn't allowed", () => {
    const warm = markWarm(assignSlots(initialSlots, "a", "b", true), 1);
    const s = assignSlots(warm, "b", null, true, false);
    expect(s.active).toBe(0);
    expect(s.vid[0]).toBe("b");
  });

  it("goes back to the other player when the one that took over doesn't start", () => {
    const warm = markWarm(assignSlots(initialSlots, "a", "b", true), 1);
    const swapped = assignSlots(warm, "b", "c", true);
    const s = abandonSwap(swapped);
    expect(s).toEqual({ active: 0, vid: ["b", "b"], phase: ["idle", "idle"] });
    // Nothing warm: the next skip loads on the playing player.
    expect(assignSlots(s, "c", null, true).active).toBe(0);
  });

  it("a second skip during the hand-over loads on the new player, and the fallback carries it", () => {
    const warm = markWarm(assignSlots(initialSlots, "a", "b", true), 1);
    const swapped = assignSlots(warm, "b", null, true);
    expect(swapped.active).toBe(1);
    // Next again before b has started: c goes to the player that took over.
    const again = assignSlots(swapped, "c", null, true);
    expect(again).toMatchObject({ active: 1, vid: ["a", "c"] });
    // That player doesn't start in time: the other one loads c, not b.
    const back = abandonSwap(again);
    expect(back).toEqual({ active: 0, vid: ["c", "c"], phase: ["idle", "idle"] });
  });
});
