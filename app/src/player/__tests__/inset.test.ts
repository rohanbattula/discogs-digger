import { miniPlayerPlace } from '../inset';

describe('miniPlayerPlace', () => {
  it('sits above the tab bar on tab screens and above the home indicator elsewhere', () => {
    expect(miniPlayerPlace(['(tabs)', 'crate'], true)).toBe('tabs');
    expect(miniPlayerPlace(['seller', '[username]'], true)).toBe('stack');
    expect(miniPlayerPlace(['release', '[id]'], true)).toBe('stack');
  });

  it('is absent without a queue and on the full-screen routes', () => {
    expect(miniPlayerPlace(['(tabs)'], false)).toBe('hidden');
    for (const r of ['now-playing', 'queue', 'buy', 'sign-in', 'add-seller']) {
      expect(miniPlayerPlace([r], true)).toBe('hidden');
    }
  });
});
