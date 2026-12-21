const ROOM_KEY = 'vidu-obs-room-id';
const ROOM_RE = /^[a-f0-9]{32}$/;

type ControlMessage =
  | { type: 'viewer-joined'; viewerId: string }
  | { type: 'viewer-left'; viewerId: string }
  | { type: 'viewer-resync'; viewerId: string }
  | { type: 'publisher-left' }
  | { type: 'reset'; mime: string }
  | { type: 'idle' }
  | { type: 'resync' };

export interface ObsStreamOffer {
  stream: MediaStream | null;
  hint?: string;
}

export function isObsRoomId(value: string | null | undefined): value is string {
  return typeof value === 'string' && ROOM_RE.test(value);
}

export function getOrCreateObsRoomId(): string {
  try {
    const existing = localStorage.getItem(ROOM_KEY);
    if (isObsRoomId(existing)) return existing;
    const created = crypto.randomUUID().replace(/-/g, '');
    localStorage.setItem(ROOM_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID().replace(/-/g, '');
  }
}

export function obsOutputUrl(roomId: string): string {
  return `${window.location.origin}/obs-output?room=${roomId}`;
}

let recordingSource: MediaStream | null = null;
let recordingClone: MediaStream | null = null;

function streamForRecording(stream: MediaStream): MediaStream {
  const sourceLive = stream.getVideoTracks().some((track) => track.readyState === 'live');
  if (!sourceLive) return stream;
  const cloneLive = recordingClone?.getVideoTracks().some((track) => track.readyState === 'live');
  if (recordingSource === stream && recordingClone && cloneLive) return recordingClone;

  if (recordingClone) {
    for (const track of recordingClone.getTracks()) track.stop();
  }
  const clone = new MediaStream();
  for (const track of stream.getTracks()) {
    if (track.readyState !== 'live') continue;
    try {
      clone.addTrack(track.clone());
    } catch {
      clone.addTrack(track);
    }
  }
  if (!clone.getVideoTracks().some((track) => track.readyState === 'live')) return stream;
  recordingSource = stream;
  recordingClone = clone;
  return clone;
}

export function extractStreamFromVideo(video: HTMLVideoElement | null): MediaStream | null {
  if (!video || !(video.srcObject instanceof MediaStream)) return null;
  const liveVideo = video.srcObject.getVideoTracks().some((track) => track.readyState === 'live');
  if (!liveVideo) return null;
  return streamForRecording(video.srcObject);
}

function streamSignature(stream: MediaStream | null): string | null {
  if (!stream) return null;
  const tracks = stream.getTracks().filter((track) => track.readyState === 'live');
  if (!tracks.some((track) => track.kind === 'video')) return null;
  return `${stream.id}:${tracks.map((track) => track.id).sort().join(',')}`;
}

function pickMime(stream: MediaStream): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const hasAudio = stream.getAudioTracks().some((track) => track.readyState === 'live');
  const options = hasAudio
    ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm']
    : ['video/webm;codecs=vp8', 'video/webm'];
  return options.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? null;
}

function relayUrl(roomId: string, role: 'publisher' | 'viewer', clientId?: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const client = clientId ? `&client=${encodeURIComponent(clientId)}` : '';
  return `${protocol}//${window.location.host}/ws/obs?room=${encodeURIComponent(roomId)}&role=${role}${client}`;
}

function parseControl(data: unknown): ControlMessage | null {
  if (!data || typeof data !== 'object') return null;
  const msg = data as Partial<ControlMessage>;
  if (msg.type === 'reset' && typeof msg.mime === 'string') return { type: 'reset', mime: msg.mime };
  if (msg.type === 'idle') return { type: 'idle' };
  if (msg.type === 'publisher-left') return { type: 'publisher-left' };
  if (msg.type === 'viewer-joined' && typeof msg.viewerId === 'string') {
    return { type: 'viewer-joined', viewerId: msg.viewerId };
  }
  if (msg.type === 'viewer-left' && typeof msg.viewerId === 'string') {
    return { type: 'viewer-left', viewerId: msg.viewerId };
  }
  if (msg.type === 'viewer-resync' && typeof msg.viewerId === 'string') {
    return { type: 'viewer-resync', viewerId: msg.viewerId };
  }
  return null;
}

function safeJson(data: unknown): unknown {
  if (typeof data !== 'string') return null;
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return null;
  }
}

