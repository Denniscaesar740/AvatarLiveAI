import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { env, isViduConfigured, logger } from '../config/env.ts';
import { viduAuthorizationValue } from '../services/vidu.service.ts';
import { ViduWsMessageType, type ViduWsMessage } from '../../src/types/vidu.ts';

/** Codes the WebSocket protocol forbids in a close frame (ws throws if they are sent). */
const RESERVED_CLOSE_CODES = new Set([1004, 1005, 1006, 1015]);

function normalizeCloseCode(code: number | undefined, fallback: number): number {
  if (typeof code !== 'number' || !Number.isInteger(code)) return fallback;
  if (code < 1000 || code > 4999 || RESERVED_CLOSE_CODES.has(code)) return fallback;
  return code;
}

function normalizeCloseReason(reason: unknown): string {
  const text =
    typeof reason === 'string'
      ? reason
      : Buffer.isBuffer(reason) || reason instanceof Uint8Array
        ? Buffer.from(reason).toString('utf8')
        : '';
  const buf = Buffer.from(text);
  if (buf.length <= 123) return text;
  return buf.subarray(0, 123).toString('utf8').replace(/\uFFFD$/, '');
}

function safeClose(socket: WebSocket, code: number | undefined, reason: unknown, fallbackCode: number): void {
  if (socket.readyState !== WebSocket.OPEN && socket.readyState !== WebSocket.CONNECTING) {
    return;
  }
  try {
    socket.close(normalizeCloseCode(code, fallbackCode), normalizeCloseReason(reason));
  } catch (err) {
    logger.error('ws.proxy', 'Failed to close WebSocket cleanly', {
      error: err instanceof Error ? err.message : String(err),
    });
    socket.terminate();
  }
}

export function attachViduWebSocketProxy(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws/vidu' });

  wss.on('connection', (clientWs, req) => {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    const liveId = reqUrl.searchParams.get('live_id')?.trim();
    const mode = reqUrl.searchParams.get('mode')?.trim() || 'avatar';
    const clientSecret = reqUrl.searchParams.get('client_secret')?.trim();
    const apiKeyOverride = reqUrl.searchParams.get('api_key')?.trim();

    if (!liveId) {
      safeClose(clientWs, 1008, 'Missing live_id query parameter', 1008);
      return;
    }

    if (env.VIDU_MOCK_MODE) {
      logger.warn('ws.proxy', 'Mock WebSocket session connected', { liveId });
      clientWs.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as ViduWsMessage;
          if (msg.type === ViduWsMessageType.CONN_INIT) {
            clientWs.send(
              JSON.stringify({
                type: ViduWsMessageType.CONN_INIT_ACK,
                live_id: liveId,
                seq_id: msg.seq_id,
                payload: {
                  conn_init_ack: {
                    success: true,
                    conn_id: `mock_conn_${Date.now()}`,
                  },
                },
              })
            );
          } else if (msg.type === ViduWsMessageType.HANGUP) {
            safeClose(clientWs, 1000, 'Mock hangup complete', 1000);
          }
        } catch {
          // Ignore malformed frames in mock mode
        }
      });
      return;
    }

    const effectiveApiKey = apiKeyOverride || (isViduConfigured() ? env.VIDU_API_KEY.trim() : '');
    if (!effectiveApiKey) {
      safeClose(clientWs, 1011, 'VIDU_API_KEY is not configured on the server', 1011);
      return;
    }

    const baseWsOrigin = new URL(env.VIDU_WS_URL).origin;
    const secretQuery = clientSecret ? `client_secret=${encodeURIComponent(clientSecret)}` : '';
    const upstreamUrl =
      mode === 'editing'
        ? `${baseWsOrigin}/live/s_editing/realtime/${encodeURIComponent(liveId)}/stream${secretQuery ? `?${secretQuery}` : ''}`
        : `${env.VIDU_WS_URL}?live_id=${encodeURIComponent(liveId)}${secretQuery ? `&${secretQuery}` : ''}`;
    logger.info('ws.proxy', 'Opening upstream Vidu WebSocket', { liveId, mode, upstreamUrl });

    const upstreamWs = new WebSocket(upstreamUrl, {
      headers: {
        Authorization: viduAuthorizationValue(effectiveApiKey, mode === 'editing' ? 'editing' : 'avatar'),
      },
    });

    const pendingMessages: string[] = [];

    upstreamWs.on('open', () => {
      logger.info('ws.proxy', 'Upstream Vidu WebSocket connected', { liveId });
      while (pendingMessages.length > 0 && upstreamWs.readyState === WebSocket.OPEN) {
        const next = pendingMessages.shift();
        if (next) upstreamWs.send(next);
      }
    });

    upstreamWs.on('message', (data, isBinary) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(data, { binary: isBinary });
      }
    });

    upstreamWs.on('close', (code, reason) => {
      logger.info('ws.proxy', 'Upstream Vidu WebSocket closed', {
        liveId,
        code,
        reason: reason.toString(),
      });
      const upstreamReason = reason.toString();
      const forwardedReason =
        upstreamReason ||
        (code === 1006 ? 'Upstream connection closed abnormally' : '');
      const fallback = code === 1000 || code === 1005 ? 1000 : 1011;
      safeClose(clientWs, code, forwardedReason, fallback);
    });

    upstreamWs.on('unexpected-response', (_req, res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk.toString();
      });
      res.on('end', () => {
        logger.error('ws.proxy', 'Upstream Vidu WebSocket unexpected HTTP response', {
          liveId,
          mode,
          statusCode: res.statusCode,
          body: body.slice(0, 500),
        });
        const reason = `Vidu WS ${res.statusCode}: ${body.slice(0, 80)}`.slice(0, 120);
        safeClose(clientWs, 1011, reason, 1011);
      });
    });

    upstreamWs.on('error', (err) => {
      logger.error('ws.proxy', 'Upstream Vidu WebSocket error', {
        liveId,
        error: err.message,
      });
      safeClose(clientWs, 1011, err.message.slice(0, 120) || 'Upstream Vidu WebSocket error', 1011);
    });

    clientWs.on('message', (data) => {
      const text = data.toString();
      if (upstreamWs.readyState === WebSocket.OPEN) {
        upstreamWs.send(text);
      } else if (upstreamWs.readyState === WebSocket.CONNECTING) {
        pendingMessages.push(text);
      }
    });

    clientWs.on('close', () => {
      if (
        upstreamWs.readyState === WebSocket.OPEN ||
        upstreamWs.readyState === WebSocket.CONNECTING
      ) {
        safeClose(upstreamWs, 1000, 'Client disconnected', 1000);
      }
    });
  });

  return wss;
}
