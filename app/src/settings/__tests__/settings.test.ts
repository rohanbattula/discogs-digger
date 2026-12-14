import {
  defaultSettings,
  KeyValueStore,
  loadSettings,
  parseSettings,
  saveSettings,
  SETTINGS_KEY,
} from '../settings';

function fakeStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('parseSettings', () => {
  it('uses the documented defaults', () => {
    expect(parseSettings(null)).toEqual({
      skimStartPercent: 30,
      skimSeconds: 20,
      currency: 'USD',
      showPassed: false,
      perfOverlay: false,
    });
  });
  it('keeps valid stored values', () => {
    const s = parseSettings(JSON.stringify({ skimStartPercent: 50, skimSeconds: 30, currency: 'EUR', showPassed: true, perfOverlay: true }));
    expect(s).toEqual({ skimStartPercent: 50, skimSeconds: 30, currency: 'EUR', showPassed: true, perfOverlay: true });
  });
  it('falls back per field on bad values and clamps numbers', () => {
    const s = parseSettings(JSON.stringify({ skimStartPercent: 500, skimSeconds: 'x', currency: 'euro', showPassed: 1 }));
    expect(s.skimStartPercent).toBe(90);
    expect(s.skimSeconds).toBe(20);
    expect(s.currency).toBe('USD');
    expect(s.showPassed).toBe(false);
  });
  it('survives corrupt JSON', () => {
    expect(parseSettings('{nope')).toEqual(defaultSettings);
  });
});

describe('load and save', () => {
  it('round-trips through the store', () => {
    const store = fakeStore();
    saveSettings(store, { ...defaultSettings, currency: 'GBP' });
    expect(store.data[SETTINGS_KEY]).toBeDefined();
    expect(loadSettings(store).currency).toBe('GBP');
  });
  it('does not throw when the store fails', () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('x');
      },
      setItem: () => {
        throw new Error('x');
      },
    };
    expect(loadSettings(broken)).toEqual(defaultSettings);
    expect(() => saveSettings(broken, defaultSettings)).not.toThrow();
  });
});
