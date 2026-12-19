import { useCallback, useEffect, useRef, useState } from 'react';
import { ViduWebSocketService, type WsStatus } from '@/services/vidu/websocket.service';
import { ViduRtcService } from '@/services/vidu/rtc.service';
import { initializeViduSession, terminateViduSession } from '@/services/vidu/session.service';
import { useAppStore } from '@/store/app-store';
import type { Avatar } from '@/types/avatar';
import type { ConnectionPhase, LiveSessionRecord } from '@/types/session';

export interface LiveSessionState {
  phase: ConnectionPhase;
  wsStatus: WsStatus;
  liveId: string | null;
  error: string | null;
  isMuted: boolean;
  volume: number;
  durationSeconds: number;
  remoteVideoReady: boolean;
  remoteAudioReady: boolean;
  selectedAudioDeviceId: string;
}

export function useLiveSession() {
  const addSession = useAppStore((s) => s.addSession);
  const updateSession = useAppStore((s) => s.updateSession);

  const wsRef = useRef<ViduWebSocketService | null>(null);
  const rtcRef = useRef<ViduRtcService | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const sessionRecordIdRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startInFlightRef = useRef(false);

  const [state, setState] = useState<LiveSessionState>({
    phase: 'idle',
    wsStatus: 'disconnected',
    liveId: null,
    error: null,
    isMuted: false,
    volume: 1,
    durationSeconds: 0,
    remoteVideoReady: false,
    remoteAudioReady: false,
    selectedAudioDeviceId: '',
  });

  const attachVideoElement = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
    rtcRef.current?.setRemoteVideoElement(el);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startCall = useCallback(
    async (avatar: Avatar, audioDeviceId?: string) => {
      if (startInFlightRef.current) return;
      startInFlightRef.current = true;

      stopTimer();
      setState((prev) => ({
        ...prev,
        phase: 'creating_session',
        wsStatus: 'disconnected',
        liveId: null,
        error: null,
        durationSeconds: 0,
        remoteVideoReady: false,
        remoteAudioReady: false,
        selectedAudioDeviceId: audioDeviceId || prev.selectedAudioDeviceId,
      }));

      const localSessionId = `sess_${Date.now()}`;
      sessionRecordIdRef.current = localSessionId;

      try {
        // 1. Create Vidu S3 Session
        const creds = await initializeViduSession({
          callMode: avatar.configuration.callMode,
          persona: avatar.configuration.persona,
          imageUri: avatar.referenceImageUrl,
          voice: avatar.configuration.voice,
          enableRecording: avatar.configuration.enableRecording,
        });

        const startedAt = new Date().toISOString();
        const record: LiveSessionRecord = {
          id: localSessionId,
          avatarId: avatar.id,
          avatarName: avatar.name,
          avatarImageUrl: avatar.referenceImageUrl,
          viduLiveId: creds.liveId,
          model: creds.model,
          callMode: avatar.configuration.callMode,
          status: creds.status,
          startedAt,
          durationSeconds: 0,
          recordingEnabled: creds.recordingEnabled,
          recordingAvailable: false,
        };
        addSession(record);

        setState((prev) => ({
          ...prev,
          liveId: creds.liveId,
          phase: 'connecting_ws',
        }));

        // 2. Establish WebSocket Control Channel & wait for conn_init_ack (success = true)
        const ws = new ViduWebSocketService({
          onStatusChange: (wsStatus) => {
            setState((prev) => ({
              ...prev,
              wsStatus,
              ...(wsStatus === 'initializing' ? { phase: 'awaiting_conn_init_ack' } : {}),
            }));
          },
          onError: (err) => {
            setState((prev) => ({ ...prev, error: err.message }));
          },
        });
        wsRef.current = ws;

        await ws.connectAndInitialize(creds.liveId, 'avatar', creds.clientSecret);

        // 3. Join AliRTC room, publish microphone, subscribe to avatar media
        setState((prev) => ({ ...prev, phase: 'joining_rtc' }));

        const rtc = new ViduRtcService({
          onRemoteVideoAvailable: () => {
            setState((prev) => ({ ...prev, remoteVideoReady: true }));
          },
          onRemoteAudioAvailable: () => {
            setState((prev) => ({ ...prev, remoteAudioReady: true }));
          },
          onError: (err) => {
            setState((prev) => ({ ...prev, error: err.message }));
          },
        });
        rtcRef.current = rtc;
        if (videoElRef.current) {
          rtc.setRemoteVideoElement(videoElRef.current);
        }

        await rtc.connectAndPublish(creds.rtc, audioDeviceId || state.selectedAudioDeviceId || undefined);

        updateSession(localSessionId, { status: 'on_live' });
        setState((prev) => ({ ...prev, phase: 'connected' }));

        timerRef.current = setInterval(() => {
          setState((prev) => ({ ...prev, durationSeconds: prev.durationSeconds + 1 }));
        }, 1000);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to start live call';
        setState((prev) => ({ ...prev, phase: 'error', error: message }));
        if (sessionRecordIdRef.current) {
          updateSession(sessionRecordIdRef.current, {
            status: 'failed',
            endedAt: new Date().toISOString(),
            errorMessage: message,
          });
        }
        await rtcRef.current?.disconnect();
        wsRef.current?.disconnect();
      } finally {
        startInFlightRef.current = false;
      }
    },
    [addSession, state.selectedAudioDeviceId, stopTimer, updateSession]
  );

  const endCall = useCallback(async () => {
    stopTimer();
    const liveId = state.liveId;
    const duration = state.durationSeconds;
    const recordId = sessionRecordIdRef.current;

    setState((prev) => ({ ...prev, phase: 'ending' }));

    try {
      if (liveId && wsRef.current && rtcRef.current) {
        const finalInfo = await terminateViduSession(liveId, wsRef.current, rtcRef.current);
        if (recordId) {
          updateSession(recordId, {
            status: finalInfo?.status || 'ended',
            endedAt: finalInfo?.ended_at || new Date().toISOString(),
            durationSeconds: duration,
            billedSeconds: finalInfo?.billed_seconds,
            creditsCost: finalInfo?.credits_cost,
          });
        }
      } else {
        await rtcRef.current?.disconnect();
        wsRef.current?.disconnect();
      }
    } catch (err) {
      if (recordId) {
        updateSession(recordId, {
          endedAt: new Date().toISOString(),
          durationSeconds: duration,
          errorMessage: err instanceof Error ? err.message : 'Session termination error',
        });
      }
    } finally {
      wsRef.current = null;
      rtcRef.current = null;
      setState((prev) => ({
        ...prev,
        phase: 'ended',
        wsStatus: 'disconnected',
        remoteVideoReady: false,
        remoteAudioReady: false,
      }));
    }
  }, [state.durationSeconds, state.liveId, stopTimer, updateSession]);

  const toggleMute = useCallback(async () => {
    const nextMuted = !state.isMuted;
    await rtcRef.current?.setMuted(nextMuted);
    setState((prev) => ({ ...prev, isMuted: nextMuted }));
  }, [state.isMuted]);

  const setVolume = useCallback((volume: number) => {
    rtcRef.current?.setVolume(volume);
    setState((prev) => ({ ...prev, volume }));
  }, []);

  const setSelectedAudioDeviceId = useCallback((deviceId: string) => {
    setState((prev) => ({ ...prev, selectedAudioDeviceId: deviceId }));
  }, []);

  useEffect(() => {
    return () => {
      stopTimer();
      void rtcRef.current?.disconnect();
      wsRef.current?.disconnect();
    };
  }, [stopTimer]);

  return {
    ...state,
    attachVideoElement,
    startCall,
    endCall,
    toggleMute,
    setVolume,
    setSelectedAudioDeviceId,
  };
}
