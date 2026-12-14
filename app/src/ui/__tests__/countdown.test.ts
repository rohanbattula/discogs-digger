import { rateLimitMessage, secondsLeft } from '../countdown';

describe('secondsLeft', () => {
  it('rounds partial seconds up', () => {
    expect(secondsLeft(30_000, 0)).toBe(30);
    expect(secondsLeft(30_000, 100)).toBe(30);
    expect(secondsLeft(30_000, 29_001)).toBe(1);
  });
  it('never goes negative', () => {
    expect(secondsLeft(1000, 5000)).toBe(0);
  });
});

describe('rateLimitMessage', () => {
  it('names the seconds left', () => {
    expect(rateLimitMessage(30)).toBe('Discogs is rate-limiting, resuming in 30s');
  });
  it('says now at zero', () => {
    expect(rateLimitMessage(0)).toBe('Discogs is rate-limiting, resuming now');
  });
});
