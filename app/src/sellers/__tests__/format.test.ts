import { formatCount, initials, relativeTime, sellerHeaderLine, sellerStats, syncLabel } from '../format';

const NOW = Date.parse('2026-12-10T12:00:00Z');

describe('seller formatting', () => {
  it('formats relative times', () => {
    expect(relativeTime('2026-12-10T11:59:40Z', NOW)).toBe('just now');
    expect(relativeTime('2026-12-10T11:15:00Z', NOW)).toBe('45m ago');
    expect(relativeTime('2026-12-10T10:00:00Z', NOW)).toBe('2h ago');
    expect(relativeTime('2026-12-08T12:00:00Z', NOW)).toBe('2d ago');
  });
  it('builds the stats line from what is known', () => {
    expect(sellerStats({ rating: 99.64, itemCount: 1234 })).toBe('99.6% · 1,234 electronic vinyl');
    expect(sellerStats({ rating: null, itemCount: null })).toBe('');
    expect(formatCount(5104)).toBe('5,104');
  });
  it('labels sync state', () => {
    expect(syncLabel({ lastSyncedAt: null }, NOW, true)).toBe('Not synced');
    expect(syncLabel({ lastSyncedAt: '2026-12-09T10:00:00Z' }, NOW, true)).toBe('Synced 26h ago · stale');
    expect(initials('northern_wax')).toBe('NO');
  });
});

describe('sellerHeaderLine', () => {
  it('puts the country after the rating and leaves it out when unknown', () => {
    const base = { rating: 99.9, itemCount: 1284, lastSyncedAt: '2026-12-10T11:00:00Z' };
    expect(sellerHeaderLine({ ...base, country: 'Germany' }, NOW)).toBe('99.9% positive · Germany · 1,284 electronic vinyl · synced 1h ago');
    expect(sellerHeaderLine({ ...base, country: null }, NOW)).toBe('99.9% positive · 1,284 electronic vinyl · synced 1h ago');
  });
});
