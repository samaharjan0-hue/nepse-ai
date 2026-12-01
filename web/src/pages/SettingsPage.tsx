import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  Moon,
  Server,
  ShieldAlert,
  Sun,
  XCircle,
} from 'lucide-react';
import { api, getApiBase, setApiBase } from '../api/client';
import { useAgentStatus } from '../api/hooks';
import { Card, PageHeader, Skeleton } from '../components/ui';
import { cn, dateStr, fmt } from '../lib/format';
import { useTheme } from '../lib/storage';

/** Lightweight, safe markdown renderer for the AI agent changelog. */
function SimpleMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={i} className="pt-2 text-xs font-bold text-slate-900 dark:text-white">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={i} className="pt-2.5 text-sm font-extrabold text-sky-600 dark:text-sky-400">
              {line.slice(3)}
            </h3>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h2 key={i} className="pt-1 text-base font-extrabold text-slate-900 dark:text-white">
              {line.slice(2)}
            </h2>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        if (line === '---' || line === '***') {
          return <hr key={i} className="my-2 border-slate-200 dark:border-slate-800" />;
        }
        return <p key={i}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

function renderInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('**') && p.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-slate-900 dark:text-white">
          {p.slice(2, -2)}
        </strong>
      );
    }
    if (p.startsWith('`') && p.endsWith('`')) {
      return (
        <code key={idx} className="rounded bg-slate-200/80 px-1 py-0.5 text-[11px] font-mono dark:bg-slate-800">
          {p.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{p}</span>;
  });
}

