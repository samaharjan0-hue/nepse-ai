import { useCallback, useEffect, useState } from 'react';

const THEME_KEY = 'nepse.theme';
const WATCHLIST_KEY = 'nepse.watchlist';
const THEME_EVENT = 'nepse:theme-change';
const WATCHLIST_EVENT = 'nepse:watchlist-change';

export type Theme = 'dark' | 'light';

export function getTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b1220' : '#f8fafc');
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => getTheme());

  useEffect(() => {
    const onChange = () => setThemeState(getTheme());
    window.addEventListener(THEME_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(THEME_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);

  const setTheme = useCallback((next: Theme) => {
    applyTheme(next);
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
  }, [setTheme]);

  return { theme, isDark: theme === 'dark', setTheme, toggleTheme };
}

function readWatchlist(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      return [...new Set(arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((s) => s.toUpperCase()))];
    }
  } catch {
    /* ignore */
  }
  return [];
}

function writeWatchlist(list: string[]) {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(WATCHLIST_EVENT));
}

export function useWatchlist() {
  const [symbols, setSymbols] = useState<string[]>(() => readWatchlist());

  useEffect(() => {
    const sync = () => setSymbols(readWatchlist());
    window.addEventListener(WATCHLIST_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(WATCHLIST_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const has = useCallback((sym: string) => symbols.includes(sym.toUpperCase()), [symbols]);

  const toggle = useCallback((sym: string) => {
    const s = sym.toUpperCase();
    const cur = readWatchlist();
    const next = cur.includes(s) ? cur.filter((x) => x !== s) : [s, ...cur];
    writeWatchlist(next);
    setSymbols(next);
  }, []);

  const add = useCallback((sym: string) => {
    const s = sym.toUpperCase();
    const cur = readWatchlist();
    if (!cur.includes(s)) {
      const next = [s, ...cur];
      writeWatchlist(next);
      setSymbols(next);
    }
  }, []);

  const remove = useCallback((sym: string) => {
    const s = sym.toUpperCase();
    const next = readWatchlist().filter((x) => x !== s);
    writeWatchlist(next);
    setSymbols(next);
  }, []);

  return { symbols, has, toggle, add, remove };
}
