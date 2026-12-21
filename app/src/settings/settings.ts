export interface Settings {
  /** Skim mode: where in the video playback starts, as a percent. */
  skimStartPercent: number;
  /** Skim mode: seconds before advancing to the next record. */
  skimSeconds: number;
  showPassed: boolean;
  perfOverlay: boolean;
  /** Start every queue with skim mode on. */
  skimByDefault: boolean;
  /** Keep the screen awake while something is playing (FR-5.6). */
  keepAwake: boolean;
  /** Keep playing when the app goes to the background or the screen locks. */
  backgroundPlayback: boolean;
  /**
   * Where Buy opens a listing: the Safari view (default: Google sign-in works
   * there and is remembered) or the in-app WebView sheet, where Google blocks
   * its sign-in page. Stored as buyBrowser so older saved 'builtin' values,
   * which were only ever the old default, don't carry over.
   */
  openListingsIn: 'builtin' | 'safari';
}

export const defaultSettings: Settings = {
  skimStartPercent: 30,
  skimSeconds: 20,
  showPassed: false,
  perfOverlay: false,
  skimByDefault: false,
  keepAwake: true,
  backgroundPlayback: true,
  openListingsIn: 'safari',
};

export const CURRENCIES = ['USD', 'EUR', 'GBP'] as const;
export const SETTINGS_KEY = 'digger.settings.v1';

const clampNumber = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;

/** Reads stored JSON; anything missing or malformed falls back to its default. */
export function parseSettings(raw: string | null | undefined): Settings {
  let obj: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object') obj = parsed as Record<string, unknown>;
  } catch {
    // corrupt value: use defaults
  }
  const d = defaultSettings;
  return {
    skimStartPercent: clampNumber(obj.skimStartPercent, 0, 90, d.skimStartPercent),
    skimSeconds: clampNumber(obj.skimSeconds, 5, 120, d.skimSeconds),
    showPassed: typeof obj.showPassed === 'boolean' ? obj.showPassed : d.showPassed,
    perfOverlay: typeof obj.perfOverlay === 'boolean' ? obj.perfOverlay : d.perfOverlay,
    skimByDefault: typeof obj.skimByDefault === 'boolean' ? obj.skimByDefault : d.skimByDefault,
    keepAwake: typeof obj.keepAwake === 'boolean' ? obj.keepAwake : d.keepAwake,
    backgroundPlayback: typeof obj.backgroundPlayback === 'boolean' ? obj.backgroundPlayback : d.backgroundPlayback,
    openListingsIn: obj.buyBrowser === 'builtin' || obj.buyBrowser === 'safari' ? obj.buyBrowser : d.openListingsIn,
  };
}

export const serializeSettings = ({ openListingsIn, ...rest }: Settings): string =>
  JSON.stringify({ ...rest, buyBrowser: openListingsIn });

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadSettings(store: KeyValueStore): Settings {
  try {
    return parseSettings(store.getItem(SETTINGS_KEY));
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(store: KeyValueStore, s: Settings): void {
  try {
    store.setItem(SETTINGS_KEY, serializeSettings(s));
  } catch {
    // the in-memory value still applies for this session
  }
}
