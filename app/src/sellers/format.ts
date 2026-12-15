import type { Seller } from '../model/types';

export function formatCount(n: number): string {
  return n.toLocaleString('en-US');
}

/** "just now", "2h ago", "3d ago". */
export function relativeTime(iso: string, nowMs: number): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const mins = Math.floor((nowMs - t) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** "99.6% · 1,234 electronic vinyl"; leaves out what isn't known yet. */
export function sellerStats(s: Pick<Seller, 'rating' | 'itemCount'>): string {
  const parts: string[] = [];
  if (s.rating !== null) parts.push(`${Math.round(s.rating * 10) / 10}%`);
  if (s.itemCount !== null) parts.push(`${formatCount(s.itemCount)} electronic vinyl`);
  return parts.join(' · ');
}

export function initials(username: string): string {
  const letters = username.replace(/[^A-Za-z0-9]/g, '');
  return letters.slice(0, 2).toUpperCase() || '?';
}

/** "Synced 2h ago", "Synced 26h ago · stale" or "Not synced". */
export function syncLabel(s: Pick<Seller, 'lastSyncedAt'>, nowMs: number, stale: boolean): string {
  if (!s.lastSyncedAt) return 'Not synced';
  return `Synced ${relativeTime(s.lastSyncedAt, nowMs)}${stale ? ' · stale' : ''}`;
}

/** The seller screen's line: "99.9% positive · Germany · 1,284 electronic vinyl · synced 2h ago". */
export function sellerHeaderLine(s: Pick<Seller, 'rating' | 'country' | 'itemCount' | 'lastSyncedAt'>, nowMs: number): string {
  const parts: string[] = [];
  if (s.rating !== null) parts.push(`${Math.round(s.rating * 10) / 10}% positive`);
  if (s.country) parts.push(s.country);
  if (s.itemCount !== null) parts.push(`${formatCount(s.itemCount)} electronic vinyl`);
  if (s.lastSyncedAt) parts.push(`synced ${relativeTime(s.lastSyncedAt, nowMs)}`);
  return parts.join(' · ');
}
