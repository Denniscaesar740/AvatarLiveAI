import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ViduWebSocketService } from '@/services/vidu/websocket.service';
import { ViduWsMessageType } from '@/types/vidu';

class MockWebSocket {
  public static OPEN = 1;
  public static CONNECTING = 0;
  public static instances: MockWebSocket[] = [];

  public readyState = MockWebSocket.CONNECTING;
  public sent: string[] = [];
  public url: string;
  public onopen: (() => void) | null = null;
  public onmessage: ((ev: { data: string }) => void) | null = null;
  public onerror: (() => void) | null = null;
  public onclose: ((ev: { code: number; reason: string }) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close(code = 1000, reason = '') {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  triggerOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  triggerMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

describe('ViduWebSocketService', () => {
  const OriginalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;
  });

  afterEach(() => {
    globalThis.WebSocket = OriginalWebSocket;
  });

  it('sends conn_init and resolves on conn_init_ack success', async () => {
    const wsService = new ViduWebSocketService();
    const promise = wsService.connectAndInitialize('live_999');

    const socket = MockWebSocket.instances[0];
    expect(socket.url).toContain('live_id=live_999');
    socket.triggerOpen();

    expect(socket.sent).toHaveLength(1);
    const sentInit = JSON.parse(socket.sent[0]);
    expect(sentInit.type).toBe(ViduWsMessageType.CONN_INIT);
    expect(sentInit.live_id).toBe('live_999');
    expect(sentInit.payload.conn_init.version).toBe(1);

    socket.triggerMessage({
      type: ViduWsMessageType.CONN_INIT_ACK,
      live_id: 'live_999',
      seq_id: 1,
      payload: {
        conn_init_ack: {
          success: true,
          conn_id: 'conn_1',
        },
      },
    });

    await expect(promise).resolves.toBeUndefined();
    expect(wsService.isInitialized()).toBe(true);
    expect(wsService.getStatus()).toBe('connected');

    wsService.sendHangup('user_hangup');
    const sentHangup = JSON.parse(socket.sent[1]);
    expect(sentHangup.type).toBe(ViduWsMessageType.HANGUP);
    expect(sentHangup.payload.hangup.hangup_reason).toBe('user_hangup');
  });

  it('prevents duplicate initialization while connected', async () => {
    const wsService = new ViduWebSocketService();
    const promise = wsService.connectAndInitialize('live_dup');
    const socket = MockWebSocket.instances[0];
    socket.triggerOpen();
    socket.triggerMessage({
      type: ViduWsMessageType.CONN_INIT_ACK,
      live_id: 'live_dup',
      seq_id: 1,
      payload: { conn_init_ack: { success: true } },
    });
    await promise;

    await expect(wsService.connectAndInitialize('live_dup')).rejects.toThrow(
      'Duplicate WebSocket initialization prevented'
    );
  });

  it('sends type 19 editing updates with prompt enhancement nested under payload.editing', async () => {
    const wsService = new ViduWebSocketService();
    const promise = wsService.connectAndInitialize('live_edit');
    const socket = MockWebSocket.instances[0];
    socket.triggerOpen();
    socket.triggerMessage({
      type: ViduWsMessageType.CONN_INIT_ACK,
      live_id: 'live_edit',
      seq_id: 1,
      payload: { conn_init_ack: { success: true, conn_id: 'conn_1' } },
    });
    await promise;

    wsService.sendEditingUpdate('Add neon light', ['https://example.com/a.png'], true);
    const sent = JSON.parse(socket.sent[1]);
    expect(sent.type).toBe(ViduWsMessageType.EDITING_UPDATE);
    expect(sent.conn_id).toBe('conn_1');
    expect(sent.payload.editing).toEqual({
      prompt: 'Add neon light',
      images: ['https://example.com/a.png'],
      enhance: true,
    });
  });
});
