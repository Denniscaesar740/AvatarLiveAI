import {
  createLiveSession,
  queryLiveSession,
  queryRecording,
  type CreateSessionInput,
} from './vidu-client';
import { ViduWebSocketService } from './websocket.service';
import { ViduRtcService } from './rtc.service';
import type { ActiveSessionCredentials } from '@/types/session';
import type { ViduLiveInfo, ViduRecordingResponse } from '@/types/vidu';

export async function initializeViduSession(input: CreateSessionInput): Promise<ActiveSessionCredentials> {
  const response = await createLiveSession(input);
  return {
    liveId: response.live.id,
    clientSecret: response.client_secret,
    model: response.live.model,
    status: response.live.status,
    rtc: response.rtc,
    recordingEnabled: Boolean(response.recording?.enabled),
  };
}

export async function terminateViduSession(
  liveId: string,
  wsService: ViduWebSocketService,
  rtcService: ViduRtcService,
  options: { maxPollAttempts?: number; pollIntervalMs?: number } = {}
): Promise<ViduLiveInfo | null> {
  const maxAttempts = options.maxPollAttempts ?? 8;
  const pollIntervalMs = options.pollIntervalMs ?? 1500;

  // 1-2. Send hangup via WebSocket
  wsService.sendHangup('user_hangup');

  // 3-6. Leave RTC room, stop local mic tracks, close WebSocket
  await rtcService.disconnect();
  wsService.disconnect();

  // 7-8. Poll GET /live/v1/lives/{live_id} until live.status === 'ended'
  let latest: ViduLiveInfo | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await queryLiveSession(liveId);
      latest = res.live;
      if (res.live.status === 'ended') {
        return res.live;
      }
    } catch {
      // Retry on transient query failure
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  return latest;
}

export async function fetchSessionRecording(liveId: string): Promise<ViduRecordingResponse> {
  return queryRecording(liveId);
}
