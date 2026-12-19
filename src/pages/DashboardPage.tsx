import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  Video,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useAppStore } from '@/store/app-store';
import { deleteReferenceImage } from '@/services/vidu/vidu-client';

export function DashboardPage() {
  const navigate = useNavigate();
  const avatars = useAppStore((s) => s.avatars);
  const sessions = useAppStore((s) => s.sessions);
  const deleteAvatar = useAppStore((s) => s.deleteAvatar);
  const setSelectedAvatarId = useAppStore((s) => s.setSelectedAvatarId);

  const handleStartCall = (avatarId: string) => {
    setSelectedAvatarId(avatarId);
    navigate(`/live-call?avatarId=${encodeURIComponent(avatarId)}`);
  };

  const handleDeleteAvatar = async (avatarId: string, imageUrl: string) => {
    const filename = imageUrl.includes('/uploads/') ? imageUrl.split('/uploads/').pop() : null;
    if (filename) {
      await deleteReferenceImage(filename).catch(() => undefined);
    }
    deleteAvatar(avatarId);
  };

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Welcome to AVATAR LIVE AI
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Manage your Vidu S3 reference avatars and launch real-time video conversations.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/avatar-studio"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white shadow-lg shadow-violet-600/20 transition-all"
            >
              <Plus className="w-4 h-4" />
              Create Avatar
            </Link>
            <Link
              to="/live-call"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-100 transition-colors"
            >
              <Video className="w-4 h-4 text-blue-400" />
              Start a Conversation
            </Link>
          </div>
        </div>

        {/* Stats */}
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/70 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">Total Avatars</span>
              <UserCheck className="w-4 h-4 text-violet-400" />
            </div>
            <p className="text-3xl font-bold text-white mt-2">{avatars.length}</p>
            <p className="text-xs text-zinc-500 mt-1">Configured with reference portraits</p>
          </div>

          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/70 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">Total Conversations</span>
              <MessageSquare className="w-4 h-4 text-blue-400" />
            </div>
            <p className="text-3xl font-bold text-white mt-2">{sessions.length}</p>
            <p className="text-xs text-zinc-500 mt-1">Vidu S3 live sessions initiated</p>
          </div>

          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/70 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-400">Active Model</span>
              <Sparkles className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-3xl font-bold font-mono text-white mt-2">vidu-s3</p>
            <p className="text-xs text-zinc-500 mt-1">Real-time audio & video pipeline</p>
          </div>
        </div>

        {/* Avatars Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Your Avatars</h2>
            <Link to="/avatar-studio" className="text-xs text-violet-400 hover:text-violet-300">
              + New Avatar
            </Link>
          </div>

          {avatars.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/40 p-10 text-center">
              <Sparkles className="w-8 h-8 text-violet-400 mx-auto mb-3" />
              <h3 className="text-base font-medium text-white">No avatars configured yet</h3>
              <p className="text-sm text-zinc-400 mt-1 max-w-md mx-auto">
                Upload a reference portrait in Avatar Studio and define its persona to start your
                first Vidu S3 live video call.
              </p>
              <Link
                to="/avatar-studio"
                className="inline-flex items-center gap-2 mt-5 px-4 py-2.5 rounded-xl text-sm font-medium bg-violet-600 hover:bg-violet-500 text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
                Open Avatar Studio
              </Link>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {avatars.map((avatar) => (
                <div
                  key={avatar.id}
                  className="rounded-2xl border border-zinc-800/80 bg-zinc-950/80 overflow-hidden flex flex-col"
                >
                  <div className="aspect-[16/10] bg-zinc-900 relative overflow-hidden">
                    <img
                      src={avatar.referenceImageUrl}
                      alt={avatar.name}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-3 left-3 text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/70 text-zinc-200 border border-white/10">
                      Reference Portrait
                    </span>
                    <span className="absolute top-3 right-3 text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-600/80 text-white">
                      {avatar.configuration.callMode}
                    </span>
                  </div>

                  <div className="p-4 flex-1 flex flex-col">
                    <h3 className="font-semibold text-white truncate">{avatar.name}</h3>
                    <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
                      {avatar.description || avatar.configuration.persona}
                    </p>

                    <div className="mt-auto pt-4 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStartCall(avatar.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white transition-all cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" />
                        Start Call
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAvatar(avatar.id, avatar.referenceImageUrl)}
                        aria-label={`Delete ${avatar.name}`}
                        className="p-2 rounded-xl border border-zinc-800 text-zinc-400 hover:text-red-400 hover:border-red-500/30 hover:bg-red-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Sessions */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Recent Sessions</h2>
            <Link to="/history" className="text-xs text-violet-400 hover:text-violet-300">
              View All
            </Link>
          </div>

          {sessions.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/50 p-6 text-sm text-zinc-500">
              No live sessions recorded yet.
            </div>
          ) : (
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/70 divide-y divide-zinc-800/70">
              {sessions.slice(0, 5).map((s) => (
                <div
                  key={s.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={s.avatarImageUrl}
                      alt={s.avatarName}
                      className="w-10 h-10 rounded-lg object-cover border border-zinc-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">{s.avatarName}</p>
                      <p className="text-xs font-mono text-zinc-500 truncate">{s.viduLiveId}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {s.durationSeconds}s
                    </span>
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
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
