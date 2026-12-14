import { parseSellerInput } from '../parseSellerInput';

const user = (username: string) => ({ kind: 'username', username });

describe('parseSellerInput', () => {
  it.each([
    ['lowfreq_records', 'lowfreq_records'],
    ['  deepcuts_ams  ', 'deepcuts_ams'],
    ['basement-grooves', 'basement-grooves'],
    ['Some.Seller', 'Some.Seller'],
  ])('plain username %s', (input, name) => {
    expect(parseSellerInput(input)).toEqual(user(name));
  });

  it.each([
    'https://www.discogs.com/seller/lowfreq_records/profile',
    'https://www.discogs.com/seller/lowfreq_records',
    'http://discogs.com/seller/lowfreq_records',
    'discogs.com/seller/lowfreq_records',
    'www.discogs.com/seller/lowfreq_records/',
    'https://www.discogs.com/de/seller/lowfreq_records/profile',
    'https://www.discogs.com/fr/seller/lowfreq_records?sort=price',
    'https://www.discogs.com/user/lowfreq_records',
    'https://www.discogs.com/shop/lowfreq_records',
    'https://www.discogs.com/seller/lowfreq_records/mywants#top',
  ])('seller URL %s', (input) => {
    expect(parseSellerInput(input)).toEqual(user('lowfreq_records'));
  });

  it.each([
    ['https://www.discogs.com/sell/item/123456789', 123456789],
    ['discogs.com/sell/item/42', 42],
    ['https://www.discogs.com/de/sell/item/987654321?ev=bp', 987654321],
    ['https://www.discogs.com/sell/item/555-some-slug', 555],
  ])('listing URL %s', (input, id) => {
    expect(parseSellerInput(input)).toEqual({ kind: 'listing', id });
  });

  it.each([
    '',
    '   ',
    'two words',
    'https://example.com/seller/lowfreq_records',
    'https://www.discogs.com/',
    'https://www.discogs.com/release/12345-Some-Release',
    'https://www.discogs.com/seller/',
    'https://www.discogs.com/sell/item/abc',
    'https://notdiscogs.com/seller/x',
    '@@@',
  ])('invalid: %p', (input) => {
    expect(parseSellerInput(input)).toEqual({ kind: 'invalid' });
  });
});
