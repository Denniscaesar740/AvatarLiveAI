export const VIDU_MODEL = 'vidu-s3' as const;

export type ViduCallMode = 'video' | 'audio';

export type ViduLiveStatus =
  | 'waiting'
  | 'prepared'
  | 'on_live'
  | 'ending'
  | 'ended';

export interface ViduCreateSessionRequest {
  model: typeof VIDU_MODEL;
  call_mode: ViduCallMode;
  avatar: {
    persona: string;
    image_uri: string;
    voice?: string;
  };
  recording?: {
    enabled: boolean;
  };
}

export interface ViduRtcCredentials {
  provider: string;
  app_id: string;
  channel_id: string;
  user_id: string;
  token: string;
  token_expire_at?: number;
}

export interface ViduLiveInfo {
  id: string;
  status: ViduLiveStatus;
  model: string;
  resolution?: string;
  call_mode?: ViduCallMode;
  billed_seconds?: number;
  credits_cost?: number;
  started_at?: string;
  ended_at?: string;
}

export interface ViduCreateSessionResponse {
  live: ViduLiveInfo;
  client_secret: string;
  rtc: ViduRtcCredentials;
  recording?: {
    enabled: boolean;
  };
}

export interface ViduQuerySessionResponse {
  live: ViduLiveInfo;
}

export interface ViduRecordingResponse {
  available: boolean;
  recording_url?: string;
  url?: string;
  status?: string;
  duration_seconds?: number;
}

/** Vidu WebSocket Control Protocol Message Types */
export const ViduWsMessageType = {
  CONN_INIT: 1,
  CONN_INIT_ACK: 2,
  HANGUP: 5,
  EDITING_UPDATE: 19,
  EDITING_UPDATE_ACK: 104,
} as const;

export interface ViduCreateEditingStreamRequest {
  model: typeof VIDU_MODEL;
  prompt: string;
  images: string[];
  enhance?: boolean;
  resolution?: '720p' | '1080p';
  moderation?: 'strict' | 'lenient' | 'disabled';
}

export interface ViduEditingRtcCredentials {
  provider?: string;
  app_id?: string;
  channel_id?: string;
  user_id: string;
  token: string;
  render_uid?: string;
  token_expire_at?: number;
}

export interface ViduCreateEditingStreamResponse {
  live: {
    live_id?: string;
    id?: string;
    status: string;
    live_type?: string;
    model: string;
  };
  client_secret: string;
  rtc: ViduEditingRtcCredentials;
}

export interface ViduWsMessage<T = Record<string, unknown>> {
  type: number;
  live_id: string;
  conn_id?: string;
  seq_id: number;
  payload: T;
}

export interface ViduConnInitPayload {
  conn_init: {
    version: number;
  };
}

export interface ViduConnInitAckPayload {
  conn_init_ack: {
    success: boolean;
    conn_id?: string;
    error_code?: string;
    error_msg?: string;
  };
}

export interface ViduHangupPayload {
  hangup: {
    hangup_reason: string;
  };
}

export interface ViduApiErrorResponse {
  error: string;
  code: string;
  details?: string;
  retryable?: boolean;
}
