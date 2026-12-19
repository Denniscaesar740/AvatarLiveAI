import { useState } from 'react';
import { Clock, ExternalLink, Film, RefreshCw, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useAppStore } from '@/store/app-store';
import { queryLiveSession, queryRecording } from '@/services/vidu/vidu-client';

export function HistoryPage() {
  const sessions = useAppStore((s) => s.sessions);
  const updateSession = useAppStore((s) => s.updateSession);
  const clearSessions = useAppStore((s) => s.clearSessions);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleRefreshSession = async (sessionId: string, liveId: string) => {
    setCheckingId(sessionId);
    setNotice(null);
    try {
      const statusRes = await queryLiveSession(liveId);
      const recRes = await queryRecording(liveId).catch(() => ({ available: false, recording_url: undefined }));
      updateSession(sessionId, {
        status: statusRes.live.status,
        billedSeconds: statusRes.live.billed_seconds,
        creditsCost: statusRes.live.credits_cost,
        endedAt: statusRes.live.ended_at,
        recordingAvailable: Boolean(recRes.available && recRes.recording_url),
        recordingUrl: recRes.recording_url,
      });
      setNotice(
        recRes.available && recRes.recording_url
          ? `Session ${liveId} updated. Recording is available.`
          : `Session ${liveId} status: ${statusRes.live.status}. No recording available.`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to query Vidu session');
    } finally {
      setCheckingId(null);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Conversation History
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Review past Vidu S3 live sessions, verified statuses, and recordings when confirmed by
              the API.
            </p>
          </div>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={clearSessions}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Local History
            </button>
          )}
        </div>

        {notice && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3 text-xs text-zinc-200">
            {notice}
          </div>
        )}

        {sessions.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-10 text-center text-sm text-zinc-500">
            No conversations recorded yet. Start a call in Live Call to see session history here.
          </div>
        ) : (
          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/80 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] font-mono uppercase text-zinc-500">
                    <th className="py-3.5 px-4">Avatar</th>
                    <th className="py-3.5 px-4">Session ID</th>
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4">Duration</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Recording</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70 text-sm">
                  {sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-zinc-900/40 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={s.avatarImageUrl}
                            alt={s.avatarName}
                            className="w-8 h-8 rounded-lg object-cover border border-zinc-800"
                          />
                          <span className="font-medium text-white">{s.avatarName}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-zinc-400">
                        {s.viduLiveId}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-400">
                        {new Date(s.startedAt).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-300">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-zinc-500" />
                          {s.billedSeconds ?? s.durationSeconds}s
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full font-mono text-[11px] ${
                            s.status === 'ended'
                              ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                              : s.status === 'failed'
                                ? 'bg-red-500/10 text-red-300 border border-red-500/20'
                                : 'bg-blue-500/10 text-blue-300 border border-blue-500/20'
                          }`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {s.recordingAvailable && s.recordingUrl ? (
                          <a
                            href={s.recordingUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-violet-400 hover:text-violet-300"
                          >
                            <Film className="w-3.5 h-3.5" />
                            Open
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-zinc-500">
                            {s.recordingEnabled ? 'Not confirmed' : 'Disabled'}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={checkingId === s.id}
                          onClick={() => void handleRefreshSession(s.id, s.viduLiveId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${checkingId === s.id ? 'animate-spin' : ''}`}
                          />
                          Sync
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
