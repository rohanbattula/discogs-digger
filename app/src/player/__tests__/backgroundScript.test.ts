import { BACKGROUND_SCRIPT, parsePageCommand } from '../backgroundScript';

describe('BACKGROUND_SCRIPT', () => {
  it('is valid JavaScript', () => {
    expect(() => new Function(BACKGROUND_SCRIPT)).not.toThrow();
  });
});

describe('parsePageCommand', () => {
  it('reads next and previous from the page', () => {
    expect(parsePageCommand('digger:next')).toBe('next');
    expect(parsePageCommand('digger:previous')).toBe('previous');
  });
  it('ignores real quality changes and anything else', () => {
    expect(parsePageCommand('medium')).toBeNull();
    expect(parsePageCommand('digger:other')).toBeNull();
    expect(parsePageCommand(undefined)).toBeNull();
  });
});
