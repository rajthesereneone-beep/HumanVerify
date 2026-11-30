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
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">
            Verification Audit Log
          </h1>
          <p className="text-[13px] text-body">
            Local session history stored strictly in browser <code className="font-mono text-[12px] text-ink">localStorage</code>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {logs.length === 0 ? (
            <button
              type="button"
              onClick={onLoadSampleLogs}
              className="transition-ui inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-elevated px-3 text-[12.5px] font-medium text-ink hover:bg-hairline-soft cursor-pointer"
            >
              <Database className="h-3.5 w-3.5 text-body" />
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
                className="transition-ui inline-flex h-8 items-center rounded-lg bg-crimson px-3 text-[12.5px] font-medium text-white cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="transition-ui inline-flex h-8 items-center rounded-lg border border-hairline bg-elevated px-3 text-[12.5px] text-body hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="transition-ui inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-elevated px-3 text-[12.5px] font-medium text-body hover:border-crimson-border hover:text-crimson cursor-pointer"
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
          { label: 'Total Checks', value: String(stats.total) },
          { label: 'Passed', value: String(stats.passed) },
          { label: 'Flagged', value: String(stats.flagged) },
          { label: 'Mean Score', value: stats.total ? `${stats.avgConfidence}%` : '—' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-hairline bg-elevated px-4 py-3 shadow-whisper"
          >
            <span className="font-mono text-[10.5px] uppercase tracking-wider text-mute">
              {stat.label}
            </span>
            <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-ink">
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-hairline bg-elevated p-3.5 shadow-whisper sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-hairline bg-canvas p-1">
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
                    ? 'bg-elevated text-ink shadow-whisper ring-1 ring-hairline'
                    : 'text-body hover:text-ink'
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
            className="h-8 rounded-lg border border-hairline bg-canvas px-2.5 text-[12.5px] text-ink outline-none focus:border-cobalt"
          >
            {MODES.map((m) => (
              <option key={m} value={m}>
                {m === 'ALL' ? 'All Modes' : m}
              </option>
            ))}
          </select>
        </div>

        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-mute" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search file, challenge, or note..."
            className="h-8 w-full rounded-lg border border-hairline bg-canvas pl-8 pr-3 text-[12.5px] text-ink placeholder:text-faint outline-none focus:border-cobalt"
          />
        </div>
      </div>

      {/* Empty State or Scannable Data Table with Expandable Rows */}
      {logs.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-elevated px-6 py-14 text-center shadow-whisper">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-canvas text-mute">
            <History className="h-5 w-5" />
          </div>
          <h2 className="text-[15px] font-semibold text-ink">
            No verification attempts recorded yet
          </h2>
          <p className="mx-auto mt-1 max-w-md text-[13px] text-body">
            Complete a Live Liveness Check or inspect a Photo, Video, or Voice file to populate this audit trail.
          </p>
          <button
            type="button"
            onClick={onLoadSampleLogs}
            className="transition-ui mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-[13px] font-medium text-on-primary hover:opacity-90 cursor-pointer"
          >
            <Database className="h-3.5 w-3.5" />
            Populate Sample Records
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-elevated p-10 text-center">
          <p className="text-[14px] font-medium text-ink">No matching verification records</p>
          <p className="mt-1 text-[13px] text-mute">
            Clear your search query or adjust the status/mode filter.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-hairline bg-elevated shadow-whisper">
          {/* Desktop Data Table */}
          <table className="hidden w-full border-collapse text-left md:table">
            <thead>
              <tr className="border-b border-hairline bg-canvas font-mono text-[10.5px] uppercase tracking-wider text-mute">
                <th className="w-8 px-3 py-3 font-medium" aria-label="Expand" />
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Mode</th>
                <th className="px-4 py-3 font-medium">Target / Challenge</th>
                <th className="px-4 py-3 font-medium text-right">Score</th>
                <th className="px-4 py-3 font-medium">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-[13px]">
              {filtered.map((entry) => {
                const isExpanded = expandedId === entry.id;
                return (
                  <React.Fragment key={entry.id}>
                    <tr
                      onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                      className={`transition-ui cursor-pointer ${
                        isExpanded ? 'bg-hairline-soft/70' : 'hover:bg-canvas'
                      }`}
                    >
                      <td className="px-3 py-3 text-mute">
                        <ChevronRight
                          className={`h-4 w-4 transition-transform duration-200 ${
                            isExpanded ? 'rotate-90 text-ink' : ''
                          }`}
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px] tabular-nums text-mute">
                        {formatTimestamp(entry.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5 font-mono text-[11px] text-body">
                          {entry.mode}
                        </span>
                      </td>
                      <td className="max-w-md px-4 py-3">
                        <div className="flex items-center gap-2 truncate font-medium text-ink">
                          <span className="truncate">{entry.targetName}</span>
                          {entry.isSample && (
                            <span className="shrink-0 rounded bg-hairline-soft px-1.5 py-0.2 font-mono text-[10px] uppercase text-mute">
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
                      <tr className="bg-canvas/70">
                        <td colSpan={6} className="px-6 py-4">
                          <div className="animate-panel-enter space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5 text-[12px] text-body">
                              <span>{entry.keyNotes}</span>
                              {entry.details.processingMode && (
                                <span className="font-mono text-[11px] text-mute">
                                  {entry.details.processingMode}
                                </span>
                              )}
                            </div>

                            {entry.details.signals.length > 0 && (
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                {entry.details.signals.map((sig) => (
                                  <div
                                    key={sig.label}
                                    className="rounded-xl border border-hairline bg-elevated p-3"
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
                                        ? 'border-crimson-border bg-crimson-soft text-crimson-deep'
                                        : 'border-amber-border bg-amber-soft text-amber-deep'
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
          <div className="divide-y divide-hairline md:hidden">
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
                      <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5 font-mono text-[10.5px] text-body">
                        {entry.mode}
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
                    <div className="animate-panel-enter mt-3 space-y-2.5 border-t border-hairline pt-3">
                      {entry.details.signals.map((sig) => (
                        <div
                          key={sig.label}
                          className="rounded-lg border border-hairline bg-canvas p-2.5"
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
