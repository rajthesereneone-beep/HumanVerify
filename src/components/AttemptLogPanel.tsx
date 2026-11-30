import React, { useMemo, useState } from 'react';
import {
  Trash2,
  Search,
  Database,
  AlertTriangle,
  History,
  ChevronRight,
} from 'lucide-react';
import type {
  VerificationLogEntry,
  VerificationMode,
} from '../types/verification';
import { StatusBadge } from './StatusBadge';
import { ConfidenceMeter } from './ConfidenceMeter';

interface AttemptLogPanelProps {
  logs: VerificationLogEntry[];
  onClearLogs: () => void;
  onLoadSampleLogs: () => void;
}

type FilterBucket = 'ALL' | 'PASSED' | 'FLAGGED';

const MODES: ('ALL' | VerificationMode)[] = [
  'ALL',
  'Live Challenge',
  'Photo Upload',
  'Video Upload',
  'Voice Check',
];

function formatModeLabel(mode: VerificationMode): string {
  return mode === 'Voice Check' ? 'Audio Upload' : mode;
}

function modeBadgeStyle(mode: VerificationMode): string {
  switch (mode) {
    case 'Live Challenge':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    case 'Photo Upload':
      return 'border-violet-200 bg-violet-50 text-violet-700';
    case 'Video Upload':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case 'Voice Check':
      return 'border-teal-200 bg-teal-50 text-teal-700';
  }
}

