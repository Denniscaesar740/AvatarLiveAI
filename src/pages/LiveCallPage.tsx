import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useLiveSession } from '@/hooks/use-live-session';
import { useMediaDevices } from '@/hooks/use-media-stream';
import { useAppStore } from '@/store/app-store';

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PHASE_LABELS: Record<string, string> = {
  idle: 'Ready to Connect',
  creating_session: 'Creating Vidu S3 Session...',
  connecting_ws: 'Opening Control WebSocket...',
  awaiting_conn_init_ack: 'Awaiting conn_init_ack...',
  joining_rtc: 'Joining AliRTC Media Room...',
  connected: 'Live — Vidu S3 Connected',
  ending: 'Ending Session & Verifying...',
  ended: 'Session Ended',
  error: 'Connection Error',
};

export function LiveCallPage() {
  const [searchParams] = useSearchParams();
  const avatars = useAppStore((s) => s.avatars);
  const selectedAvatarId = useAppStore((s) => s.selectedAvatarId);
  const setSelectedAvatarId = useAppStore((s) => s.setSelectedAvatarId);

  const requestedId = searchParams.get('avatarId');
  const activeAvatar = useMemo(() => {
    const id = requestedId || selectedAvatarId;
    return avatars.find((a) => a.id === id) || avatars[0] || null;
  }, [avatars, requestedId, selectedAvatarId]);

  const { audioInputs, refreshDevices } = useMediaDevices();
  const {
    phase,
    wsStatus,
    liveId,
    error,
    isMuted,
    volume,
    durationSeconds,
    remoteVideoReady,
    remoteAudioReady,
    selectedAudioDeviceId,
    attachVideoElement,
    startCall,
    endCall,
    toggleMute,
    setVolume,
    setSelectedAudioDeviceId,
  } = useLiveSession();

  useEffect(() => {
    if (requestedId) {
      setSelectedAvatarId(requestedId);
    }
  }, [requestedId, setSelectedAvatarId]);

  const isBusy =
    phase === 'creating_session' ||
    phase === 'connecting_ws' ||
    phase === 'awaiting_conn_init_ack' ||
    phase === 'joining_rtc' ||
    phase === 'ending';

  const isLive = phase === 'connected';

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Top Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-2.5 h-2.5 rounded-full ${
                isLive
                  ? 'bg-emerald-400 animate-pulse'
                  : phase === 'error'
                    ? 'bg-red-400'
                    : isBusy
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-zinc-600'
              }`}
            />
            <div>
              <h1 className="text-xl font-bold text-white">
                {activeAvatar ? activeAvatar.name : 'Live Video Call'}
              </h1>
              <p className="text-xs text-zinc-400">
                {PHASE_LABELS[phase] || phase}
                {liveId ? ` • live_id: ${liveId}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300">
              WS: {wsStatus}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300">
              {formatDuration(durationSeconds)}
            </span>
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!activeAvatar ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-10 text-center space-y-4">
            <Sparkles className="w-9 h-9 text-violet-400 mx-auto" />
            <h2 className="text-lg font-semibold text-white">No Avatar Selected</h2>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              Create an avatar with a reference portrait in Avatar Studio before starting a live
              Vidu S3 call.
            </p>
            <Link
              to="/avatar-studio"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-violet-600 hover:bg-violet-500 text-white"
            >
              Go to Avatar Studio
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Avatar selector if multiple exist and not currently in call */}
            {avatars.length > 1 && !isLive && !isBusy && (
              <div className="flex items-center gap-3">
                <label className="text-xs text-zinc-400">Avatar:</label>
                <select
                  value={activeAvatar.id}
                  onChange={(e) => setSelectedAvatarId(e.target.value)}
                  className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500"
                >
                  {avatars.map((av) => (
                    <option key={av.id} value={av.id}>
                      {av.name} ({av.configuration.callMode})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Main Video Stage */}
            <div className="relative rounded-2xl border border-zinc-800/90 bg-zinc-950 overflow-hidden aspect-video max-h-[68vh] w-full flex items-center justify-center shadow-2xl">
              <video
                ref={attachVideoElement}
                playsInline
                onLoadedMetadata={(e) => {
                  void e.currentTarget.play().catch(() => undefined);
                }}
                className={`w-full h-full object-contain bg-black transition-opacity duration-300 ${
                  isLive && remoteVideoReady ? 'opacity-100' : 'opacity-0 absolute inset-0'
                }`}
              />

              {/* Placeholder / Connecting State when live Vidu stream is not yet rendering */}
              {(!isLive || !remoteVideoReady) && (
                <div className="relative z-10 flex flex-col items-center text-center p-6 max-w-md space-y-4">
                  <div className="relative">
                    <img
                      src={activeAvatar.referenceImageUrl}
                      alt={activeAvatar.name}
                      className="w-28 h-28 rounded-2xl object-cover border-2 border-zinc-800 shadow-xl"
                    />
                    <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-300">
                      Reference Portrait
                    </span>
                  </div>

                  {isBusy ? (
                    <div className="flex items-center gap-2 text-sm text-violet-300 pt-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{PHASE_LABELS[phase]}</span>
                    </div>
                  ) : isLive && !remoteVideoReady ? (
                    <div className="space-y-1 pt-2">
                      <p className="text-sm font-medium text-blue-300">
                        Connected to AliRTC — waiting for avatar video track...
                      </p>
                      <p className="text-xs text-zinc-500">
                        Speak into your microphone to interact with {activeAvatar.name}.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1 pt-2">
                      <p className="text-sm font-medium text-zinc-200">
                        Ready to launch Vidu S3 live stream
                      </p>
                      <p className="text-xs text-zinc-500">
                        Press Start Call to connect WebSocket control and join the AliRTC room.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Live Overlay Badges */}
              {isLive && (
                <div className="absolute top-4 left-4 flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-black/70 text-emerald-300 border border-emerald-500/30 backdrop-blur-md">
                    <Radio className="w-3 h-3 animate-pulse" />
                    VIDU S3 LIVE
                  </span>
                  {remoteAudioReady && (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-black/70 text-blue-300 border border-blue-500/30 backdrop-blur-md">
                      Audio Synced
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Call Controls Bar */}
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/90 p-4 flex flex-wrap items-center justify-between gap-4">
              {/* Mic & Device */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={!isLive}
                  onClick={() => void toggleMute()}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    isMuted
                      ? 'bg-red-500/15 border-red-500/30 text-red-300'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-200 hover:bg-zinc-800'
                  }`}
                >
                  {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {isMuted ? 'Unmute Mic' : 'Mute Mic'}
                </button>

                {audioInputs.length > 0 && (
                  <select
                    disabled={isLive || isBusy}
                    value={selectedAudioDeviceId}
                    onFocus={() => void refreshDevices()}
                    onChange={(e) => setSelectedAudioDeviceId(e.target.value)}
                    className="max-w-[200px] rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-zinc-300 focus:outline-none focus:border-violet-500 disabled:opacity-50"
                  >
                    <option value="">Default Microphone</option>
                    {audioInputs.map((mic) => (
                      <option key={mic.deviceId} value={mic.deviceId}>
                        {mic.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Start / End Call */}
              <div className="flex items-center gap-3">
                {!isLive && !isBusy ? (
                  <button
                    type="button"
                    onClick={() => void startCall(activeAvatar)}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                    Start Call
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={phase === 'ending'}
                    onClick={() => void endCall()}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/20 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <PhoneOff className="w-4 h-4" />
                    {phase === 'ending' ? 'Ending...' : 'End Call'}
                  </button>
                )}
              </div>

              {/* Volume */}
              <div className="flex items-center gap-2.5">
                <Volume2 className="w-4 h-4 text-zinc-400" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Avatar volume"
                  className="w-24 accent-violet-500 cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
