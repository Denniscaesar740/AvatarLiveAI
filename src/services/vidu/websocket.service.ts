import { useAppStore } from '@/store/app-store';
import {
  ViduWsMessageType,
  type ViduConnInitAckPayload,
  type ViduConnInitPayload,
  type ViduHangupPayload,
  type ViduWsMessage,
} from '@/types/vidu';

export type WsStatus =
  | 'disconnected'
  | 'connecting'
  | 'initializing'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface WebSocketServiceCallbacks {
  onStatusChange?: (status: WsStatus) => void;
  onMessage?: (message: ViduWsMessage) => void;
  onError?: (error: Error) => void;
  onClose?: (code: number, reason: string) => void;
}

const NOT_READY_RETRY_DELAY_MS = 3000;
const MAX_INIT_ATTEMPTS = 8;

export class ViduWebSocketService {
  private ws: WebSocket | null = null;
  private liveId = '';
  private mode: 'avatar' | 'editing' = 'avatar';
  private clientSecret?: string;
  private connId: string | undefined;
  private seqId = 0;
  private status: WsStatus = 'disconnected';
  private initInFlight = false;
  private initialized = false;
  private manualDisconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: WebSocketServiceCallbacks;

  constructor(callbacks: WebSocketServiceCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public getStatus(): WsStatus {
    return this.status;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  private setStatus(status: WsStatus) {
    this.status = status;
    this.callbacks.onStatusChange?.(status);
  }

  private nextSeqId(): number {
    this.seqId += 1;
    return this.seqId;
  }

  public async connectAndInitialize(
    liveId: string,
    mode: 'avatar' | 'editing' = 'avatar',
    clientSecret?: string
  ): Promise<void> {
    if (this.ws && (this.status === 'connecting' || this.status === 'initializing' || this.initialized)) {
      throw new Error('Duplicate WebSocket initialization prevented');
    }

    this.liveId = liveId;
    this.mode = mode;
    this.clientSecret = clientSecret;
    this.initialized = false;
    this.initInFlight = false;
    this.manualDisconnect = false;
    this.seqId = 0;
    this.setStatus('connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const secretParam = clientSecret ? `&client_secret=${encodeURIComponent(clientSecret)}` : '';
    const customKey = useAppStore.getState().customViduApiKey?.trim();
    const apiKeyParam = customKey ? `&api_key=${encodeURIComponent(customKey)}` : '';
    const wsUrl = `${protocol}//${window.location.host}/ws/vidu?live_id=${encodeURIComponent(liveId)}&mode=${mode}${secretParam}${apiKeyParam}`;

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let initAttempts = 0;

      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      const fail = (err: Error) => {
        if (this.retryTimer) {
          clearTimeout(this.retryTimer);
          this.retryTimer = null;
        }
        this.setStatus('error');
        this.callbacks.onError?.(err);
        if (!settled) {
          settled = true;
          reject(err);
        }
      };

      const sendConnInit = () => {
        if (ws.readyState !== WebSocket.OPEN || this.initInFlight || this.initialized) {
          return;
        }
        initAttempts += 1;
        this.initInFlight = true;
        this.setStatus('initializing');

        const msg: ViduWsMessage<ViduConnInitPayload> = {
          type: ViduWsMessageType.CONN_INIT,
          live_id: this.liveId,
          seq_id: this.nextSeqId(),
          payload: {
            conn_init: {
              version: 1,
            },
          },
        };
        ws.send(JSON.stringify(msg));
      };

      ws.onopen = () => {
        sendConnInit();
      };

      ws.onmessage = (event) => {
        let parsed: ViduWsMessage;
        try {
          parsed = JSON.parse(String(event.data)) as ViduWsMessage;
        } catch {
          return;
        }

        this.callbacks.onMessage?.(parsed);

        if (parsed.type === ViduWsMessageType.CONN_INIT_ACK) {
          this.initInFlight = false;
          const ackPayload = parsed.payload as unknown as ViduConnInitAckPayload;
          const ack = ackPayload?.conn_init_ack;

          if (ack?.success === true) {
            this.initialized = true;
            this.reconnectAttempts = 0;
            this.connId = ack.conn_id || parsed.conn_id;
            this.setStatus('connected');
            if (!settled) {
              settled = true;
              resolve();
            }
            return;
          }

          if (ack?.error_code === 'NOT_READY' && initAttempts < MAX_INIT_ATTEMPTS) {
            this.retryTimer = setTimeout(() => {
              sendConnInit();
            }, NOT_READY_RETRY_DELAY_MS);
            return;
          }

          fail(
            new Error(
              ack?.error_msg ||
                `Vidu conn_init failed (${ack?.error_code || 'UNKNOWN_ERROR'})`
            )
          );
        }
      };

      ws.onerror = () => {
        fail(new Error('WebSocket connection error'));
      };

      ws.onclose = (event) => {
        if (this.retryTimer) {
          clearTimeout(this.retryTimer);
          this.retryTimer = null;
        }
        this.callbacks.onClose?.(event.code, event.reason);
        if (!this.initialized && !settled) {
          fail(new Error(event.reason || `WebSocket closed before initialization (${event.code})`));
        } else if (!this.manualDisconnect && this.initialized && this.reconnectAttempts < 5) {
          this.ws = null;
          this.initialized = false;
          this.initInFlight = false;
          const delayMs = Math.min(1000 * 2 ** this.reconnectAttempts, 15000);
          this.reconnectAttempts += 1;
          this.setStatus('reconnecting');
          this.reconnectTimer = setTimeout(() => {
            void this.connectAndInitialize(this.liveId, this.mode, this.clientSecret).catch(
              (err) => this.callbacks.onError?.(err instanceof Error ? err : new Error(String(err)))
            );
          }, delayMs);
        } else if (this.status !== 'error') {
          this.setStatus('disconnected');
        }
      };
    });
  }

  public sendEditingUpdate(prompt: string, images: string[] = [], enhance = true): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const msg: ViduWsMessage = {
      type: ViduWsMessageType.EDITING_UPDATE,
      live_id: this.liveId,
      ...(this.connId ? { conn_id: this.connId } : {}),
      seq_id: this.nextSeqId(),
      payload: {
        editing: {
          prompt,
          images,
          enhance,
        },
      },
    };
    this.ws.send(JSON.stringify(msg));
  }

  public sendHangup(reason = 'user_hangup'): void {
    this.manualDisconnect = true;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const msg: ViduWsMessage<ViduHangupPayload> = {
      type: ViduWsMessageType.HANGUP,
      live_id: this.liveId,
      ...(this.connId ? { conn_id: this.connId } : {}),
      seq_id: this.nextSeqId(),
      payload: {
        hangup: {
          hangup_reason: reason,
        },
      },
    };
    this.ws.send(JSON.stringify(msg));
  }

  public disconnect(): void {
    this.manualDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close(1000, 'Session ended');
      }
      this.ws = null;
    }
    this.initialized = false;
    this.initInFlight = false;
    this.setStatus('disconnected');
  }
}