function viewerClientId(roomId: string): string {
  const key = `vidu-obs-viewer:${roomId}`;
  try {
    const existing = sessionStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9-]{8,80}$/.test(existing)) return existing;
    const created = crypto.randomUUID();
    sessionStorage.setItem(key, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

function closeSocket(socket: WebSocket | null): void {
  if (!socket || socket.readyState === WebSocket.CLOSING || socket.readyState === WebSocket.CLOSED) {
    return;
  }
  socket.onopen = null;
  socket.onmessage = null;
  socket.onerror = null;
  socket.onclose = null;
  if (socket.readyState === WebSocket.CONNECTING) {
    socket.addEventListener('open', () => socket.close(1000, 'stop'), { once: true });
    return;
  }
  socket.close(1000, 'stop');
}

export class ObsStreamBroadcaster {
  private readonly roomId: string;
  private readonly getStream: () => ObsStreamOffer | MediaStream | null;
  private ws: WebSocket | null = null;
  private recorder: MediaRecorder | null = null;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private kickTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 1000;
  private generation = 0;
  private activeSignature: string | null = null;
  private readonly viewerIds = new Set<string>();

  constructor(roomId: string, getStream: () => ObsStreamOffer | MediaStream | null) {
    this.roomId = roomId;
    this.getStream = getStream;
  }

  public start(): void {
    if (this.ws || this.stopped || this.connectTimer) return;
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null;
      if (this.stopped) return;
      this.connect();
      this.pollTimer = setInterval(() => this.sync(), 500);
    }, 0);
  }

  public notifyStreamUpdated(): void {
    this.sync();
  }

  public stop(): void {
    this.stopped = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.kickTimer) clearTimeout(this.kickTimer);
    this.pollTimer = null;
    this.retryTimer = null;
    this.kickTimer = null;
    this.stopRecorder(false);
    this.viewerIds.clear();
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
    const socket = this.ws;
    this.ws = null;
    closeSocket(socket);
  }

  private connect(): void {
    if (this.stopped) return;
    const socket = new WebSocket(relayUrl(this.roomId, 'publisher'));
    this.ws = socket;

    socket.onopen = () => {
      this.retryDelay = 1000;
    };

    socket.onmessage = (event) => {
      const msg = parseControl(safeJson(event.data));
      if (!msg) return;
      if (msg.type === 'viewer-joined' || msg.type === 'viewer-resync') {
        if (msg.type === 'viewer-joined') this.viewerIds.add(msg.viewerId);
        this.kick();
        return;
      }
      if (msg.type === 'viewer-left') {
        this.viewerIds.delete(msg.viewerId);
        if (this.viewerIds.size === 0) this.stopRecorder(true);
      }
    };

    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.stopRecorder(false);
      this.viewerIds.clear();
      this.activeSignature = null;
      if (this.stopped || event.code === 4000) return;
      this.retryTimer = setTimeout(() => this.connect(), this.retryDelay);
      this.retryDelay = Math.min(this.retryDelay * 2, 5000);
    };
  }

  private kick(): void {
    if (this.kickTimer) clearTimeout(this.kickTimer);
    this.kickTimer = setTimeout(() => {
      this.kickTimer = null;
      this.activeSignature = null;
      this.sync();
    }, 200);
  }

  private readOffer(): { stream: MediaStream | null; hint: string } {
    const source = this.getStream();
    if (source instanceof MediaStream || source == null) {
      return { stream: source, hint: '' };
    }
    return { stream: source.stream, hint: source.hint ?? '' };
  }

  private sync(): void {
    if (this.viewerIds.size === 0 || this.ws?.readyState !== WebSocket.OPEN) return;
    const { stream, hint } = this.readOffer();
    const signature = streamSignature(stream);
    if (!stream || !signature) {
      if (this.recorder) this.stopRecorder(true);
      return;
    }
    // The transformed frame is not paintable yet. Keep the previous picture
    // until the video element actually has a size, then start a fresh recording.
    if (hint === '0x0') return;
    if (signature === this.activeSignature && this.recorder?.state === 'recording') return;
    this.startRecorder(stream, signature);
  }

  private startRecorder(stream: MediaStream, signature: string): void {
    const mime = pickMime(stream);
    if (!mime) return;
    this.stopRecorder(false);
    const generation = ++this.generation;
    this.activeSignature = signature;
    this.send({ type: 'reset', mime });

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 1_200_000,
        audioBitsPerSecond: 64_000,
      });
    } catch {
      this.activeSignature = null;
      return;
    }

    recorder.ondataavailable = (event) => {
      if (event.data.size === 0 || this.generation !== generation) return;
      void event.data.arrayBuffer().then((buffer) => {
        if (this.generation !== generation || this.ws?.readyState !== WebSocket.OPEN) return;
        this.ws.send(buffer);
      });
    };
    recorder.onerror = () => {
      if (this.generation !== generation) return;
      this.activeSignature = null;
    };
    recorder.start(100);
    this.recorder = recorder;
  }

  private stopRecorder(tellViewers: boolean): void {
    this.generation += 1;
    this.activeSignature = null;
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder && recorder.state !== 'inactive') {
      recorder.ondataavailable = null;
      try {
        recorder.stop();
      } catch {
        /* already stopped */
      }
    }
    if (tellViewers) this.send({ type: 'idle' });
  }

  private send(message: ControlMessage): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(message));
  }
}

function isWebmHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const bytes = new Uint8Array(buffer, 0, 4);
  return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
}

export class ObsStreamReceiver {
  private readonly roomId: string;
  private readonly clientId: string;
  private readonly getVideo: () => HTMLVideoElement | null;
  private readonly onLive: () => void;
  private readonly onOffline?: () => void;
  private readonly onReplaceVideo?: () => void;
  private ws: WebSocket | null = null;
  private mediaSource: MediaSource | null = null;
  private sourceBuffer: SourceBuffer | null = null;
  private objectUrl: string | null = null;
  private queue: ArrayBuffer[] = [];
  private headerChunk: ArrayBuffer | null = null;
  private pendingMime: string | null = null;
  private generation = 0;
  private mountedGeneration = -1;
  private mountedVideo: HTMLVideoElement | null = null;
  private sawHeader = false;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private mountTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 1000;
  private lastResync = 0;
  private resyncCount = 0;

  constructor(
    roomId: string,
    getVideo: () => HTMLVideoElement | null,
    onLive: () => void,
    onOffline?: () => void,
    onReplaceVideo?: () => void
  ) {
    this.roomId = roomId;
    this.clientId = viewerClientId(roomId);
    this.getVideo = getVideo;
    this.onLive = onLive;
    this.onOffline = onOffline;
    this.onReplaceVideo = onReplaceVideo;
  }

