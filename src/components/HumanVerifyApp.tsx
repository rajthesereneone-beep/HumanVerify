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
    icon: typeof Camera;
    badge?: number;
  }[] = [
    { id: 'live', label: 'Live Liveness', icon: Camera },
    { id: 'inspector', label: 'Media & Voice Inspector', icon: FileSearch },
    { id: 'logs', label: 'Audit Log', icon: History, badge: logs.length },
  ];

  return (
    <div className="min-h-screen bg-canvas">
      {/* Minimal Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-hairline bg-elevated/95 backdrop-blur-sm">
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
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-on-primary">
              <ScanFace className="h-4 w-4" strokeWidth={2} />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-ink">
              HumanVerify
            </span>
          </a>

          {/* Segmented Tab Navigation (Desktop) */}
          <nav
            aria-label="Verification Workspace"
            className="hidden items-center gap-1 rounded-lg border border-hairline bg-canvas p-1 md:inline-flex"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`transition-ui inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium cursor-pointer ${
                    active
                      ? 'bg-elevated text-ink shadow-whisper ring-1 ring-hairline'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`ml-0.5 rounded px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                        active
                          ? 'bg-hairline-soft text-ink'
                          : 'bg-elevated text-mute ring-1 ring-hairline'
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
            <span className="inline-flex items-center gap-2 rounded-full border border-hairline bg-canvas px-3 py-1 font-mono text-[11px] font-medium text-body">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald" />
              </span>
              <span className="hidden sm:inline">On-Device Local Processing</span>
              <span className="sm:hidden">On-Device</span>
            </span>
          </div>
        </div>

        {/* Mobile Segmented Tab Bar */}
        <div className="border-t border-hairline bg-canvas px-4 py-2 md:hidden">
          <nav aria-label="Mobile Verification Navigation" className="grid grid-cols-3 gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`transition-ui flex h-8 items-center justify-center gap-1.5 rounded-md px-2 text-[12px] font-medium cursor-pointer ${
                    active
                      ? 'bg-elevated text-ink shadow-whisper ring-1 ring-hairline'
                      : 'text-body hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {item.id === 'live'
                      ? 'Liveness'
                      : item.id === 'inspector'
                      ? 'Inspector'
                      : 'Audit Log'}
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="font-mono text-[10px] tabular-nums text-mute">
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
