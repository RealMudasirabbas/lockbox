// App preferences. Not secret, so they live in localStorage (the vault itself is in IndexedDB, encrypted).
export interface Settings {
  autoLockMinutes: number; // lock after this long without activity
  clipboardSeconds: number; // copied secrets are cleared from the clipboard after this
}

export const DEFAULT_SETTINGS: Settings = { autoLockMinutes: 5, clipboardSeconds: 20 };
const KEY = 'lockbox:settings';

export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode: settings just won't persist */
  }
}
