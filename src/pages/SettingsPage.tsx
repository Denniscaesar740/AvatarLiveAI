import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Save,
  Server,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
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
  const customViduApiKey = useAppStore((s) => s.customViduApiKey);
  const setCustomViduApiKey = useAppStore((s) => s.setCustomViduApiKey);

  const [apiKeyInput, setApiKeyInput] = useState(customViduApiKey);
  const [showKey, setShowKey] = useState(false);
  const [keySavedNotice, setKeySavedNotice] = useState<string | null>(null);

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

        {/* Custom Vidu API Key Override */}
        <section className="rounded-2xl border border-zinc-800/80 bg-zinc-950/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-violet-400" />
              <h2 className="text-base font-semibold text-white">Connect Different Vidu API Key</h2>
            </div>
            <span
              className={`text-[11px] font-mono px-2.5 py-0.5 rounded-full border ${
                customViduApiKey
                  ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800'
              }`}
            >
              {customViduApiKey ? 'Using Custom Key' : 'Using Server Default (.env)'}
            </span>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Optionally enter a different Vidu API key (<code className="text-zinc-200">vda_...</code>)
            for this browser. Leave empty to use the server&apos;s default{' '}
            <code className="text-zinc-200">VIDU_API_KEY</code>.
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setKeySavedNotice(null);
                }}
                placeholder="vda_xxxxxxxxxxxxxxxxxxxxxxxx"
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3.5 py-2.5 pr-10 text-xs font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setCustomViduApiKey(apiKeyInput);
                setKeySavedNotice(
                  apiKeyInput.trim()
                    ? 'Custom Vidu API key saved for this browser.'
                    : 'Cleared custom key — using server default.'
                );
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Key
            </button>

            {customViduApiKey && (
              <button
                type="button"
                onClick={() => {
                  setApiKeyInput('');
                  setCustomViduApiKey('');
                  setKeySavedNotice('Reverted to server default VIDU_API_KEY.');
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>

          {keySavedNotice && (
            <p className="text-xs text-emerald-300">{keySavedNotice}</p>
          )}
        </section>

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
