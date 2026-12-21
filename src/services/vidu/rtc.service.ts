import AliRtcEngine from 'aliyun-rtc-sdk';
import type { ViduEditingRtcCredentials, ViduRtcCredentials } from '@/types/vidu';

export interface RtcTelemetryStats {
  width?: number;
  height?: number;
  fps?: number;
  bitrateKbps?: number;
}

export interface RtcServiceCallbacks {
  onRemoteVideoAvailable?: (userId: string) => void;
  onRemoteAudioAvailable?: (userId: string) => void;
  onRemoteUserOffline?: (userId: string) => void;
  onConnectionStateChange?: (state: string) => void;
  onTelemetry?: (stats: RtcTelemetryStats) => void;
  onError?: (error: Error) => void;
}

interface DecodedViduRtcToken {
  appid?: string;
  channelid?: string;
  userid?: string;
  nonce?: string;
  timestamp?: number | string;
  token?: string;
  gslb?: unknown;
}

function tryDecodeBase64JsonToken(token: string): DecodedViduRtcToken | null {
  try {
    const decoded = atob(token);
    const parsed = JSON.parse(decoded) as DecodedViduRtcToken;
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function buildJoinChannelArgs(credentials: {
  app_id?: string;
  channel_id?: string;
  user_id: string;
  token: string;
  token_expire_at?: number;
}): { authInfoOrToken: string | Record<string, unknown>; userName: string } {
  const decoded = tryDecodeBase64JsonToken(credentials.token);

  if (decoded?.gslb) {
    return {
      authInfoOrToken: credentials.token,
      userName: decoded.userid || credentials.user_id,
    };
  }

  // Unwrap Base64 JSON AliRTC token fields so AliRtcEngine receives the inner HMAC `token`
  if (decoded?.appid && decoded?.channelid && decoded?.token) {
    const ts = Number(decoded.timestamp ?? credentials.token_expire_at);
    return {
      authInfoOrToken: {
        appId: decoded.appid,
        channelId: decoded.channelid,
        userId: decoded.userid || credentials.user_id,
        token: decoded.token,
        nonce: decoded.nonce ?? '',
        timestamp: Number.isFinite(ts) && ts > 0 ? ts : Math.floor(Date.now() / 1000) + 3600,
      },
      userName: decoded.userid || credentials.user_id,
    };
  }

  if (!credentials.app_id || !credentials.channel_id) {
    return {
      authInfoOrToken: credentials.token,
      userName: credentials.user_id,
    };
  }

  const parsedTimestamp = Number(credentials.token_expire_at);
  const timestamp =
    Number.isFinite(parsedTimestamp) && parsedTimestamp > 0
      ? parsedTimestamp
      : Math.floor(Date.now() / 1000) + 3600;

  return {
    authInfoOrToken: {
      appId: credentials.app_id,
      channelId: credentials.channel_id,
      userId: credentials.user_id,
      token: credentials.token,
      timestamp,
    },
    userName: credentials.user_id,
  };
}

export class ViduRtcService {
  private engine: AliRtcEngine | null = null;
  private localMicStream: MediaStream | null = null;
  private localVideoElement: HTMLVideoElement | null = null;
  private remoteVideoElement: HTMLVideoElement | null = null;
  private remoteUserId: string | null = null;
  private attachedRemoteUserId: string | null = null;
  private attachedRemoteEl: HTMLVideoElement | null = null;
  private telemetryTimer: ReturnType<typeof setInterval> | null = null;
  private localPreviewTimer: ReturnType<typeof setTimeout> | null = null;
  private playbackTimer: ReturnType<typeof setInterval> | null = null;
  private muted = false;
  private volume = 1;
  private callbacks: RtcServiceCallbacks;

  constructor(callbacks: RtcServiceCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public setLocalVideoElement(el: HTMLVideoElement | null): void {
    this.localVideoElement = el;
    if (el && this.localMicStream) {
      el.srcObject = this.localMicStream;
    }
  }

  public setRemoteVideoElement(el: HTMLVideoElement | null): void {
    this.remoteVideoElement = el;
    if (el) {
      el.volume = this.volume;
    }
    if (el && this.engine && this.remoteUserId) {
      this.attachRemoteView(this.remoteUserId, el);
    }
  }

  private attachRemoteView(userId: string, el: HTMLVideoElement): void {
    if (!this.engine) return;
    el.autoplay = true;
    el.playsInline = true;
    if (this.attachedRemoteUserId === userId && this.attachedRemoteEl === el && el.srcObject) {
      if (el.paused) void el.play().catch(() => undefined);
      return;
    }
    try {
      const engineAny = this.engine as unknown as Record<string, (...args: unknown[]) => unknown>;
      if (typeof engineAny.setRemoteViewConfig === 'function') {
        engineAny.setRemoteViewConfig(el, userId, 1);
        this.attachedRemoteUserId = userId;
        this.attachedRemoteEl = el;
        void el.play().catch(() => undefined);
      }
    } catch (err) {
      this.callbacks.onError?.(
        err instanceof Error ? err : new Error('Failed to attach remote avatar video')
      );
    }
  }

  private releaseDeadLocalPreview(): void {
    const el = this.localVideoElement;
    if (!el || !(el.srcObject instanceof MediaStream)) return;
    const live = el.srcObject.getVideoTracks().some((track) => track.readyState === 'live');
    if (live) return;
    el.pause();
    el.srcObject = null;
  }

  private async refreshLocalPreview(): Promise<void> {
    const engine = this.engine as unknown as Record<string, (...args: unknown[]) => unknown> | null;
    const el = this.localVideoElement;
    if (!engine || !el) return;
    el.muted = true;
    el.autoplay = true;
    el.playsInline = true;
    try {
      if (typeof engine.startPreview === 'function') {
        await engine.startPreview();
      }
      if (el.paused) await el.play().catch(() => undefined);
      await this.preferSmoothCamera();
    } catch {
      // The camera can still be reopening after the preview tracks were released.
    }
  }

  private async preferSmoothCamera(): Promise<void> {
    const stream = this.localVideoElement?.srcObject;
    if (!(stream instanceof MediaStream)) return;
    const track = stream.getVideoTracks().find((item) => item.readyState === 'live');
    if (!track) return;
    track.contentHint = 'motion';
    try {
      await track.applyConstraints({
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, min: 24 },
      });
    } catch {
      try {
        await track.applyConstraints({ frameRate: { ideal: 30 } });
      } catch {
        // The camera cannot raise its frame rate.
      }
    }
  }

  private schedulePreviewRebind(): void {
    if (this.localPreviewTimer) clearTimeout(this.localPreviewTimer);
    // AliRTC drops the view about 100ms after opening the camera and leaves the last frame painted.
    this.localPreviewTimer = setTimeout(() => {
      this.localPreviewTimer = null;
      void this.refreshLocalPreview();
    }, 350);
  }

  private startPlaybackWatch(): void {
    if (this.playbackTimer) clearInterval(this.playbackTimer);
    this.playbackTimer = setInterval(() => {
      const local = this.localVideoElement;
      if (local) {
        const stream = local.srcObject instanceof MediaStream ? local.srcObject : null;
        const live = stream?.getVideoTracks().some((track) => track.readyState === 'live') ?? false;
        if (!live) void this.refreshLocalPreview();
        else if (local.paused) void local.play().catch(() => undefined);
      }
      const remote = this.remoteVideoElement;
      if (remote?.paused && remote.srcObject) {
        remote.autoplay = true;
        remote.playsInline = true;
        void remote.play().catch(() => undefined);
      }
    }, 1000);
  }

  private clearPlaybackTimers(): void {
    if (this.localPreviewTimer) clearTimeout(this.localPreviewTimer);
    if (this.playbackTimer) clearInterval(this.playbackTimer);
    this.localPreviewTimer = null;
    this.playbackTimer = null;
  }

  public async requestMicrophonePermission(deviceId?: string): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access is not supported in this browser.');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { exact: deviceId } } : true,
        video: false,
      });
      this.localMicStream = stream;
      return stream;
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        throw new Error('Microphone permission was denied. Please allow microphone access to speak with the avatar.');
      }
      throw new Error(
        err instanceof Error ? err.message : 'Unable to access microphone device.'
      );
    }
  }

  public async connectAndPublish(
    credentials: ViduRtcCredentials,
    deviceId?: string
  ): Promise<void> {
    // Ensure microphone permission is granted before joining the RTC room
    await this.requestMicrophonePermission(deviceId);

    const engine = new AliRtcEngine();
    this.engine = engine;
    const engineAny = engine as unknown as Record<string, (...args: unknown[]) => unknown>;

    if (typeof engineAny.on === 'function') {
      engineAny.on('remoteUserOnLineNotify', (userId: string) => {
        this.remoteUserId = userId;
        this.callbacks.onRemoteVideoAvailable?.(userId);
        if (this.remoteVideoElement) {
          this.attachRemoteView(userId, this.remoteVideoElement);
        }
      });

      engineAny.on('videoSubscribeStateChanged', (userId: string, _oldState: unknown, newState: number) => {
        // State 3 = Subscribed in AliRTC
        if (newState === 3) {
          this.remoteUserId = userId;
          this.callbacks.onRemoteVideoAvailable?.(userId);
          if (this.remoteVideoElement) {
            this.attachRemoteView(userId, this.remoteVideoElement);
          }
        }
      });

      engineAny.on('audioSubscribeStateChanged', (userId: string, _oldState: unknown, newState: number) => {
        if (newState === 3) {
          this.callbacks.onRemoteAudioAvailable?.(userId);
        }
      });

      engineAny.on('remoteTrackAvailableNotify', (userId: string, _audioTrack: number, videoTrack: number) => {
        console.info('[ViduRTC] remoteTrackAvailableNotify:', userId, 'videoTrack:', videoTrack);
        if (videoTrack > 0) {
          this.remoteUserId = userId;
          if (this.remoteVideoElement) {
            this.attachRemoteView(userId, this.remoteVideoElement);
          }
          if (typeof engineAny.subscribeRemoteMediaStream === 'function') {
            engineAny.subscribeRemoteMediaStream(userId, videoTrack, true, false);
          }
          this.callbacks.onRemoteVideoAvailable?.(userId);
        }
      });

      engineAny.on('remoteTrackAvailableChange', (userId: string, _audioTrack: number, videoTrack: number) => {
        if (videoTrack > 0) {
          this.remoteUserId = userId;
          this.callbacks.onRemoteVideoAvailable?.(userId);
          if (this.remoteVideoElement) {
            this.attachRemoteView(userId, this.remoteVideoElement);
          }
        }
      });

      engineAny.on('remoteVideoAutoPlayFail', (userId: string, track: number) => {
        if (typeof engineAny.resumeRemoteMediaStream === 'function') {
          engineAny.resumeRemoteMediaStream(userId, track);
        }
      });

      engineAny.on('remoteUserOffLineNotify', (userId: string) => {
        if (this.remoteUserId === userId) {
          this.remoteUserId = null;
        }
        this.callbacks.onRemoteUserOffline?.(userId);
      });

      engineAny.on('connectionStatusChange', (status: number) => {
        this.callbacks.onConnectionStateChange?.(String(status));
      });
    }

    // Only publish microphone audio; do not auto-publish local camera video
    if (typeof engineAny.publishLocalVideoStream === 'function') {
      await engineAny.publishLocalVideoStream(false);
    }
    if (typeof engineAny.publishLocalAudioStream === 'function') {
      await engineAny.publishLocalAudioStream(true);
    }

    const { authInfoOrToken, userName } = buildJoinChannelArgs(credentials);

    if (typeof engineAny.joinChannel === 'function') {
      await engineAny.joinChannel(authInfoOrToken, userName);
      this.startTelemetryPolling();
    } else {
      throw new Error('AliRtcEngine.joinChannel is unavailable in the loaded SDK');
    }

    if (typeof engineAny.getOnlineRemoteUsers === 'function') {
      const online = engineAny.getOnlineRemoteUsers() as string[] | undefined;
      const target = online?.[0];
      if (target) {
        this.remoteUserId = target;
        this.callbacks.onRemoteVideoAvailable?.(target);
        if (this.remoteVideoElement) {
          this.attachRemoteView(target, this.remoteVideoElement);
        }
      }
    }

    if (deviceId && typeof engineAny.setCurrentAudioCaptureDevice === 'function') {
      await engineAny.setCurrentAudioCaptureDevice(deviceId);
    }
  }

  /**
   * Connect to AliRTC in Vidu S3-Editing (Character Replacement) mode:
   * Publishes local camera video + mic audio and subscribes to the rendered output stream.
   */
  public async connectAndPublishEditing(
    credentials: ViduEditingRtcCredentials,
    options?: string | { audioDeviceId?: string; videoDeviceId?: string }
  ): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera and microphone access are not supported in this browser.');
    }

    const audioDeviceId = typeof options === 'string' ? options : options?.audioDeviceId;
    const videoDeviceId = typeof options === 'object' ? options?.videoDeviceId : undefined;

    // Request real hardware camera & microphone permissions, then release tracks
    // so AliRtcEngine can acquire exclusive hardware capture without Windows device lock.
    try {
      const permStream = await navigator.mediaDevices.getUserMedia({
        video: videoDeviceId
          ? { deviceId: { exact: videoDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: audioDeviceId ? { deviceId: { exact: audioDeviceId } } : true,
      });
      for (const track of permStream.getTracks()) {
        track.stop();
      }
      this.releaseDeadLocalPreview();
      await new Promise((resolve) => setTimeout(resolve, 200));
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        throw new Error('Camera/microphone permission was denied. Please allow access to use Character Replacement.');
      }
      throw new Error(err instanceof Error ? err.message : 'Unable to access camera or microphone.');
    }

    const engine = new AliRtcEngine();
    this.engine = engine;
    const engineAny = engine as unknown as Record<string, (...args: unknown[]) => unknown>;

    if (audioDeviceId && typeof engineAny.setCurrentAudioCaptureDevice === 'function') {
      await engineAny.setCurrentAudioCaptureDevice(audioDeviceId);
    }
    if (videoDeviceId && typeof engineAny.setCurrentCamera === 'function') {
      await engineAny.setCurrentCamera(videoDeviceId);
    }
    if (typeof engineAny.setCameraCapturerConfiguration === 'function') {
      try {
        await engineAny.setCameraCapturerConfiguration({
          width: 1280,
          height: 720,
          frameRate: 30,
          maxSendFrameRate: 30,
        });
      } catch {
        // Preview still starts, then the live track is raised to 30 fps.
      }
    }
    if (typeof engineAny.setRemoteDefaultVideoStreamType === 'function') {
      engineAny.setRemoteDefaultVideoStreamType(1);
    }

    this.releaseDeadLocalPreview();
    if (this.localVideoElement) {
      this.localVideoElement.muted = true;
      this.localVideoElement.autoplay = true;
      this.localVideoElement.playsInline = true;
    }
    if (this.localVideoElement && typeof engineAny.setLocalViewConfig === 'function') {
      await engineAny.setLocalViewConfig(this.localVideoElement, 1);
    }
    if (typeof engineAny.startPreview === 'function') {
      await engineAny.startPreview();
      this.schedulePreviewRebind();
    } else if (typeof engineAny.enableLocalVideo === 'function') {
      await engineAny.enableLocalVideo(true);
    }

    if (typeof engineAny.on === 'function') {
      engineAny.on('remoteUserOnLineNotify', (userId: string) => {
        console.info('[ViduRTC] remoteUserOnLineNotify:', userId, 'expected render_uid:', credentials.render_uid);
        if (!credentials.render_uid || userId === credentials.render_uid) {
          this.remoteUserId = userId;
          if (this.remoteVideoElement) {
            this.attachRemoteView(userId, this.remoteVideoElement);
          }
        }
      });

      engineAny.on('videoSubscribeStateChanged', (userId: string, _oldState: unknown, newState: number) => {
        console.info('[ViduRTC] videoSubscribeStateChanged:', userId, 'state:', newState);
        if (newState === 3 && (!credentials.render_uid || userId === credentials.render_uid)) {
          this.remoteUserId = userId;
          if (this.remoteVideoElement) {
            this.attachRemoteView(userId, this.remoteVideoElement);
          }
          this.callbacks.onRemoteVideoAvailable?.(userId);
        }
      });

      engineAny.on('audioSubscribeStateChanged', (userId: string, _oldState: unknown, newState: number) => {
        if (newState === 3) {
          this.callbacks.onRemoteAudioAvailable?.(userId);
        }
      });

      engineAny.on('remoteTrackAvailableNotify', (userId: string, _audioTrack: number, videoTrack: number) => {
        console.info('[ViduRTC] remoteTrackAvailableNotify:', userId, 'videoTrack:', videoTrack);
        if (videoTrack > 0 && (!credentials.render_uid || userId === credentials.render_uid)) {
          this.remoteUserId = userId;
          if (this.remoteVideoElement) {
            this.attachRemoteView(userId, this.remoteVideoElement);
          }
          if (typeof engineAny.subscribeRemoteMediaStream === 'function') {
            engineAny.subscribeRemoteMediaStream(userId, videoTrack, true, false);
          }
          this.callbacks.onRemoteVideoAvailable?.(userId);
        }
      });

      engineAny.on('remoteTrackAvailableChange', (userId: string, _audioTrack: number, videoTrack: number) => {
        console.info('[ViduRTC] remoteTrackAvailableChange:', userId, 'videoTrack:', videoTrack);
        if (videoTrack > 0 && (!credentials.render_uid || userId === credentials.render_uid)) {
          this.remoteUserId = userId;
          if (this.remoteVideoElement) {
            this.attachRemoteView(userId, this.remoteVideoElement);
          }
          if (typeof engineAny.subscribeRemoteMediaStream === 'function') {
            engineAny.subscribeRemoteMediaStream(userId, videoTrack, true, false);
          }
          this.callbacks.onRemoteVideoAvailable?.(userId);
        }
      });

      engineAny.on('remoteVideoAutoPlayFail', (userId: string, track: number) => {
        console.warn('[ViduRTC] remoteVideoAutoPlayFail:', userId, track);
        if (this.remoteVideoElement) {
          this.remoteVideoElement.muted = true;
          void this.remoteVideoElement.play().catch(() => undefined);
        }
        if (typeof engineAny.resumeRemoteMediaStream === 'function') {
          engineAny.resumeRemoteMediaStream(userId, track);
        }
      });

      engineAny.on('occurError', (err: unknown) => {
        console.error('[ViduRTC] occurError:', err);
      });

      engineAny.on('remoteSubscribeError', (err: unknown, uid?: string) => {
        console.error('[ViduRTC] remoteSubscribeError:', uid, err);
      });

      engineAny.on('remoteUserOffLineNotify', (userId: string) => {
        if (this.remoteUserId === userId) {
          this.remoteUserId = null;
          this.attachedRemoteUserId = null;
          this.attachedRemoteEl = null;
        }
        this.callbacks.onRemoteUserOffline?.(userId);
      });
    }

    if (typeof engineAny.publishLocalVideoStream === 'function') {
      await engineAny.publishLocalVideoStream(true);
    }
    if (typeof engineAny.publishLocalAudioStream === 'function') {
      await engineAny.publishLocalAudioStream(true);
    }

    const { authInfoOrToken, userName } = buildJoinChannelArgs(credentials);

    if (typeof engineAny.joinChannel === 'function') {
      await engineAny.joinChannel(authInfoOrToken, userName);
      this.startTelemetryPolling();
      this.startPlaybackWatch();
      this.schedulePreviewRebind();
    } else {
      throw new Error('AliRtcEngine.joinChannel is unavailable in the loaded SDK');
    }

    // Check if the remote Vidu renderer user is already in the room upon joining
    if (typeof engineAny.getOnlineRemoteUsers === 'function') {
      const online = engineAny.getOnlineRemoteUsers() as string[] | undefined;
      console.info('[ViduRTC] getOnlineRemoteUsers:', online);
      const target = online?.find((uid) => !credentials.render_uid || uid === credentials.render_uid);
      if (target) {
        this.remoteUserId = target;
        if (this.remoteVideoElement) {
          this.attachRemoteView(target, this.remoteVideoElement);
        }
      }
    }
  }

  public async setCameraEnabled(enabled: boolean): Promise<void> {
    if (this.localMicStream) {
      for (const track of this.localMicStream.getVideoTracks()) {
        track.enabled = enabled;
      }
    }
    if (this.engine) {
      const engineAny = this.engine as unknown as Record<string, (...args: unknown[]) => unknown>;
      if (typeof engineAny.muteLocalCamera === 'function') {
        await engineAny.muteLocalCamera(!enabled);
      }
    }
  }

  private startTelemetryPolling(): void {
    this.stopTelemetryPolling();
    this.telemetryTimer = setInterval(async () => {
      if (!this.engine) return;
      const stats: RtcTelemetryStats = {};

      if (this.remoteVideoElement && this.remoteVideoElement.videoWidth > 0) {
        stats.width = this.remoteVideoElement.videoWidth;
        stats.height = this.remoteVideoElement.videoHeight;
      }

      const engineAny = this.engine as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
      if (typeof engineAny.getStats === 'function') {
        try {
          const rtcStats = (await engineAny.getStats()) as Record<string, unknown> | undefined;
          if (rtcStats) {
            if (typeof rtcStats.videoReceivedBitrate === 'number') {
              stats.bitrateKbps = Math.round(rtcStats.videoReceivedBitrate / 1000);
            } else if (typeof rtcStats.receivedBitrate === 'number') {
              stats.bitrateKbps = Math.round(rtcStats.receivedBitrate / 1000);
            }
            if (typeof rtcStats.videoReceivedFrameRate === 'number') {
              stats.fps = Math.round(rtcStats.videoReceivedFrameRate);
            }
          }
        } catch {
          // Ignore transient stats errors
        }
      }

      if (stats.width || stats.bitrateKbps || stats.fps) {
        this.callbacks.onTelemetry?.(stats);
      }
    }, 2000);
  }

  private stopTelemetryPolling(): void {
    if (this.telemetryTimer) {
      clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
  }

  public async setMuted(muted: boolean): Promise<void> {
    this.muted = muted;
    if (this.localMicStream) {
      for (const track of this.localMicStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    if (this.engine) {
      const engineAny = this.engine as unknown as Record<string, (...args: unknown[]) => unknown>;
      if (typeof engineAny.muteLocalMic === 'function') {
        await engineAny.muteLocalMic(muted);
      } else if (typeof engineAny.setAudioMuted === 'function') {
        engineAny.setAudioMuted(muted);
      }
      if (typeof engineAny.publishLocalAudioStream === 'function') {
        await engineAny.publishLocalAudioStream(!muted);
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.remoteVideoElement) {
      this.remoteVideoElement.volume = this.volume;
    }
  }

  public async disconnect(): Promise<void> {
    this.clearPlaybackTimers();
    this.stopTelemetryPolling();
    if (this.localMicStream) {
      for (const track of this.localMicStream.getTracks()) {
        track.stop();
      }
      this.localMicStream = null;
    }

    if (this.engine) {
      const engineAny = this.engine as unknown as Record<string, (...args: unknown[]) => unknown>;
      try {
        if (typeof engineAny.publishLocalAudioStream === 'function') {
          await engineAny.publishLocalAudioStream(false);
        }
        if (typeof engineAny.leaveChannel === 'function') {
          await engineAny.leaveChannel();
        }
        if (typeof engineAny.destroy === 'function') {
          engineAny.destroy();
        }
      } catch {
        // Best-effort cleanup during teardown
      }
      this.engine = null;
    }

    if (this.localVideoElement) {
      this.localVideoElement.srcObject = null;
    }
    if (this.remoteVideoElement) {
      this.remoteVideoElement.srcObject = null;
    }
    this.remoteUserId = null;
    this.attachedRemoteUserId = null;
    this.attachedRemoteEl = null;
  }
}
