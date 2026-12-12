// Small UI preferences kept in localStorage (device settings, not workout data).
import { useEffect, useState } from 'react';

export interface Prefs {
  /** After logging a set in a superset (A1/A2): jump to the partner exercise, or stay on this one. */
  supersetAlternate: boolean;
}

const DEFAULTS: Prefs = { supersetAlternate: false };
const KEY = 'prefs';
const EVENT = 'prefschange';

export function getPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...getPrefs(), [key]: value }));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function usePrefs(): Prefs {
  const [prefs, setPrefs] = useState(getPrefs);
  useEffect(() => {
    const on = () => setPrefs(getPrefs());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return prefs;
}