export const AttemptLogPanel: React.FC<AttemptLogPanelProps> = ({
  logs,
  onClearLogs,
  onLoadSampleLogs,
}) => {
  const [statusFilter, setStatusFilter] = useState<FilterBucket>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | VerificationMode>('ALL');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (statusFilter === 'PASSED' && entry.verdict !== 'PASS') return false;
      if (statusFilter === 'FLAGGED' && entry.verdict === 'PASS') return false;
      if (modeFilter !== 'ALL' && entry.mode !== modeFilter) return false;
      if (
        q &&
        !entry.targetName.toLowerCase().includes(q) &&
        !entry.keyNotes.toLowerCase().includes(q) &&
        !entry.mode.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, statusFilter, modeFilter, query]);

  const stats = useMemo(() => {
    const total = logs.length;
    const passed = logs.filter((l) => l.verdict === 'PASS').length;
    const flagged = logs.filter((l) => l.verdict !== 'PASS').length;
    const avgConfidence =
      total > 0
        ? Math.round(logs.reduce((acc, l) => acc + l.confidence, 0) / total)
        : 0;
    return { total, passed, flagged, avgConfidence };
  }, [logs]);

  const formatTimestamp = (iso: string) => {
    try {
      const d = new Date(iso);
      return d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <section aria-label="Verification Audit Log" className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-500 text-white shadow-md shadow-teal-500/20">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-[21px] font-semibold tracking-[-0.02em] text-ink">
              Verification Audit Log
            </h1>
            <p className="text-[13px] text-body">
              Local session history stored strictly in browser <code className="font-mono text-[12px] text-teal-800">localStorage</code>.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {logs.length === 0 ? (
            <button
              type="button"
              onClick={onLoadSampleLogs}
              className="transition-ui inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/80 px-3 text-[12.5px] font-medium text-teal-800 shadow-whisper hover:bg-teal-100/80 cursor-pointer"
            >
              <Database className="h-3.5 w-3.5 text-teal-600" />
              Load Sample History
            </button>
          ) : confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearLogs();
                  setExpandedId(null);
                  setConfirmClear(false);
                }}
                className="transition-ui inline-flex h-8.5 items-center rounded-lg bg-rose-600 px-3 text-[12.5px] font-medium text-white shadow-xs hover:bg-rose-700 cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="transition-ui inline-flex h-8.5 items-center rounded-lg border border-indigo-200 bg-white px-3 text-[12.5px] text-body hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="transition-ui inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3 text-[12.5px] font-medium text-rose-700 hover:bg-rose-100/80 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Logs
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          {
            label: 'Total Checks',
            value: String(stats.total),
            card: 'border-indigo-200/80 border-t-4 border-t-indigo-500 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/40',
            labelColor: 'text-indigo-700',
            valueColor: 'text-indigo-950',
          },
          {
            label: 'Passed',
            value: String(stats.passed),
            card: 'border-emerald-200/80 border-t-4 border-t-emerald-500 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40',
            labelColor: 'text-emerald-700',
            valueColor: 'text-emerald-950',
          },
          {
            label: 'Flagged',
            value: String(stats.flagged),
            card: 'border-amber-200/80 border-t-4 border-t-amber-500 bg-gradient-to-br from-amber-50/70 via-white to-rose-50/40',
            labelColor: 'text-amber-700',
            valueColor: 'text-amber-950',
          },
          {
            label: 'Mean Score',
            value: stats.total ? `${stats.avgConfidence}%` : '—',
            card: 'border-violet-200/80 border-t-4 border-t-violet-500 bg-gradient-to-br from-violet-50/70 via-white to-fuchsia-50/40',
            labelColor: 'text-violet-700',
            valueColor: 'text-violet-950',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`rounded-xl border px-4 py-3 shadow-whisper ${stat.card}`}
          >
            <span className={`font-mono text-[10.5px] font-semibold uppercase tracking-wider ${stat.labelColor}`}>
              {stat.label}
            </span>
            <p className={`mt-1 font-mono text-[22px] font-semibold tabular-nums ${stat.valueColor}`}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-indigo-100 bg-white/95 p-3.5 shadow-whisper sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-indigo-100 bg-indigo-50/60 p-1">
            {(
              [
                { id: 'ALL', label: `All (${stats.total})` },
                { id: 'PASSED', label: `Passed (${stats.passed})` },
                { id: 'FLAGGED', label: `Flagged (${stats.flagged})` },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`transition-ui rounded-md px-2.5 py-1 font-mono text-[11px] font-medium cursor-pointer ${
                  statusFilter === pill.id
                    ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-xs'
                    : 'text-body hover:bg-white/70 hover:text-ink'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by verification mode"
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'ALL' | VerificationMode)}
            className="h-8 rounded-lg border border-indigo-200 bg-indigo-50/40 px-2.5 text-[12.5px] text-ink outline-none focus:border-indigo-500"
          >
            {MODES.map((m) => (
              <option key={m} value={m}>
                {m === 'ALL' ? 'All Modes' : formatModeLabel(m)}
              </option>
            ))}
          </select>
        </div>

        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-indigo-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search file, challenge, or note..."
            className="h-8 w-full rounded-lg border border-indigo-200 bg-indigo-50/30 pl-8 pr-3 text-[12.5px] text-ink placeholder:text-faint outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Empty State or Scannable Data Table with Expandable Rows */}
      {logs.length === 0 ? (
        <div className="rounded-2xl border border-indigo-100 bg-white/95 px-6 py-14 text-center shadow-whisper">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-500 text-white shadow-md shadow-teal-500/20">
            <History className="h-5 w-5" />
          </div>
          <h2 className="text-[15.5px] font-semibold text-ink">
            No verification attempts recorded yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-body">
            Complete a Live Liveness Check or inspect a Photo, Video, or Audio file to populate this audit trail.
          </p>
          <button
            type="button"
            onClick={onLoadSampleLogs}
            className="transition-ui mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 px-4 text-[13px] font-medium text-white shadow-sm shadow-teal-500/25 hover:opacity-95 cursor-pointer"
          >
            <Database className="h-3.5 w-3.5" />
            Populate Sample Records
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-indigo-100 bg-white/95 p-10 text-center shadow-whisper">
          <p className="text-[14px] font-medium text-ink">No matching verification records</p>
          <p className="mt-1 text-[13px] text-mute">
            Clear your search query or adjust the status/mode filter.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-indigo-100 bg-white/95 shadow-whisper">
          {/* Desktop Data Table */}
          <table className="hidden w-full border-collapse text-left md:table">
            <thead>
              <tr className="border-b border-indigo-100 bg-gradient-to-r from-indigo-50/70 via-slate-50 to-teal-50/60 font-mono text-[10.5px] uppercase tracking-wider text-indigo-800">
                <th className="w-8 px-3 py-3 font-semibold" aria-label="Expand" />
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Mode</th>
                <th className="px-4 py-3 font-semibold">Target / Challenge</th>
                <th className="px-4 py-3 font-semibold text-right">Score</th>
                <th className="px-4 py-3 font-semibold">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-indigo-100/70 text-[13px]">
              {filtered.map((entry) => {
                const isExpanded = expandedId === entry.id;
                return (
                  <React.Fragment key={entry.id}>
                    <tr
                      onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                      className={`transition-ui cursor-pointer ${
                        isExpanded ? 'bg-indigo-50/60' : 'hover:bg-indigo-50/30'
                      }`}
                    >
                      <td className="px-3 py-3 text-indigo-500">
                        <ChevronRight
                          className={`h-4 w-4 transition-transform duration-200 ${
                            isExpanded ? 'rotate-90 text-indigo-700' : ''
                          }`}
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px] tabular-nums text-mute">
                        {formatTimestamp(entry.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${modeBadgeStyle(
                            entry.mode
                          )}`}
                        >
                          {formatModeLabel(entry.mode)}
                        </span>
                      </td>
                      <td className="max-w-md px-4 py-3">
                        <div className="flex items-center gap-2 truncate font-medium text-ink">
                          <span className="truncate">{entry.targetName}</span>
                          {entry.isSample && (
                            <span className="shrink-0 rounded bg-indigo-100/80 px-1.5 py-0.2 font-mono text-[10px] uppercase text-indigo-700">
                              Sample
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[12px] text-mute">{entry.keyNotes}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[13px] font-semibold tabular-nums text-ink">
                        {entry.confidence}%
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge verdict={entry.verdict} />
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-indigo-50/30">
                        <td colSpan={6} className="px-6 py-4">
                          <div className="animate-panel-enter space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2.5 text-[12px] text-body">
                              <span>{entry.keyNotes}</span>
                              {entry.details.processingMode && (
                                <span className="font-mono text-[11px] text-indigo-700">
                                  {entry.details.processingMode}
                                </span>
                              )}
                            </div>

                            {entry.details.signals.length > 0 && (
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                {entry.details.signals.map((sig) => (
                                  <div
                                    key={sig.label}
                                    className="rounded-xl border border-indigo-100 bg-white p-3 shadow-2xs"
                                  >
                                    <ConfidenceMeter score={sig.score} label={sig.label} compact />
                                    {sig.summary && (
                                      <p className="mt-1.5 text-[12px] leading-relaxed text-body">
                                        {sig.summary}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {entry.details.flags && entry.details.flags.length > 0 && (
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {entry.details.flags.map((f) => (
                                  <div
                                    key={f.code}
                                    className={`flex items-start gap-2 rounded-xl border p-3 text-[12px] ${
                                      f.severity === 'critical'
                                        ? 'border-rose-200 bg-rose-50 text-rose-900'
                                        : 'border-amber-200 bg-amber-50 text-amber-900'
                                    }`}
                                  >
                                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                    <div>
                                      <div className="font-medium">
                                        {f.label}{' '}
                                        <span className="font-mono text-[10px] opacity-75">
                                          [{f.code}]
                                        </span>
                                      </div>
                                      <div className="mt-0.5 opacity-90">{f.detail}</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>

          {/* Mobile Expandable List */}
          <div className="divide-y divide-indigo-100 md:hidden">
            {filtered.map((entry) => {
              const isExpanded = expandedId === entry.id;
              return (
                <div key={entry.id} className="p-4">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                    className="w-full text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-medium ${modeBadgeStyle(
                          entry.mode
                        )}`}
                      >
                        {formatModeLabel(entry.mode)}
                      </span>
                      <StatusBadge verdict={entry.verdict} />
                    </div>
                    <p className="mt-2 text-[13.5px] font-semibold text-ink">{entry.targetName}</p>
                    <p className="mt-0.5 text-[12px] text-body">{entry.keyNotes}</p>
                    <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-mute">
                      <span>{formatTimestamp(entry.timestamp)}</span>
                      <span className="font-semibold text-ink">{entry.confidence}%</span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="animate-panel-enter mt-3 space-y-2.5 border-t border-indigo-100 pt-3">
                      {entry.details.signals.map((sig) => (
                        <div
                          key={sig.label}
                          className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-2.5"
                        >
                          <ConfidenceMeter score={sig.score} label={sig.label} compact />
                          {sig.summary && (
                            <p className="mt-1 text-[11.5px] text-body">{sig.summary}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
