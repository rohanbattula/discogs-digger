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
      showPassed: false,
      perfOverlay: false,
      skimByDefault: false,
      keepAwake: true,
      backgroundPlayback: true,
      openListingsIn: 'safari',
    });
  });
  it('keeps valid stored values', () => {
    const stored = {
      skimStartPercent: 50,
      skimSeconds: 30,
      showPassed: true,
      perfOverlay: true,
      skimByDefault: true,
      keepAwake: false,
      backgroundPlayback: false,
    };
    expect(parseSettings(JSON.stringify({ ...stored, buyBrowser: 'builtin' }))).toEqual({ ...stored, openListingsIn: 'builtin' });
  });
  it('ignores the old Buy browser key, whose builtin was only ever the old default', () => {
    expect(parseSettings(JSON.stringify({ openListingsIn: 'builtin' })).openListingsIn).toBe('safari');
  });
  it('falls back per field on bad values and clamps numbers', () => {
    const s = parseSettings(JSON.stringify({ skimStartPercent: 500, skimSeconds: 'x', showPassed: 1 }));
    expect(s.skimStartPercent).toBe(90);
    expect(s.skimSeconds).toBe(20);
    expect(s.showPassed).toBe(false);
  });
  it('survives corrupt JSON', () => {
    expect(parseSettings('{nope')).toEqual(defaultSettings);
  });
});

describe('load and save', () => {
  it('round-trips through the store', () => {
    const store = fakeStore();
    saveSettings(store, { ...defaultSettings, skimSeconds: 45 });
    expect(store.data[SETTINGS_KEY]).toBeDefined();
    expect(loadSettings(store).skimSeconds).toBe(45);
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
