// Light / dark theme. The choice is a display preference, so it lives in localStorage
// (read before first paint by the inline script in index.html), not in the workout database.
import { useEffect, useState } from 'react';

export type ThemePref = 'dark' | 'light' | 'system';
export type Theme = 'dark' | 'light';

const KEY = 'theme';
const EVENT = 'themechange';
const media = () => window.matchMedia('(prefers-color-scheme: light)');

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* private mode */
  }
  return 'dark';
}

export function resolveTheme(pref: ThemePref): Theme {
  if (pref === 'system') return media().matches ? 'light' : 'dark';
  return pref;
}

export function applyTheme(pref = getThemePref()): Theme {
  const theme = resolveTheme(pref);
  document.documentElement.dataset.theme = theme;
  const bg = theme === 'light' ? '#f2f2f4' : '#0b0b0b';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  window.dispatchEvent(new Event(EVENT));
  return theme;
}

export function setThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(KEY, pref);
  } catch {
    /* ignore */
  }
  applyTheme(pref);
}

/** Call once at startup: applies the theme and follows the phone's setting when "Match phone" is chosen. */
export function initTheme(): void {
  applyTheme();
  media().addEventListener('change', () => {
    if (getThemePref() === 'system') applyTheme('system');
  });
}

export function useTheme(): { pref: ThemePref; theme: Theme; setPref: (p: ThemePref) => void } {
  const read = () => ({ pref: getThemePref(), theme: resolveTheme(getThemePref()) });
  const [state, setState] = useState(read);
  useEffect(() => {
    const on = () => setState(read());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return { ...state, setPref: setThemePref };
}

/** Chart colours per theme (validated categorical slots 1–3 + chart chrome). */
export const CHART_COLORS = {
  dark: {
    s1: '#338ced', s2: '#e76624', s3: '#00a888',
    surface: '#191919', grid: '#303030', axis: '#474747', ink: '#efefef', muted: '#9c9c9c',
    hover: 'rgba(255,255,255,0.05)',
  },
  light: {
    s1: '#257de0', s2: '#f47230', s3: '#00b894',
    surface: '#ffffff', grid: '#e7e7e7', axis: '#c2c2c2', ink: '#191919', muted: '#666666',
    hover: 'rgba(0,0,0,0.04)',
  },
} as const;

export type ChartColors = (typeof CHART_COLORS)[Theme];

export function useChartColors(): ChartColors {
  return CHART_COLORS[useTheme().theme];
}
