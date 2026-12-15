import type { DiscogsClient } from '../../discogs/client';
import { matchVideos, parseRelease, youTubeId, conditionText, releaseQuery, type ReleaseKv } from '../release';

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
    expect(getJson).toHaveBeenCalledWith('/releases/42', { signal: undefined });
  });

  it('passes the abort signal on (NFR-11)', async () => {
    const getJson = jest.fn(async () => ({ title: 'T' }));
    const client = { request: jest.fn(), getJson } as unknown as DiscogsClient;
    const ac = new AbortController();
    await releaseQuery(client, 42).queryFn({ signal: ac.signal });
    expect(getJson).toHaveBeenCalledWith('/releases/42', { signal: ac.signal });
  });

  it('keeps the parsed release in the store and opens from it next time (NFR-13)', async () => {
    const data = new Map<string, string>();
    const kv: ReleaseKv = { getKv: async (k) => data.get(k) ?? null, setKv: async (k, v) => void data.set(k, v) };
    const getJson = jest.fn(async () => ({ title: 'T', artists: [{ name: 'A' }], tracklist: [{ position: 'A1', title: 'One' }] }));
    const client = { request: jest.fn(), getJson } as unknown as DiscogsClient;
    const first = await releaseQuery(client, 42, kv).queryFn();
    await Promise.resolve();
    expect(data.size).toBe(1);
    getJson.mockRejectedValue(new Error('offline'));
    const again = await releaseQuery(client, 42, kv).queryFn();
    expect(again).toEqual(first);
    expect(getJson).toHaveBeenCalledTimes(1);
  });

  it('ignores a stored value that is not a release', async () => {
    const kv: ReleaseKv = { getKv: async () => '{"id":7}', setKv: async () => {} };
    const getJson = jest.fn(async () => ({ title: 'T' }));
    const client = { request: jest.fn(), getJson } as unknown as DiscogsClient;
    expect((await releaseQuery(client, 42, kv).queryFn()).title).toBe('T');
  });
});
