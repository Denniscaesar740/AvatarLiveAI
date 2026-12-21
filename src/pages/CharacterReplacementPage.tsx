import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { useMediaDevices } from '@/hooks/use-media-stream';
import { validateImageDimensions } from '@/lib/validation';
import {
  extractStreamFromVideo,
  getOrCreateObsRoomId,
  obsOutputUrl,
  ObsStreamBroadcaster,
} from '@/services/obs-relay';
import {
  createEditingStreamSession,
  enhanceEditingPrompt,
  queryLiveSession,
  resolveEditingImages,
  uploadReferenceImage,
} from '@/services/vidu/vidu-client';
import { ViduWebSocketService, type WsStatus } from '@/services/vidu/websocket.service';
import { ViduRtcService, type RtcTelemetryStats } from '@/services/vidu/rtc.service';
import { ViduWsMessageType } from '@/types/vidu';

type StreamPhase =
  | 'idle'
  | 'creating_stream'
  | 'connecting_ws'
  | 'joining_rtc'
  | 'connected'
  | 'ending'
  | 'ended'
  | 'error';

export function CharacterReplacementPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<ViduWebSocketService | null>(null);
  const rtcRef = useRef<ViduRtcService | null>(null);

  const [phase, setPhase] = useState<StreamPhase>('idle');
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [liveId, setLiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);

  const [imageUrl, setImageUrl] = useState('');
  const [externalUrlInput, setExternalUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [prompt, setPrompt] = useState(
    'Replace the person in the live video with the character from the reference image while preserving natural movements, facial expressions, and background.'
  );
  const [enhance, setEnhance] = useState(true);
  const [resolution, setResolution] = useState<'720p' | '1080p'>('720p');
  const [moderation, setModeration] = useState<'strict' | 'lenient' | 'disabled'>('strict');

  const { audioInputs, videoInputs, refreshDevices } = useMediaDevices();
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');

  const [cameraPreviewOn, setCameraPreviewOn] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [remoteVideoReady, setRemoteVideoReady] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [telemetry, setTelemetry] = useState<RtcTelemetryStats | null>(null);
  const [copiedObsLink, setCopiedObsLink] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [obsRoomId] = useState(() => getOrCreateObsRoomId());
  const broadcasterRef = useRef<ObsStreamBroadcaster | null>(null);
  const remoteReadyRef = useRef(false);
  const previewOnRef = useRef(false);
  remoteReadyRef.current = remoteVideoReady;
  previewOnRef.current = cameraPreviewOn;

  const stopPreviewTracksOnly = useCallback(() => {
    if (previewStreamRef.current) {
      for (const track of previewStreamRef.current.getTracks()) {
        track.stop();
      }
      previewStreamRef.current = null;
    }
    const local = localVideoRef.current;
    if (local && local.srcObject instanceof MediaStream) {
      const live = local.srcObject.getVideoTracks().some((track) => track.readyState === 'live');
      if (!live) {
        local.pause();
        local.srcObject = null;
      }
    }
  }, []);

  const stopPreviewCamera = useCallback(() => {
    stopPreviewTracksOnly();
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCameraPreviewOn(false);
  }, [stopPreviewTracksOnly]);

  const openCamera = useCallback(async () => {
    setError(null);

    if (previewStreamRef.current) {
      for (const track of previewStreamRef.current.getTracks()) {
        track.stop();
      }
      previewStreamRef.current = null;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera/microphone API is unavailable. Open via http://localhost:5173 or HTTPS.');
      return;
    }

    const videoConstraint: MediaTrackConstraints | boolean = selectedVideoId
      ? { deviceId: { exact: selectedVideoId }, width: { ideal: 1280 }, height: { ideal: 720 } }
      : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
    const audioConstraint: MediaTrackConstraints | boolean = selectedAudioId
      ? { deviceId: { exact: selectedAudioId } }
      : true;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraint,
        audio: audioConstraint,
      });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch (err) {
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Camera/microphone permission was denied. Allow access in your browser address bar.'
            : err instanceof DOMException && err.name === 'NotReadableError'
              ? 'Camera or microphone is already in use by another application.'
              : err instanceof Error
                ? err.message
                : 'Unable to access camera and microphone.';
        setError(msg);
        return;
      }
    }

    if (stream.getVideoTracks().length === 0) {
      setError('No video track found from the selected camera.');
      for (const t of stream.getTracks()) t.stop();
      return;
    }

    previewStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
      void localVideoRef.current.play().catch(() => undefined);
    }
    setCameraPreviewOn(true);
    await refreshDevices();
  }, [refreshDevices, selectedAudioId, selectedVideoId]);

  useEffect(() => {
    if (cameraPreviewOn && previewStreamRef.current && localVideoRef.current) {
      if (localVideoRef.current.srcObject !== previewStreamRef.current) {
        localVideoRef.current.srcObject = previewStreamRef.current;
        void localVideoRef.current.play().catch(() => undefined);
      }
    }
  }, [cameraPreviewOn]);

  useEffect(() => {
    if (phase !== 'connected') return;
    const timer = setInterval(() => setDurationSeconds((d) => d + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    const offerFrom = (video: HTMLVideoElement | null) => {
      const stream = extractStreamFromVideo(video);
      if (!stream || !video) return null;
      return { stream, hint: `${video.videoWidth}x${video.videoHeight}` };
    };
    const offerFromCamera = (stream: MediaStream | null) => {
      const track = stream?.getVideoTracks().find((item) => item.readyState === 'live' && item.enabled);
      if (!stream || !track) return null;
      const { width, height } = track.getSettings();
      return { stream, hint: width && height ? `${width}x${height}` : 'camera' };
    };
    const broadcaster = new ObsStreamBroadcaster(obsRoomId, () => {
      if (remoteReadyRef.current) {
        const remote = offerFrom(remoteVideoRef.current);
        if (remote && remote.hint !== '0x0') return remote;
      }
      const preview = offerFromCamera(previewStreamRef.current);
      if (previewOnRef.current && preview) return preview;
      const local = offerFrom(localVideoRef.current);
      if (local && local.hint !== '0x0') return local;
      return preview;
    });
    broadcaster.start();
    broadcasterRef.current = broadcaster;

    const push = () => broadcaster.notifyStreamUpdated();
    const remote = remoteVideoRef.current;
    const local = localVideoRef.current;
    remote?.addEventListener('playing', push);
    remote?.addEventListener('loadeddata', push);
    remote?.addEventListener('resize', push);
    local?.addEventListener('playing', push);
    local?.addEventListener('loadeddata', push);
    local?.addEventListener('resize', push);

    return () => {
      remote?.removeEventListener('playing', push);
      remote?.removeEventListener('loadeddata', push);
      remote?.removeEventListener('resize', push);
      local?.removeEventListener('playing', push);
      local?.removeEventListener('loadeddata', push);
      local?.removeEventListener('resize', push);
      broadcaster.stop();
      broadcasterRef.current = null;
    };
  }, [obsRoomId]);

  useEffect(() => {
    broadcasterRef.current?.notifyStreamUpdated();
  }, [remoteVideoReady, cameraPreviewOn]);

  useEffect(() => {
    return () => {
      stopPreviewCamera();
      void rtcRef.current?.disconnect();
      wsRef.current?.disconnect();
    };
  }, [stopPreviewCamera]);

  const handleFile = async (file: File) => {
    setError(null);
    const validation = await validateImageDimensions(file);
    if (!validation.valid) {
      setError(validation.error || 'Invalid image');
      return;
    }
    setIsUploading(true);
    try {
      const uploaded = await uploadReferenceImage(file);
      setImageUrl(uploaded.url);
      if (phase === 'connected' && wsRef.current) {
        await pushLiveEdit(prompt.trim(), [uploaded.url], enhance);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleStartTransform = async () => {
    if (!imageUrl.trim()) {
      setError('Upload a reference image first on the left panel.');
      return;
    }
    if (!prompt.trim()) {
      setError('Please enter a character replacement prompt.');
      return;
    }

    setError(null);
    setUpdateNotice(null);
    setDurationSeconds(0);
    setRemoteVideoReady(false);
    setPhase('creating_stream');

    stopPreviewTracksOnly();
    setCameraPreviewOn(false);

    try {
      const session = await createEditingStreamSession({
        prompt: prompt.trim(),
        images: [imageUrl.trim()],
        enhance,
        resolution,
        moderation,
      });

      const id = session.live.live_id || session.live.id || '';
      setLiveId(id);
      setPhase('connecting_ws');

      const ws = new ViduWebSocketService({
        onStatusChange: (s) => setWsStatus(s),
        onMessage: (msg) => {
          if (msg.type !== ViduWsMessageType.EDITING_UPDATE_ACK) return;
          const result = (
            msg.payload as {
              msg?: { success?: boolean; message?: string; code?: string };
            }
          )?.msg;
          if (result?.success === false) {
            setUpdateNotice(null);
            setError(result.message || result.code || 'Live update was rejected.');
            return;
          }
          setUpdateNotice(
            result?.success === true
              ? 'Live character transformation updated.'
              : 'Update sent. Waiting for Vidu to confirm it applied.'
          );
        },
        onError: (err) => setError(err.message),
      });
      wsRef.current = ws;
      await ws.connectAndInitialize(id, 'editing', session.client_secret);

      setPhase('joining_rtc');
      const rtc = new ViduRtcService({
        onRemoteVideoAvailable: () => setRemoteVideoReady(true),
        onTelemetry: (stats) => setTelemetry(stats),
        onError: (err) => setError(err.message),
      });
      rtcRef.current = rtc;
      rtc.setLocalVideoElement(localVideoRef.current);
      rtc.setRemoteVideoElement(remoteVideoRef.current);

      setCameraEnabled(true);
      await rtc.connectAndPublishEditing(session.rtc, {
        audioDeviceId: selectedAudioId || undefined,
        videoDeviceId: selectedVideoId || undefined,
      });
      if (isMuted) {
        await rtc.setMuted(true);
      }
      await refreshDevices();
      setPhase('connected');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start live transformation');
      setPhase('error');
      await rtcRef.current?.disconnect();
      wsRef.current?.disconnect();
    }
  };

  const handleStopStream = async () => {
    setPhase('ending');
    try {
      wsRef.current?.sendHangup('user_hangup');
      await rtcRef.current?.disconnect();
      wsRef.current?.disconnect();
      if (liveId) {
        await queryLiveSession(liveId).catch(() => undefined);
      }
    } finally {
      rtcRef.current = null;
      wsRef.current = null;
      setRemoteVideoReady(false);
      setTelemetry(null);
      setPhase('ended');
    }
  };

  const pushLiveEdit = async (nextPrompt: string, nextImages: string[], nextEnhance: boolean) => {
    if (!wsRef.current) return;
    setError(null);
    setUpdateNotice(
      nextEnhance ? 'Updating live character with prompt enhancement...' : 'Updating live character...'
    );
    try {
      const images = await resolveEditingImages(nextImages);
      wsRef.current.sendEditingUpdate(nextPrompt, images, nextEnhance);
    } catch (err) {
      setUpdateNotice(null);
      setError(err instanceof Error ? err.message : 'Failed to prepare the live update');
    }
  };

  const handleLiveUpdate = () => {
    if (!wsRef.current || phase !== 'connected') return;
    void pushLiveEdit(prompt.trim(), imageUrl.trim() ? [imageUrl.trim()] : [], enhance);
  };

  const handleEnhancePrompt = async () => {
    if (!prompt.trim()) {
      setError('Enter a prompt before enhancing it.');
      return;
    }
    setError(null);
    setIsEnhancing(true);
    try {
      const result = await enhanceEditingPrompt({
        prompt: prompt.trim(),
        images: imageUrl.trim() ? [imageUrl.trim()] : [],
        moderation,
      });
      setPrompt(result.prompt);
      setEnhance(false);
      if (phase === 'connected' && wsRef.current) {
        await pushLiveEdit(result.prompt, imageUrl.trim() ? [imageUrl.trim()] : [], false);
      } else {
        setUpdateNotice('Prompt enhanced. It will be sent as written when the stream starts.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prompt enhancement failed');
    } finally {
      setIsEnhancing(false);
    }
  };

  const toggleMute = async () => {
    const next = !isMuted;
    if (previewStreamRef.current) {
      for (const track of previewStreamRef.current.getAudioTracks()) {
        track.enabled = !next;
      }
    }
    await rtcRef.current?.setMuted(next);
    setIsMuted(next);
  };

  const toggleCamera = async () => {
    const next = !cameraEnabled;
    await rtcRef.current?.setCameraEnabled(next);
    setCameraEnabled(next);
  };

  const obsUrl = obsOutputUrl(obsRoomId);

  const handleCopyObsLink = async () => {
    await navigator.clipboard.writeText(obsUrl);
    setCopiedObsLink(true);
    setTimeout(() => setCopiedObsLink(false), 2500);
  };

  const handleFullscreenOutput = () => {
    const target = remoteVideoReady ? remoteVideoRef.current : localVideoRef.current;
    void target?.requestFullscreen?.().catch(() => undefined);
  };

  const isBusy =
    phase === 'creating_stream' ||
    phase === 'connecting_ws' ||
    phase === 'joining_rtc' ||
    phase === 'ending';
  const isLive = phase === 'connected';

  return (
    <AppShell>
      <div className="space-y-5">
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {updateNotice && (
          <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2.5 text-xs text-violet-200">
            {updateNotice}
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Panel: Real-time Editing (Reference Image & Controls) */}
          <div className="lg:col-span-4 rounded-2xl border border-zinc-800/80 bg-zinc-950/90 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-bold text-white">Real-time Editing</h1>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-300 border border-violet-500/30">
                vidu-s3
              </span>
            </div>

            {/* Upload Reference Image */}
            {!imageUrl ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`rounded-xl border border-dashed py-7 px-4 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${isDragging
                  ? 'border-violet-500 bg-violet-500/10'
                  : 'border-zinc-700 hover:border-zinc-500 bg-zinc-900/60'
                  }`}
              >
                {isUploading ? (
                  <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
                ) : (
                  <div className="flex items-center gap-2 text-sm text-zinc-200 font-medium">
                    <ImagePlus className="w-5 h-5 text-zinc-400" />
                    Upload reference image
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="aspect-[4/3] rounded-xl overflow-hidden border border-zinc-800 bg-zinc-900 relative">
                  <img
                    src={imageUrl}
                    alt="Reference character"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    title="Remove reference image"
                    className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-red-300 hover:text-red-200 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-black/75 text-[11px] text-zinc-200 hover:bg-black cursor-pointer"
                  >
                    Replace
                  </button>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />

            <div className="flex gap-2">
              <input
                type="url"
                value={externalUrlInput}
                onChange={(e) => setExternalUrlInput(e.target.value)}
                placeholder="Or paste direct HTTPS image URL"
                className="flex-1 rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
              />
              <button
                type="button"
                onClick={() => {
                  if (externalUrlInput.trim().startsWith('http')) {
                    setImageUrl(externalUrlInput.trim());
                  }
                }}
                className="px-3 py-2 rounded-xl text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
              >
                Use
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                Character Transformation Prompt
              </label>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enhance}
                  onChange={(e) => setEnhance(e.target.checked)}
                  disabled={isBusy || isEnhancing}
                  className="rounded border-zinc-700 bg-zinc-900 text-violet-500 disabled:opacity-50"
                />
                Enhance prompt
              </label>
              <button
                type="button"
                disabled={isBusy || isEnhancing || !prompt.trim()}
                onClick={() => void handleEnhancePrompt()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                {isEnhancing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-violet-300" />
                )}
                Enhance now
              </button>
              <select
                value={resolution}
                disabled={isLive || isBusy}
                onChange={(e) => setResolution(e.target.value as '720p' | '1080p')}
                className="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1 text-xs text-zinc-300 disabled:opacity-50"
              >
                <option value="720p">Resolution: 720p</option>
                <option value="1080p">Resolution: 1080p</option>
              </select>
              <select
                value={moderation}
                disabled={isLive || isBusy}
                onChange={(e) =>
                  setModeration(e.target.value as 'strict' | 'lenient' | 'disabled')
                }
                className="rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1 text-xs text-zinc-300 disabled:opacity-50"
              >
                <option value="strict">Moderation: Strict</option>
                <option value="lenient">Moderation: Lenient</option>
                <option value="disabled">Moderation: Disabled</option>
              </select>
            </div>

            {/* Hardware Input Selectors */}
            <div className="pt-2 border-t border-zinc-800/80 space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Camera Input
                </label>
                <select
                  disabled={isLive || isBusy}
                  value={selectedVideoId}
                  onFocus={() => void refreshDevices()}
                  onChange={(e) => setSelectedVideoId(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-violet-500 disabled:opacity-50"
                >
                  <option value="">Default Camera</option>
                  {videoInputs.map((cam) => (
                    <option key={cam.deviceId} value={cam.deviceId}>
                      {cam.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Microphone Input
                </label>
                <select
                  disabled={isLive || isBusy}
                  value={selectedAudioId}
                  onFocus={() => void refreshDevices()}
                  onChange={(e) => setSelectedAudioId(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-violet-500 disabled:opacity-50"
                >
                  <option value="">Default Microphone</option>
                  {audioInputs.map((mic) => (
                    <option key={mic.deviceId} value={mic.deviceId}>
                      {mic.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Right Main Stage: Choose an input / Live Camera & Transformed Output */}
          <div className="lg:col-span-8 space-y-4">
            <div className="relative rounded-2xl border border-zinc-800/90 bg-zinc-950 aspect-video overflow-hidden flex items-center justify-center shadow-2xl">
              {/* Main Transformed Output Video (when live and remote stream ready) */}
              <video
                ref={remoteVideoRef}
                autoPlay
                muted
                playsInline
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${isLive && remoteVideoReady ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none'
                  }`}
              />

              {/* Local Hardware Camera Feed (Full stage during preview/connecting; PiP corner once transformed output arrives) */}
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={
                  isLive && remoteVideoReady
                    ? 'absolute bottom-4 right-4 z-20 w-44 aspect-video rounded-xl object-cover scale-x-[-1] border border-white/20 shadow-xl'
                    : `absolute inset-0 w-full h-full object-cover scale-x-[-1] transition-opacity duration-200 ${cameraPreviewOn || isLive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`
                }
              />

              {/* Initial Empty State ("Choose an input to start creating live") */}
              {!cameraPreviewOn && !isLive && !isBusy && (
                <div className="relative z-10 text-center p-8 max-w-md space-y-5">
                  <div className="space-y-2">
                    <h2 className="text-xl font-semibold text-white">
                      Choose an input to start creating live
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Upload a reference image on the left, open your hardware camera, and transform
                      your live feed in real time with Vidu S3.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => void openCamera()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      Open camera
                    </button>

                    {imageUrl && (
                      <button
                        type="button"
                        onClick={() => void handleStartTransform()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white shadow-lg shadow-violet-600/20 cursor-pointer"
                      >
                        <Wand2 className="w-4 h-4" />
                        Transform Live
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Busy / Connecting Overlay */}
              {isBusy && (
                <div className="relative z-20 flex flex-col items-center gap-2 bg-black/75 px-5 py-4 rounded-2xl border border-white/10 backdrop-blur-md">
                  <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
                  <p className="text-xs text-zinc-200">
                    {phase === 'creating_stream'
                      ? 'Creating Vidu S3-Editing stream...'
                      : phase === 'connecting_ws'
                        ? 'Connecting WebSocket control...'
                        : phase === 'joining_rtc'
                          ? 'Joining AliRTC & publishing camera...'
                          : 'Ending stream...'}
                  </p>
                </div>
              )}

              {/* Waiting for remote render overlay while local camera is live */}
              {isLive && !remoteVideoReady && (
                <div className="absolute top-4 right-4 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/75 border border-blue-500/30 text-[11px] text-blue-300 backdrop-blur-md">
                  <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                  Transforming camera feed...
                </div>
              )}

              {/* Top-left Status Badge */}
              <div className="absolute top-4 left-4 z-20 flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full bg-black/75 text-zinc-200 border border-white/10 backdrop-blur-md">
                  {isLive && <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />}
                  {isLive
                    ? remoteVideoReady
                      ? 'VIDU S3 TRANSFORMED'
                      : 'LIVE • PUBLISHING CAMERA'
                    : cameraPreviewOn
                      ? 'CAMERA PREVIEW'
                      : 'READY'}
                </span>
                {isLive && (
                  <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-black/75 text-zinc-300 border border-white/10">
                    {String(Math.floor(durationSeconds / 60)).padStart(2, '0')}:
                    {String(durationSeconds % 60).padStart(2, '0')}
                  </span>
                )}
                {isLive && telemetry && (
                  <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-black/75 text-emerald-300 border border-emerald-500/20">
                    {telemetry.width && telemetry.height
                      ? `${telemetry.width}×${telemetry.height}`
                      : 'LIVE'}
                    {telemetry.fps ? ` • ${telemetry.fps} fps` : ''}
                    {telemetry.bitrateKbps ? ` • ${telemetry.bitrateKbps} kbps` : ''}
                  </span>
                )}
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-950/90 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={!isLive}
                  onClick={() => void toggleCamera()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer disabled:opacity-40 ${!cameraEnabled
                    ? 'bg-red-500/15 border-red-500/30 text-red-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-200 hover:bg-zinc-800'
                    }`}
                >
                  {cameraEnabled ? (
                    <Camera className="w-3.5 h-3.5" />
                  ) : (
                    <CameraOff className="w-3.5 h-3.5" />
                  )}
                  {cameraEnabled ? 'Camera On' : 'Camera Off'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void toggleMute()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border cursor-pointer disabled:opacity-40 ${isMuted
                    ? 'bg-red-500/15 border-red-500/30 text-red-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-200 hover:bg-zinc-800'
                    }`}
                >
                  {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  {isMuted ? 'Unmute Mic' : 'Mute Mic'}
                </button>
                {!isLive && cameraPreviewOn && (
                  <button
                    type="button"
                    onClick={stopPreviewCamera}
                    className="px-3 py-2 rounded-xl text-xs bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Close Camera
                  </button>
                )}
                <span className="text-[11px] font-mono text-zinc-500 ml-1">WS: {wsStatus}</span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyObsLink()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 cursor-pointer"
                >
                  {copiedObsLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied OBS Link
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy OBS Link
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleFullscreenOutput}
                  title="Fullscreen Output"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Fullscreen
                </button>

                {isLive && (
                  <button
                    type="button"
                    onClick={handleLiveUpdate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-violet-200 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Update Character
                  </button>
                )}

                {!isLive && !isBusy ? (
                  <button
                    type="button"
                    onClick={() => void handleStartTransform()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white shadow-lg shadow-violet-600/20 cursor-pointer"
                  >
                    <Wand2 className="w-4 h-4" />
                    Transform Live
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={phase === 'ending'}
                    onClick={() => void handleStopStream()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-500 text-white cursor-pointer disabled:opacity-50"
                  >
                    <PhoneOff className="w-4 h-4" />
                    {phase === 'ending' ? 'Ending...' : 'End Live'}
                  </button>
                )}
              </div>
            </div>
            <p className="px-1 text-[11px] font-mono text-zinc-500 truncate" title={obsUrl}>
              Personal OBS Browser Source: {obsUrl}
            </p>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