  public start(): void {
    if (this.ws || this.stopped || this.connectTimer) return;
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null;
      if (this.stopped) return;
      this.connect();
    }, 0);
  }

  public stop(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.mountTimer) clearTimeout(this.mountTimer);
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.retryTimer = null;
    this.mountTimer = null;
    this.connectTimer = null;
    this.teardownMedia();
    const socket = this.ws;
    this.ws = null;
    closeSocket(socket);
  }

  public notifyVideoMounted(): void {
    this.mountVideo(this.generation);
  }

  private connect(): void {
    if (this.stopped) return;
    const socket = new WebSocket(relayUrl(this.roomId, 'viewer', this.clientId));
    socket.binaryType = 'arraybuffer';
    this.ws = socket;

    socket.onopen = () => {
      this.retryDelay = 1000;
    };

    socket.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        this.enqueue(event.data);
        return;
      }
      const msg = parseControl(safeJson(event.data));
      if (!msg) return;
      if (msg.type === 'reset') {
        this.openSource(msg.mime);
        return;
      }
      if (msg.type === 'idle' || msg.type === 'publisher-left') {
        this.teardownMedia();
        this.onOffline?.();
      }
    };

    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.teardownMedia();
      this.onOffline?.();
      if (this.stopped || event.code === 4000) return;
      this.retryTimer = setTimeout(() => this.connect(), this.retryDelay);
      this.retryDelay = Math.min(this.retryDelay * 2, 5000);
    };
  }

  private openSource(mime: string): void {
    this.pendingMime = mime;
    this.generation += 1;
    this.mountedGeneration = -1;
    this.mountedVideo = null;
    this.headerChunk = null;
    this.sawHeader = false;
    this.queue = [];
    this.releaseSource();
    const generation = this.generation;
    if (this.onReplaceVideo) {
      this.onReplaceVideo();
      if (this.mountTimer) clearTimeout(this.mountTimer);
      this.mountTimer = setTimeout(() => this.mountVideo(generation), 40);
      return;
    }
    this.mountVideo(generation);
  }

  private mountVideo(generation: number): void {
    if (this.stopped || generation !== this.generation) return;
    const mime = this.pendingMime;
    const video = this.getVideo();
    if (!mime || !video || typeof MediaSource === 'undefined') return;
    if (this.mountedGeneration === generation && this.mountedVideo === video) return;

    this.mountedGeneration = generation;
    this.mountedVideo = video;
    if (this.mountTimer) {
      clearTimeout(this.mountTimer);
      this.mountTimer = null;
    }
    this.releaseSource();
    if (this.headerChunk && this.queue[0] !== this.headerChunk) {
      this.queue.unshift(this.headerChunk);
    }

    const mediaSource = new MediaSource();
    this.mediaSource = mediaSource;
    const url = URL.createObjectURL(mediaSource);
    this.objectUrl = url;
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.src = url;

    const fail = () => {
      if (this.generation === generation) this.requestResync();
    };
    video.addEventListener('error', fail, { once: true });

    mediaSource.addEventListener(
      'sourceopen',
      () => {
        if (this.generation !== generation || this.mediaSource !== mediaSource) return;
        let sourceBuffer: SourceBuffer;
        try {
          sourceBuffer = mediaSource.addSourceBuffer(mime);
        } catch {
          try {
            sourceBuffer = mediaSource.addSourceBuffer('video/webm');
          } catch {
            fail();
            return;
          }
        }
        try {
          sourceBuffer.mode = 'sequence';
        } catch {
          /* default segments mode still plays a fresh recorder */
        }
        sourceBuffer.addEventListener('updateend', () => {
          this.catchUp();
          this.flush(generation);
          const current = this.getVideo();
          if (current?.paused) {
            void current.play().catch(() => undefined);
          }
        });
        sourceBuffer.addEventListener('error', fail);
        this.sourceBuffer = sourceBuffer;
        this.flush(generation);
        void video.play().catch(() => undefined);
      },
      { once: true }
    );
  }

  private enqueue(buffer: ArrayBuffer): void {
    const generation = this.generation;
    if (!this.pendingMime && !this.mediaSource) return;
    const header = isWebmHeader(buffer);
    if (!this.sawHeader && !header) return;
    if (header) {
      this.sawHeader = true;
      this.headerChunk = buffer;
      this.queue = [];
    }
    this.queue.push(buffer);
    if (this.queue.length > 5) this.queue.splice(0, this.queue.length - 5);
    this.flush(generation);
  }

  private catchUp(): void {
    const video = this.getVideo();
    const sourceBuffer = this.sourceBuffer;
    if (!video || !sourceBuffer || sourceBuffer.updating || video.buffered.length === 0) return;
    const start = video.buffered.start(0);
    const end = video.buffered.end(video.buffered.length - 1);
    const lag = end - video.currentTime;
    if (lag > 0.3) {
      try {
        video.currentTime = Math.max(0, end - 0.08);
      } catch {
        // Seek can fail while the element is still opening.
      }
    }
    if (end - start > 1.5) {
      try {
        sourceBuffer.remove(start, Math.max(start, end - 0.8));
      } catch {
        // The buffer is already being updated.
      }
    }
  }

  private flush(generation: number): void {
    if (this.generation !== generation) return;
    const sourceBuffer = this.sourceBuffer;
    if (!sourceBuffer || sourceBuffer.updating || this.queue.length === 0) return;
    const next = this.queue.shift();
    if (!next) return;
    try {
      sourceBuffer.appendBuffer(next);
      this.resyncCount = 0;
      this.onLive();
    } catch {
      this.queue = [];
      this.requestResync();
    }
  }

  private requestResync(): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (now - this.lastResync < 2000 || this.resyncCount >= 6) return;
    this.lastResync = now;
    this.resyncCount += 1;
    this.ws.send(JSON.stringify({ type: 'resync' }));
  }

  private releaseSource(): void {
    this.sourceBuffer = null;
    const previous = this.mediaSource;
    this.mediaSource = null;
    if (previous && previous.readyState === 'open') {
      try {
        previous.endOfStream();
      } catch {
        /* source already closing */
      }
    }
    const previousUrl = this.objectUrl;
    this.objectUrl = null;
    if (previousUrl) {
      setTimeout(() => URL.revokeObjectURL(previousUrl), 1500);
    }
  }

  private teardownMedia(): void {
    this.generation += 1;
    this.mountedGeneration = -1;
    this.mountedVideo = null;
    this.pendingMime = null;
    this.headerChunk = null;
    this.sawHeader = false;
    this.queue = [];
    if (this.mountTimer) clearTimeout(this.mountTimer);
    this.mountTimer = null;
    this.releaseSource();
    const video = this.getVideo();
    if (video) {
      video.removeAttribute('src');
      video.load();
    }
  }
}
