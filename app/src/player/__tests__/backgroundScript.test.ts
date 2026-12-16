import type { QueueItem } from '../../model/types';
import {
  BACKGROUND_SCRIPT,
  nowPlayingOf,
  nowPlayingVolume,
  parsePageCommand,
  STANDBY_VOLUME,
} from '../backgroundScript';

const item: QueueItem = {
  key: '1:abc',
  listingId: 1,
  releaseId: 2,
  seller: 'shop',
  artist: 'DJ Abstract',
  title: 'You Used To Know',
  thumb: 'https://img.example/cover.jpg',
  video: { id: 'abc', title: 'Just A Dream' },
  trackIndex: 1,
  trackCount: 3,
  price: 10,
  currency: 'USD',
  mediaCondition: null,
  sleeveCondition: null,
};

describe('BACKGROUND_SCRIPT', () => {
  it('is valid JavaScript', () => {
    expect(() => new Function(BACKGROUND_SCRIPT)).not.toThrow();
  });
});

describe('parsePageCommand', () => {
  it('reads the lock screen commands from the page', () => {
    expect(parsePageCommand('digger:next')).toBe('next');
    expect(parsePageCommand('digger:previous')).toBe('previous');
    expect(parsePageCommand('digger:play')).toBe('play');
    expect(parsePageCommand('digger:pause')).toBe('pause');
  });
  it('ignores real quality changes and anything else', () => {
    expect(parsePageCommand('medium')).toBeNull();
    expect(parsePageCommand('digger:other')).toBeNull();
    expect(parsePageCommand(undefined)).toBeNull();
  });
});

describe('nowPlayingOf', () => {
  it('shows the track over the artist, the release and its cover', () => {
    expect(nowPlayingOf(item)).toEqual({
      title: 'Just A Dream',
      artist: 'DJ Abstract',
      album: 'You Used To Know',
      artwork: [{ src: 'https://img.example/cover.jpg' }],
    });
  });
  it('falls back to the release title and no artwork', () => {
    const bare: QueueItem = { ...item, thumb: null, video: { id: 'abc', title: '' } };
    expect(nowPlayingOf(bare)).toMatchObject({ title: 'You Used To Know', artwork: [] });
  });
});

describe('nowPlayingVolume', () => {
  it('carries the record for the page in the volume message', () => {
    expect(nowPlayingVolume(item)).toEqual({ diggerNowPlaying: nowPlayingOf(item) });
    expect(nowPlayingVolume(null)).toBeUndefined();
  });
  it('tells the preloading player it has no record, so it stays off the lock screen', () => {
    expect(STANDBY_VOLUME).toEqual({ diggerNowPlaying: null });
  });
});
