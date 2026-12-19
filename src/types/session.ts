import type { ViduCallMode, ViduLiveStatus, ViduRtcCredentials } from './vidu';

export type ConnectionPhase =
  | 'idle'
  | 'creating_session'
  | 'connecting_ws'
  | 'awaiting_conn_init_ack'
  | 'joining_rtc'
  | 'connected'
  | 'ending'
  | 'ended'
  | 'error';

export interface LiveSessionRecord {
  id: string;
  avatarId: string;
  avatarName: string;
  avatarImageUrl: string;
  viduLiveId: string;
  model: string;
  callMode: ViduCallMode;
  status: ViduLiveStatus | 'failed';
  startedAt: string;
  endedAt?: string;
  durationSeconds: number;
  billedSeconds?: number;
  creditsCost?: number;
  recordingEnabled: boolean;
  recordingAvailable: boolean;
  recordingUrl?: string;
  errorMessage?: string;
}

export interface ActiveSessionCredentials {
  liveId: string;
  clientSecret: string;
  model: string;
  status: ViduLiveStatus;
  rtc: ViduRtcCredentials;
  recordingEnabled: boolean;
}
