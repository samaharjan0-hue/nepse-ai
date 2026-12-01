import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2, Search, TrendingUp, X } from 'lucide-react';
import { useSearch } from '../api/hooks';
import { cn } from '../lib/format';

function useDebounced(value: string, delay = 200) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const debounced = useDebounced(query.trim(), 180);
  const { data: results = [], isFetching } = useSearch(debounced);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setSelected(0);
  }, [debounced, results.length]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const goTo = (symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    onClose();
    navigate(`/stock/${encodeURIComponent(clean)}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected((s) => (results.length ? (s + 1) % results.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((s) => (results.length ? (s - 1 + results.length) % results.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[selected]) {
        goTo(results[selected].symbol);
      } else if (query.trim()) {
        goTo(query.trim());
      }
    }
  };

  const popular = ['NABIL', 'NICA', 'NTC', 'UPPER', 'SHIVM', 'NLIC', 'HIDCL', 'GBIME'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 p-3 pt-14 backdrop-blur-sm sm:pt-20"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search NEPSE stock symbol or company name (e.g. NABIL, Nabil Bank)..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
          />
          {isFetching && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-500" />}
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="hidden rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 sm:inline-block dark:border-slate-700"
          >
            ESC
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {!debounced ? (
            <div className="p-2">
              <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Quick Symbols
              </p>
              <div className="flex flex-wrap gap-1.5 px-1">
                {popular.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => goTo(sym)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-sky-400 hover:text-sky-600 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-sky-500 dark:hover:text-sky-400 cursor-pointer"
                  >
                    <TrendingUp className="h-3 w-3 text-sky-500" />
                    {sym}
                  </button>
                ))}
              </div>
            </div>
          ) : results.length > 0 ? (
            <ul className="space-y-0.5">
              {results.map((item, idx) => (
                <li key={item.symbol}>
                  <button
                    type="button"
                    onClick={() => goTo(item.symbol)}
                    onMouseEnter={() => setSelected(idx)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer',
                      idx === selected
                        ? 'bg-sky-500/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold tracking-tight">{item.symbol}</span>
                        {item.sector && (
                          <span className="truncate rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                            {item.sector}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{item.name}</p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 opacity-60" />
                  </button>
                </li>
              ))}
            </ul>
          ) : !isFetching ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">No stocks found for "{debounced}"</p>
              <button
                type="button"
                onClick={() => goTo(debounced)}
                className="mt-2 text-xs font-semibold text-sky-500 hover:underline cursor-pointer"
              >
                Open symbol "{debounced.toUpperCase()}" directly →
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function HeaderSearchBox({ onOpenPalette }: { onOpenPalette: () => void }) {
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const [selected, setSelected] = useState(0);
  const debounced = useDebounced(q.trim(), 180);
  const { data: results = [], isFetching } = useSearch(debounced);
  const navigate = useNavigate();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelected(0);
  }, [debounced, results.length]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const goTo = (symbol: string) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    setQ('');
    setFocused(false);
    navigate(`/stock/${encodeURIComponent(clean)}`);
  };

  return (
    <div ref={boxRef} className="relative flex-1 max-w-md">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={q}
          onFocus={() => setFocused(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setFocused(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSelected((s) => (results.length ? (s + 1) % results.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSelected((s) => (results.length ? (s - 1 + results.length) % results.length : 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (results[selected]) goTo(results[selected].symbol);
              else if (q.trim()) goTo(q.trim());
            } else if (e.key === 'Escape') {
              setFocused(false);
            }
          }}
          placeholder="Search stock (NABIL, NTC...)"
          className="w-full rounded-xl border border-slate-200 bg-slate-100/80 py-2 pl-9 pr-14 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900/90 dark:text-white dark:focus:border-sky-500"
        />
        <button
          type="button"
          onClick={onOpenPalette}
          title="Command Palette (Ctrl+K)"
          className="absolute right-2 hidden items-center rounded-md border border-slate-300/80 bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:text-sky-500 sm:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 cursor-pointer"
        >
          ⌘K
        </button>
      </div>

      {focused && debounced.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {isFetching && results.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching...
            </div>
          ) : results.length > 0 ? (
            results.map((item, idx) => (
              <button
                key={item.symbol}
                type="button"
                onClick={() => goTo(item.symbol)}
                onMouseEnter={() => setSelected(idx)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                  idx === selected
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800',
                )}
              >
                <div className="min-w-0">
                  <span className="font-bold">{item.symbol}</span>
                  <span className="ml-2 truncate text-slate-500 dark:text-slate-400">{item.name}</span>
                </div>
                {item.sector && (
                  <span className="shrink-0 text-[10px] text-slate-400">{item.sector}</span>
                )}
              </button>
            ))
          ) : (
            <button
              type="button"
              onClick={() => goTo(debounced)}
              className="w-full rounded-lg px-3 py-2.5 text-left text-xs text-sky-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Go to "{debounced.toUpperCase()}" →
            </button>
          )}
        </div>
      )}
    </div>
  );
}