export function SettingsPage() {
  const qc = useQueryClient();
  const { isDark, setTheme } = useTheme();
  const { data: agentStatus, isLoading: agentLoading } = useAgentStatus();

  // Server URL state
  const [urlInput, setUrlInput] = useState(() => getApiBase());
  const [savedNotice, setSavedNotice] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Feedback form state
  const [fbMessage, setFbMessage] = useState('');
  const [fbContact, setFbContact] = useState('');
  const [fbSending, setFbSending] = useState(false);
  const [fbStatus, setFbStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setApiBase(urlInput);
    setUrlInput(getApiBase());
    setSavedNotice(true);
    setTestResult(null);
    qc.invalidateQueries();
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const candidate = urlInput.trim().replace(/\/+$/, '');
    const start = performance.now();
    try {
      const h = await api.health(candidate);
      const ms = Math.round(performance.now() - start);
      setTestResult({
        ok: true,
        text: `Connected (${ms}ms) · v${h.version} · ${h.stocksTracked} stocks · Market ${h.marketOpen ? 'Open' : 'Closed'}`,
      });
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection failed',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbMessage.trim()) return;
    setFbSending(true);
    setFbStatus(null);
    try {
      await api.feedback({ message: fbMessage.trim(), contact: fbContact.trim() || undefined });
      setFbMessage('');
      setFbContact('');
      setFbStatus({ ok: true, text: 'Suggestion submitted! The AI self-improvement agent will review it.' });
    } catch (err) {
      setFbStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to send feedback',
      });
    } finally {
      setFbSending(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <PageHeader
        title="Settings & About"
        subtitle="Configure server connection, appearance, AI agent transparency, and feedback"
      />

      {/* Server URL & Theme */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-3 flex items-center gap-2">
            <Server className="h-4 w-4 text-sky-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">API Server URL</h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Leave empty to use the same origin as the website. On the Android app, set this to your deployed NEPSE AI
            server URL (e.g. <code className="font-mono">https://nepse-ai.onrender.com</code> or your LAN IP).
          </p>

          <form onSubmit={handleSaveUrl} className="mt-3 space-y-3">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://nepse-ai.onrender.com (blank = same origin)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white hover:bg-sky-400 cursor-pointer"
              >
                Save URL
              </button>
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Test Connection
              </button>
              {urlInput && (
                <button
                  type="button"
                  onClick={() => {
                    setUrlInput('');
                    setApiBase('');
                    setTestResult(null);
                    qc.invalidateQueries();
                  }}
                  className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 hover:text-red-500 cursor-pointer"
                >
                  Reset
                </button>
              )}
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Saved
                </span>
              )}
            </div>

            {testResult && (
              <div
                className={cn(
                  'flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold',
                  testResult.ok
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'bg-red-500/10 text-red-500',
                )}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{testResult.text}</span>
              </div>
            )}
          </form>
        </Card>

        {/* Appearance */}
        <Card>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Appearance</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Choose your preferred interface theme.</p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={cn(
                'flex flex-col items-center gap-2 rounded-xl border p-3.5 text-xs font-bold transition-all cursor-pointer',
                isDark
                  ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700',
              )}
            >
              <Moon className="h-5 w-5" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={cn(
                'flex flex-col items-center gap-2 rounded-xl border p-3.5 text-xs font-bold transition-all cursor-pointer',
                !isDark
                  ? 'border-sky-500 bg-sky-500/15 text-sky-600'
                  : 'border-slate-700 bg-slate-800/50 text-slate-400',
              )}
            >
              <Sun className="h-5 w-5" />
              Light
            </button>
          </div>
        </Card>
      </div>

      {/* Suggest a Change Form */}
      <Card>
        <div className="mb-2 flex items-center gap-2">
          <MessageSquarePlus className="h-4 w-4 text-sky-500" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Suggest a Change</h2>
        </div>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Have an idea for a new indicator, chart feature, or prediction improvement? Submit it below — our{' '}
          <strong className="text-slate-900 dark:text-slate-200">autonomous AI improvement agent</strong> reads user
          suggestions when tuning models and planning upgrades.
        </p>

        <form onSubmit={handleFeedback} className="mt-4 space-y-3">
          <textarea
            rows={3}
            required
            value={fbMessage}
            onChange={(e) => setFbMessage(e.target.value)}
            placeholder="Describe your suggestion, bug report, or feature request..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          />
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <input
              type="text"
              value={fbContact}
              onChange={(e) => setFbContact(e.target.value)}
              placeholder="Optional contact (email or handle)"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={fbSending || !fbMessage.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              {fbSending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit Suggestion
            </button>
          </div>
          {fbStatus && (
            <div
              className={cn(
                'flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold',
                fbStatus.ok
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-red-500/10 text-red-500',
              )}
            >
              {fbStatus.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
              <span>{fbStatus.text}</span>
            </div>
          )}
        </form>
      </Card>

      {/* AI Improvement Agent Status & Changelog */}
      <Card>
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-sky-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">AI Model & Self-Improvement Status</h2>
          </div>
          {agentStatus && (
            <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-600 dark:text-sky-400">
              {agentStatus.feedbackCount} suggestions queued
            </span>
          )}
        </div>

        {agentLoading ? (
          <Skeleton className="h-36 w-full" />
        ) : agentStatus ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-center">
              <div className="rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/50">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Backtest Acc</div>
                <div className="mt-0.5 text-base font-extrabold tabular-nums text-sky-600 dark:text-sky-400">
                  {agentStatus.model.backtestAccuracy != null
                    ? `${agentStatus.model.backtestAccuracy.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/50">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Samples</div>
                <div className="mt-0.5 text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {agentStatus.model.samples != null ? fmt(agentStatus.model.samples, 0) : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/50">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Last Trained</div>
                <div className="mt-0.5 text-xs font-bold text-slate-900 dark:text-white pt-1">
                  {dateStr(agentStatus.model.trainedAt)}
                </div>
              </div>
              <div className="rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/50">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Feedback</div>
                <div className="mt-0.5 text-base font-extrabold tabular-nums text-slate-900 dark:text-white">
                  {agentStatus.feedbackCount}
                </div>
              </div>
            </div>

            {/* Model Weights stacked bar */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Active Ensemble Weights</span>
                <div className="flex flex-wrap gap-3 text-[11px] tabular-nums">
                  <span className="text-sky-500 font-semibold">
                    Rules {Math.round(agentStatus.model.weights.rules * 100)}%
                  </span>
                  <span className="text-emerald-500 font-semibold">
                    ML {Math.round(agentStatus.model.weights.ml * 100)}%
                  </span>
                  <span className="text-amber-500 font-semibold">
                    Fundamentals {Math.round(agentStatus.model.weights.fundamentals * 100)}%
                  </span>
                  <span className="text-purple-400 font-semibold">
                    News {Math.round(agentStatus.model.weights.news * 100)}%
                  </span>
                </div>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div className="bg-sky-500" style={{ width: `${agentStatus.model.weights.rules * 100}%` }} />
                <div className="bg-emerald-500" style={{ width: `${agentStatus.model.weights.ml * 100}%` }} />
                <div className="bg-amber-500" style={{ width: `${agentStatus.model.weights.fundamentals * 100}%` }} />
                <div className="bg-purple-500" style={{ width: `${agentStatus.model.weights.news * 100}%` }} />
              </div>
            </div>

            {/* Changelog */}
            {agentStatus.changelog && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Agent Changelog
                </div>
                <SimpleMarkdown text={agentStatus.changelog} />
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-400">Agent status unavailable while disconnected from server.</p>
        )}
      </Card>

      {/* Attribution & Disclaimer */}
      <Card className="border-amber-500/25 bg-amber-500/5">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            <p className="font-bold text-slate-900 dark:text-white">Data Sources & Investment Disclaimer</p>
            <p>
              Market prices, fundamentals, and news headlines are sourced from public Nepal Stock Exchange (NEPSE)
              market portals including <strong>Merolagani</strong> and <strong>ShareSansar</strong>.
            </p>
            <p>
              NEPSE AI provides technical indicators, statistical models, and machine-learning signals strictly for
              educational and informational purposes. Nothing in this application constitutes financial, investment, or
              brokerage advice. Stock markets carry inherent risk — always do your own research and consult a licensed
              financial advisor before investing.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
