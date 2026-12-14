export interface Settings {
  /** Skim mode: where in the video playback starts, as a percent. */
  skimStartPercent: number;
  /** Skim mode: seconds before advancing to the next record. */
  skimSeconds: number;
  currency: string;
  showPassed: boolean;
  perfOverlay: boolean;
}

export const defaultSettings: Settings = {
  skimStartPercent: 30,
  skimSeconds: 20,
  currency: 'USD',
  showPassed: false,
  perfOverlay: false,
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
    currency: typeof obj.currency === 'string' && /^[A-Z]{3}$/.test(obj.currency) ? obj.currency : d.currency,
    showPassed: typeof obj.showPassed === 'boolean' ? obj.showPassed : d.showPassed,
    perfOverlay: typeof obj.perfOverlay === 'boolean' ? obj.perfOverlay : d.perfOverlay,
  };
}

export const serializeSettings = (s: Settings): string => JSON.stringify(s);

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
