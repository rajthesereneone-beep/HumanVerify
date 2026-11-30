import React, { useCallback, useEffect, useState } from 'react';
import { Camera, FileSearch, History, ScanFace } from 'lucide-react';
import type { VerificationLogEntry, WorkspaceTab } from '../types/verification';
import {
  appendVerificationLog,
  clearVerificationLogs,
  getSampleVerificationLogs,
  loadVerificationLogs,
  saveVerificationLogs,
} from '../lib/storage';
import { LiveLivenessPanel } from './LiveLivenessPanel';
import { MediaInspectorPanel } from './MediaInspectorPanel';
import { AttemptLogPanel } from './AttemptLogPanel';

export const HumanVerifyApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('live');
  const [logs, setLogs] = useState<VerificationLogEntry[]>([]);

  useEffect(() => {
    setLogs(loadVerificationLogs());
  }, []);

  useEffect(() => {
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<WorkspaceTab>;
      if (custom.detail === 'live' || custom.detail === 'inspector' || custom.detail === 'logs') {
        setActiveTab(custom.detail);
      }
    };
    window.addEventListener('humanverify:switch-tab', handler);
    return () => window.removeEventListener('humanverify:switch-tab', handler);
  }, []);

  const handleRecordLog = useCallback((entry: VerificationLogEntry) => {
    setLogs(appendVerificationLog(entry));
  }, []);

  const handleClearLogs = useCallback(() => {
    setLogs(clearVerificationLogs());
  }, []);

  const handleLoadSampleLogs = useCallback(() => {
    const samples = getSampleVerificationLogs();
    saveVerificationLogs(samples);
    setLogs(samples);
  }, []);

  const navItems: {
    id: WorkspaceTab;
    label: string;
    mobileLabel: string;
    icon: typeof Camera;
    activeClass: string;
    badge?: number;
  }[] = [
    {
      id: 'live',
      label: 'Live Liveness',
      mobileLabel: 'Liveness',
      icon: Camera,
      activeClass: 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm shadow-indigo-500/25',
    },
    {
      id: 'inspector',
      label: 'Media Inspector',
      mobileLabel: 'Inspector',
      icon: FileSearch,
      activeClass: 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm shadow-fuchsia-500/25',
    },
    {
      id: 'logs',
      label: 'Audit Log',
      mobileLabel: 'Audit Log',
      icon: History,
      activeClass: 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-sm shadow-emerald-500/25',
      badge: logs.length,
    },
  ];

  return (
    <div className="min-h-screen">
      {/* Colourful Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-indigo-200/60 bg-white/85 backdrop-blur-md">
        <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-violet-500 via-fuchsia-500 to-emerald-400" />
        <div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between gap-4 px-4 sm:px-6">
          {/* Product Wordmark */}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('live');
            }}
            className="flex items-center gap-2.5 text-ink no-underline"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 text-white shadow-sm shadow-indigo-500/25">
              <ScanFace className="h-4.5 w-4.5" strokeWidth={2} />
            </span>
            <span className="text-[16px] font-semibold tracking-[-0.02em] text-ink">
              Human<span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 bg-clip-text text-transparent">Verify</span>
            </span>
          </a>

          {/* Segmented Tab Navigation (Desktop) */}
          <nav
            aria-label="Verification Workspace"
            className="hidden items-center gap-1.5 rounded-xl border border-indigo-100 bg-indigo-50/60 p-1 md:inline-flex"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`transition-ui inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium cursor-pointer ${
                    active
                      ? item.activeClass
                      : 'text-body hover:bg-white/70 hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`ml-0.5 rounded-md px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-indigo-700 ring-1 ring-indigo-200/70'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* On-Device Local Processing Privacy Pill */}
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 px-3 py-1 font-mono text-[11px] font-medium text-emerald-800 shadow-whisper">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-65" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <span className="hidden sm:inline">On-Device Local Processing</span>
              <span className="sm:hidden">On-Device</span>
            </span>
          </div>
        </div>

        {/* Mobile Segmented Tab Bar */}
        <div className="border-t border-indigo-100 bg-indigo-50/40 px-4 py-2 md:hidden">
          <nav aria-label="Mobile Verification Navigation" className="grid grid-cols-3 gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`transition-ui flex h-8 items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-medium cursor-pointer ${
                    active
                      ? item.activeClass
                      : 'bg-white/60 text-body hover:bg-white hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{item.mobileLabel}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        active ? 'text-white/90' : 'text-indigo-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Interactive Workspace — Immediately Front and Center */}
      <main id="workspace" className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 sm:py-8">
        <div key={activeTab} className="animate-panel-enter">
          {activeTab === 'live' && <LiveLivenessPanel onRecordLog={handleRecordLog} />}
          {activeTab === 'inspector' && <MediaInspectorPanel onRecordLog={handleRecordLog} />}
          {activeTab === 'logs' && (
            <AttemptLogPanel
              logs={logs}
              onClearLogs={handleClearLogs}
              onLoadSampleLogs={handleLoadSampleLogs}
            />
          )}
        </div>
      </main>
    </div>
  );
};
