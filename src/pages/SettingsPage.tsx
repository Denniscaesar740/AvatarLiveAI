import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Server, ShieldAlert, Trash2, XCircle } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { getDiagnostics, type ViduDiagnosticsResponse } from '@/services/vidu/vidu-client';
import { useAppStore } from '@/store/app-store';

export function SettingsPage() {
  const [diag, setDiag] = useState<ViduDiagnosticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const avatars = useAppStore((s) => s.avatars);
  const sessions = useAppStore((s) => s.sessions);
  const clearSessions = useAppStore((s) => s.clearSessions);

  const loadDiagnostics = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getDiagnostics();
      setDiag(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach backend diagnostics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDiagnostics();
  }, []);

  return (
    <AppShell>
      <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">Settings</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Server-side Vidu S3 API diagnostics, storage configuration, and local workspace data
            controls.
          </p>
        </div>

        {/* Vidu API Diagnostics */}
        <section className="rounded-2xl border border-zinc-800/80 bg-zinc-950/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Server className="w-4 h-4 text-violet-400" />
              <h2 className="text-base font-semibold text-white">Vidu S3 Backend Diagnostics</h2>
            </div>
            <button
              type="button"
              onClick={() => void loadDiagnostics()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
              {error}
            </div>
          )}

          {diag && (
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 flex items-center justify-between">
                <span className="text-zinc-400">VIDU_API_KEY</span>
                {diag.viduApiKeyConfigured ? (
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-mono">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Configured (server)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-red-300 font-mono">
                    <XCircle className="w-3.5 h-3.5" /> Missing in .env
                  </span>
                )}
              </div>

              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 flex items-center justify-between">
                <span className="text-zinc-400">Enforced Model</span>
                <span className="font-mono text-violet-300">{diag.expectedModel}</span>
              </div>

              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 flex items-center justify-between">
                <span className="text-zinc-400">Vidu Base URL</span>
                <span className="font-mono text-zinc-200 truncate max-w-[200px]">
                  {diag.viduBaseUrl}
                </span>
              </div>

              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 flex items-center justify-between">
                <span className="text-zinc-400">Mode</span>
                <span className="font-mono text-zinc-200">
                  {diag.mockMode ? 'MOCK MODE (tests only)' : 'Production Vidu API'}
                </span>
              </div>

              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 flex items-center justify-between">
                <span className="text-zinc-400">Storage Provider</span>
                <span className="font-mono text-zinc-200 uppercase">{diag.storageProvider}</span>
              </div>

              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 flex items-center justify-between">
                <span className="text-zinc-400">Public Image URL Reachable</span>
                {diag.publicUrlReachableByVidu ? (
                  <span className="text-emerald-300 font-mono">Yes ({diag.publicBaseUrl})</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-mono">
                    <ShieldAlert className="w-3.5 h-3.5" /> Localhost only
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Privacy & Local Data Controls */}
        <section className="rounded-2xl border border-zinc-800/80 bg-zinc-950/80 p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">Privacy & Workspace Data</h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Avatars ({avatars.length}) and session records ({sessions.length}) are currently stored
            locally in your browser without a database or login session. Uploaded portrait files are
            stored in the server&apos;s <code className="text-zinc-200">uploads/</code> directory
            and can be deleted individually from the Dashboard.
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={clearSessions}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-400" />
              Clear Session History ({sessions.length})
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
