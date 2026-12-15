import { isVinylFormat, mapInventoryPage, parseGrade, parseSleeveGrade, releaseFromDiscogs, releaseFromRow } from '../mapping';

describe('grades', () => {
  it.each([
    ['Mint (M)', 'M'],
    ['Near Mint (NM or M-)', 'NM'],
    ['Very Good Plus (VG+)', 'VG+'],
    ['Very Good (VG)', 'VG'],
    ['Good Plus (G+)', 'G+'],
    ['Good (G)', 'G'],
    ['Fair (F)', 'F'],
    ['Poor (P)', 'P'],
    ['NM', 'NM'],
  ])('maps %s', (long, short) => expect(parseGrade(long)).toBe(short));

  it('keeps sleeve extras off the media scale', () => {
    expect(parseGrade('Generic')).toBeNull();
    expect(parseSleeveGrade('Generic')).toBe('Generic');
    expect(parseSleeveGrade('No Cover')).toBe('No Cover');
    expect(parseSleeveGrade('Not Graded')).toBe('Not Graded');
    expect(parseSleeveGrade('Very Good Plus (VG+)')).toBe('VG+');
    expect(parseSleeveGrade(undefined)).toBeNull();
  });
});

describe('isVinylFormat', () => {
  // Real strings from a Discogs inventory page (December 2026).
  it.each([
    '12"',
    '12", EP, RE',
    '7", Single, RE',
    '10", Comp, Ltd, RE, Cle',
    '2x12", Album',
    'LP',
    '2xLP, Album, RE, RM',
    '4xLP, Album, Dlx, RE, 30t',
    'LP + LP, S/Sided, Etch + Album',
    'LP, Album, 180 + CD, Album',
    '12", Tra + 12", Tra + Album, RE',
    'Vinyl, 12", 33 ⅓ RPM',
    'Box Set, Vinyl',
  ])('accepts vinyl: %s', (format) => {
    expect(isVinylFormat(format)).toBe(true);
  });

  it.each(['CD, Album', 'CD, Album, RP, Jew', 'CD, Comp', 'Cassette', 'File, MP3', '', null])(
    'rejects other media: %s',
    (format) => {
      expect(isVinylFormat(format)).toBe(false);
    },
  );
});

describe('mapInventoryPage', () => {
  it('maps a listing', () => {
    const page = mapInventoryPage(
      {
        pagination: { page: 2, pages: 5, items: 480 },
        listings: [
          {
            id: 9,
            status: 'For Sale',
            condition: 'Near Mint (NM or M-)',
            sleeve_condition: 'No Cover',
            comments: 'hi',
            posted: '2026-05-01T10:00:00-07:00',
            price: { value: 14, currency: 'EUR' },
            release: { id: 77, artist: 'A', title: 'T', format: 'Vinyl, 12"', catalog_number: 'X1', thumbnail: 'u' },
          },
        ],
      },
      'wax',
      '2026-12-01T00:00:00.000Z',
    );
    expect(page).toMatchObject({ page: 2, pages: 5, total: 480 });
    expect(page.listings[0]).toMatchObject({
      id: 9,
      seller: 'wax',
      releaseId: 77,
      mediaCondition: 'NM',
      sleeveCondition: 'No Cover',
      price: 14,
      currency: 'EUR',
      catno: 'X1',
      status: 'for_sale',
      release: null,
    });
  });
});

describe('release mappers', () => {
  it('maps a Supabase row, naming styles and pairing videos', () => {
    const info = releaseFromRow(
      {
        id: 1, year: 1999, country: 'UK',
        labels: [{ name: 'L', catno: 'C' }], styles: [1, 99], format_descriptions: ['12"'],
        video_ids: ['a', 'b'], video_titles: ['one'], master_id: 5,
      },
      new Map([[1, 'Techno']]),
    );
    expect(info.styles).toEqual(['Techno']);
    expect(info.videos).toEqual([{ id: 'a', title: 'one' }, { id: 'b', title: '' }]);
    expect(info.masterId).toBe(5);
  });

  it('applies the Electronic + Vinyl check to a Discogs release', () => {
    const base = {
      id: 3, year: 2020, country: 'US', styles: ['House', 'Rock'],
      labels: [{ name: 'L', catno: 'C' }],
      videos: [{ uri: 'https://www.youtube.com/watch?v=abcdefghijk', title: 'v' }, { uri: 'https://x.com/1' }],
    };
    const ok = releaseFromDiscogs(
      { ...base, genres: ['Electronic'], formats: [{ name: 'Vinyl', descriptions: ['12"', 'EP'] }] },
      new Set(['House']),
    );
    expect(ok).toMatchObject({ styles: ['House'], formatDescriptions: ['12"', 'EP'], videos: [{ id: 'abcdefghijk', title: 'v' }] });
    expect(releaseFromDiscogs({ ...base, genres: ['Rock'], formats: [{ name: 'Vinyl' }] })).toBeNull();
    expect(releaseFromDiscogs({ ...base, genres: ['Electronic'], formats: [{ name: 'CD' }] })).toBeNull();
  });

  it('drops a Discogs release whose styles are all excluded, keeps mixed and style-less ones', () => {
    const rel = (styles: string[]) =>
      releaseFromDiscogs({ id: 4, genres: ['Electronic'], formats: [{ name: 'Vinyl' }], styles });
    expect(rel(['Hard Trance', 'Gabber'])).toBeNull();
    expect(rel(['hardcore'])).toBeNull();
    expect(rel(['Hard Trance', 'Techno'])).not.toBeNull();
    expect(rel([])).not.toBeNull();
  });
});
