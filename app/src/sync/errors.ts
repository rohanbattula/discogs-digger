import { AbortError, AuthExpiredError, DiscogsHttpError, NetworkError } from '../discogs/queue';

export interface SyncIssue {
  /** Plain language, no trailing period: "Discogs didn't answer". */
  reason: string;
  /** False when waiting won't help (signed out, or Discogs refused the request). */
  retryable: boolean;
}

export const LOOKUP_FAILED: SyncIssue = { reason: "Release details didn't load", retryable: true };

/** What went wrong with a sync, for the header and the banner (FR-8.10); never a raw error message. */
export function describeSyncError(e: unknown): SyncIssue {
  if (e instanceof NetworkError) return { reason: "You're offline", retryable: true };
  if (e instanceof AuthExpiredError) return { reason: 'Your Discogs session expired', retryable: false };
  if (e instanceof DiscogsHttpError) {
    if (e.status === 429) return { reason: 'Discogs is rate-limiting', retryable: true };
    if (e.status >= 500) return { reason: "Discogs didn't answer", retryable: true };
    return { reason: 'Discogs refused the request', retryable: false };
  }
  if (e instanceof AbortError) return { reason: 'Sync stopped', retryable: false };
  return { reason: "Sync didn't finish", retryable: true };
}
