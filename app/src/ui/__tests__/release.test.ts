import type { DiscogsClient } from '../../discogs/client';
import { matchVideos, parseRelease, youTubeId, conditionText, releaseQuery } from '../release';

describe('youTubeId', () => {
  it('reads watch, short and embed links', () => {
    expect(youTubeId('https://www.youtube.com/watch?v=abcDEF12345')).toBe('abcDEF12345');
    expect(youTubeId('https://www.youtube.com/watch?feature=x&v=abcDEF12345')).toBe('abcDEF12345');
    expect(youTubeId('https://youtu.be/abcDEF12345')).toBe('abcDEF12345');
    expect(youTubeId('https://www.youtube.com/embed/abcDEF12345')).toBe('abcDEF12345');
  });
  it('rejects other links', () => {
    expect(youTubeId('https://example.com/watch?v=abcDEF12345')).toBeNull();
    expect(youTubeId(undefined)).toBeNull();
  });
});

describe('matchVideos', () => {
  const videos = [
    { videoId: 'aaaaaaaaaaa', title: 'Halden Rue - Subsurface (Original Mix)' },
    { videoId: 'bbbbbbbbbbb', title: 'Ballast' },
    { videoId: 'ccccccccccc', title: 'Full EP preview' },
  ];
  it('matches by title, once each, and returns the rest', () => {
    const r = matchVideos([{ title: 'Subsurface' }, { title: 'Ballast' }, { title: 'Undertow' }], videos);
    expect(r.byTrack).toEqual(['aaaaaaaaaaa', 'bbbbbbbbbbb', undefined]);
    expect(r.unmatched.map((v) => v.videoId)).toEqual(['ccccccccccc']);
  });
});

describe('parseRelease', () => {
  const raw = {
    title: 'Subsurface EP',
    artists: [{ name: 'Halden Rue (2)' }],
    labels: [{ name: 'Morrow Tone', catno: 'MT-014' }],
    year: 2003,
    country: 'Germany',
    formats: [{ name: 'Vinyl', qty: '2', descriptions: ['12"', 'EP'] }],
    images: [{ uri: 'https://img/1.jpg' }, { uri150: 'https://img/2.jpg' }, {}],
    tracklist: [
      { position: '', title: 'Side A', type_: 'heading' },
      { position: 'A1', title: 'Subsurface', duration: '6:12', type_: 'track' },
    ],
    videos: [
      { uri: 'https://www.youtube.com/watch?v=abcDEF12345', title: 'Subsurface' },
      { uri: 'https://www.youtube.com/watch?v=abcDEF12345', title: 'dupe' },
      { uri: 'https://vimeo.com/1', title: 'x' },
    ],
  };
  it('maps the fields the screen shows', () => {
    const r = parseRelease(raw, 42);
    expect(r).toMatchObject({
      artist: 'Halden Rue',
      label: 'Morrow Tone',
      catno: 'MT-014',
      year: 2003,
      country: 'Germany',
      formats: ['2×Vinyl', '12"', 'EP'],
      images: ['https://img/1.jpg', 'https://img/2.jpg'],
      discogsUrl: 'https://www.discogs.com/release/42',
    });
    expect(r.tracklist).toEqual([{ position: 'A1', title: 'Subsurface', duration: '6:12', videoId: 'abcDEF12345' }]);
    expect(r.otherVideos).toEqual([]);
  });
  it('copes with an empty response', () => {
    expect(parseRelease({}, 1).tracklist).toEqual([]);
  });
});

describe('conditionText and releaseQuery', () => {
  it('joins the grades it has', () => {
    expect(conditionText({ mediaCondition: 'VG+', sleeveCondition: 'VG' })).toBe('VG+ / VG');
    expect(conditionText({ mediaCondition: 'NM', sleeveCondition: null })).toBe('NM');
  });
  it('keys the query by numeric release id so prefetching shares it', async () => {
    const getJson = jest.fn(async () => ({ title: 'T', artists: [{ name: 'A' }] }));
    const client = { request: jest.fn(), getJson } as unknown as DiscogsClient;
    const q = releaseQuery(client, 42);
    expect(q.queryKey).toEqual(['release', 42]);
    expect((await q.queryFn()).title).toBe('T');
    expect(getJson).toHaveBeenCalledWith('/releases/42');
  });
});
