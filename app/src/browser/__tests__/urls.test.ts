import { CART_URL, externalUrl, listingUrl } from '../urls';

describe('listingUrl', () => {
  it('builds the sell/item page', () => {
    expect(listingUrl('1234567')).toBe('https://www.discogs.com/sell/item/1234567');
  });
  it('rejects ids that are not plain numbers', () => {
    expect(listingUrl(undefined)).toBeNull();
    expect(listingUrl('')).toBeNull();
    expect(listingUrl('12/../x')).toBeNull();
    expect(listingUrl('abc')).toBeNull();
  });
});

describe('externalUrl', () => {
  const fallback = 'https://www.discogs.com/sell/item/1';
  it('uses the current page when it is on discogs.com', () => {
    expect(externalUrl(CART_URL, fallback)).toBe(CART_URL);
  });
  it('falls back for other hosts or no url', () => {
    expect(externalUrl('https://evil.example/discogs.com', fallback)).toBe(fallback);
    expect(externalUrl('http://www.discogs.com/x', fallback)).toBe(fallback);
    expect(externalUrl(undefined, fallback)).toBe(fallback);
  });
});
