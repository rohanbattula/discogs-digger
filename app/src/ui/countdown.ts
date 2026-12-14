/** Whole seconds left until `resumeAt` (epoch ms), never negative. */
export function secondsLeft(resumeAt: number, now: number): number {
  return Math.max(0, Math.ceil((resumeAt - now) / 1000));
}

export const rateLimitMessage = (seconds: number): string =>
  seconds > 0 ? `Discogs is rate-limiting, resuming in ${seconds}s` : 'Discogs is rate-limiting, resuming now';
