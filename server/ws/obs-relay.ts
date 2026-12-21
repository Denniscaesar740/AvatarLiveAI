import { WebSocket, WebSocketServer, type RawData } from 'ws';
import { logger } from '../config/env.ts';

const ROOM_RE = /^[a-f0-9]{32}$/;
const CLIENT_RE = /^[a-zA-Z0-9-]{8,80}$/;
const MAX_TEXT_BYTES = 8_000;
const MAX_BINARY_BYTES = 2_000_000;
const MAX_BUFFERED_BYTES = 6_000_000;
const MAX_VIEWERS = 4;

type Role = 'publisher' | 'viewer';

interface Peer {
  ws: WebSocket;
  roomId: string;
  role: Role;
  clientId: string;
}

interface Room {
  publisher?: Peer;
  viewers: Map<string, Peer>;
}

const rooms = new Map<string, Room>();

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function roomOf(roomId: string): Room {
  let room = rooms.get(roomId);
  if (!room) {
    room = { viewers: new Map() };
    rooms.set(roomId, room);
  }
  return room;
}

function dropRoomIfEmpty(roomId: string): void {
  const room = rooms.get(roomId);
  if (!room) return;
  if (!room.publisher && room.viewers.size === 0) rooms.delete(roomId);
}

function asText(data: RawData): string {
  if (typeof data === 'string') return data;
  return Buffer.from(data as Buffer).toString('utf8');
}

function parseMessage(data: RawData): Record<string, unknown> | null {
  const text = asText(data);
  if (text.length > MAX_TEXT_BYTES) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function asBuffer(data: RawData): Buffer | null {
  if (typeof data === 'string') return Buffer.from(data);
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (Array.isArray(data)) return Buffer.concat(data);
  return null;
}

function forwardBinary(room: Room, payload: Buffer): void {
  for (const viewer of room.viewers.values()) {
    const socket = viewer.ws;
    if (socket.readyState !== WebSocket.OPEN) continue;
    if (socket.bufferedAmount > MAX_BUFFERED_BYTES) continue;
    socket.send(payload);
  }
}

function forwardText(room: Room, payload: string): void {
  for (const viewer of room.viewers.values()) {
    if (viewer.ws.readyState === WebSocket.OPEN) viewer.ws.send(payload);
  }
}

export function attachObsRelay(): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.ping();
    }
  }, 20_000);
  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const roomId = url.searchParams.get('room')?.trim() || '';
    const role = url.searchParams.get('role')?.trim();
    const clientId = url.searchParams.get('client')?.trim() || '';

    if (!ROOM_RE.test(roomId) || (role !== 'publisher' && role !== 'viewer')) {
      ws.close(1008, 'invalid room or role');
      return;
    }
    if (role === 'viewer' && !CLIENT_RE.test(clientId)) {
      ws.close(1008, 'invalid viewer');
      return;
    }

    const room = roomOf(roomId);
    const peer: Peer = {
      ws,
      roomId,
      role,
      clientId: role === 'publisher' ? 'publisher' : clientId,
    };

    if (role === 'publisher') {
      const previous = room.publisher;
      room.publisher = peer;
      if (previous && previous.ws !== ws) previous.ws.close(4000, 'replaced');
      for (const viewer of room.viewers.values()) {
        send(ws, { type: 'viewer-joined', viewerId: viewer.clientId });
      }
      logger.info('obs.relay', 'Publisher joined', { roomId, viewers: room.viewers.size });
    } else {
      if (room.viewers.size >= MAX_VIEWERS && !room.viewers.has(clientId)) {
        ws.close(1013, 'room full');
        return;
      }
      const previous = room.viewers.get(clientId);
      room.viewers.set(clientId, peer);
      if (previous && previous.ws !== ws) previous.ws.close(4000, 'replaced');
      if (room.publisher) send(room.publisher.ws, { type: 'viewer-joined', viewerId: clientId });
      logger.info('obs.relay', 'Viewer joined', { roomId, clientId });
    }

    ws.on('message', (data, isBinary) => {
      const current = rooms.get(roomId);
      if (!current) return;

      if (role === 'viewer') {
        if (isBinary) return;
        const msg = parseMessage(data);
        if (msg?.type === 'resync' && current.publisher) {
          send(current.publisher.ws, { type: 'viewer-resync', viewerId: clientId });
        }
        return;
      }

      if (role !== 'publisher') return;

      if (isBinary) {
        const payload = asBuffer(data);
        if (!payload || payload.length > MAX_BINARY_BYTES) return;
        forwardBinary(current, payload);
        return;
      }

      const msg = parseMessage(data);
      if (!msg) return;
      if (msg.type === 'reset' && typeof msg.mime === 'string') {
        forwardText(current, JSON.stringify({ type: 'reset', mime: msg.mime.slice(0, 120) }));
      } else if (msg.type === 'idle') {
        forwardText(current, JSON.stringify({ type: 'idle' }));
      }
    });

    ws.on('close', () => {
      const current = rooms.get(roomId);
      if (!current) return;

      if (role === 'publisher' && current.publisher?.ws === ws) {
        current.publisher = undefined;
        for (const viewer of current.viewers.values()) {
          send(viewer.ws, { type: 'publisher-left' });
        }
      }

      if (role === 'viewer' && current.viewers.get(clientId)?.ws === ws) {
        current.viewers.delete(clientId);
        if (current.publisher) {
          send(current.publisher.ws, { type: 'viewer-left', viewerId: clientId });
        }
      }

      dropRoomIfEmpty(roomId);
    });
  });

  return wss;
}
