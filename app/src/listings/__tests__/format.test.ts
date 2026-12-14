import { listing as makeListing } from '../../db/testing';
import { conditionLine, heardReleaseIdsFor, isNewSince, styleChips } from '../format';

describe('isNewSince', () => {
  it('is false without a previous visit', () => {
    expect(isNewSince('2026-01-02T00:00:00Z', null)).toBe(false);
  });
  it('is true only for listings first seen after the visit', () => {
    expect(isNewSince('2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z')).toBe(true);
    expect(isNewSince('2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')).toBe(false);
    expect(isNewSince('2025-12-31T00:00:00Z', '2026-01-01T00:00:00Z')).toBe(false);
  });
  it('ignores bad dates', () => {
    expect(isNewSince('nope', '2026-01-01T00:00:00Z')).toBe(false);
  });
});

describe('conditionLine', () => {
  it('joins media and sleeve', () => {
    expect(conditionLine({ mediaCondition: 'NM', sleeveCondition: 'VG+' })).toBe('NM / VG+');
    expect(conditionLine({ mediaCondition: 'NM', sleeveCondition: null })).toBe('NM');
  });
});

describe('styleChips', () => {
  it('is empty while the release is unknown', () => {
    expect(styleChips({ release: null })).toEqual([]);
  });
});

describe('heardReleaseIdsFor', () => {
  it('maps heard listings to releases', () => {
    const a = makeListing(1, { releaseId: 10 });
    const b = makeListing(2, { releaseId: 20 });
    expect([...heardReleaseIdsFor([a, b], new Set([2]))]).toEqual([20]);
  });
});
