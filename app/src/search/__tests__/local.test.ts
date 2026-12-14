import { listing } from '../../db/testing';
import { addRecent, buildIndex, parseRecent, searchIndex } from '../local';

const price = (l: { price: number }) => l.price;

describe('searchIndex', () => {
  const index = buildIndex([
    listing(1, { artist: 'Aphex Twin', title: 'Windowlicker', releaseId: 7, seller: 'a', price: 20, catno: 'WAP105' }),
    listing(2, { artist: 'Aphex Twin', title: 'Windowlicker', releaseId: 7, seller: 'b', price: 12 }),
    listing(3, { artist: 'Boards of Canada', title: 'Roygbiv', releaseId: 8, price: 9 }),
    listing(4, { artist: 'Aphex Twin', title: 'Gone', releaseId: 9, status: 'sold' }),
  ]);
  it('groups copies by release, cheapest first', () => {
    const { hits } = searchIndex(index, 'aphex', price);
    expect(hits).toHaveLength(1);
    expect(hits[0].copies.map((c) => c.id)).toEqual([2, 1]);
  });
  it('needs every word and matches catalog numbers and labels', () => {
    expect(searchIndex(index, 'aphex roy', price).hits).toHaveLength(0);
    expect(searchIndex(index, 'wap105', price).hits).toHaveLength(1);
    const withLabel = buildIndex([
      listing(5, { release: { id: 50, year: null, country: null, labels: [{ name: 'Warp', catno: 'WAP1' }], styles: [], formatDescriptions: [], videos: [], masterId: null } }),
    ]);
    expect(searchIndex(withLabel, 'warp', price).hits).toHaveLength(1);
  });
  it('ignores accents, sold listings and one-letter queries', () => {
    expect(searchIndex(buildIndex([listing(6, { artist: 'Étienne' })]), 'etienne', price).hits).toHaveLength(1);
    expect(searchIndex(index, 'gone', price).hits).toHaveLength(0);
    expect(searchIndex(index, 'a', price).hits).toHaveLength(0);
  });
});

describe('recent searches', () => {
  it('puts the newest first without duplicates and caps the list', () => {
    expect(addRecent(['bb', 'aa'], 'AA')).toEqual(['AA', 'bb']);
    expect(addRecent(['a'], ' ')).toEqual(['a']);
    expect(addRecent(Array.from({ length: 8 }, (_, i) => `q${i}`), 'new')).toHaveLength(8);
  });
  it('survives bad storage', () => {
    expect(parseRecent('{x')).toEqual([]);
    expect(parseRecent('["a",1]')).toEqual(['a']);
  });
});
