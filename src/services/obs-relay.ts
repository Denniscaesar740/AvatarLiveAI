const CHANNEL_NAME = 'vidu-obs-stream-relay';

type RelaySignal =
  | { type: 'obs-ready' }
  | { type: 'obs-bye' }
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'ice-to-viewer'; candidate: RTCIceCandidateInit }
  | { type: 'ice-to-sender'; candidate: RTCIceCandidateInit };

export function extractStreamFromVideo(video: HTMLVideoElement | null): MediaStream | null {
  if (!video) return null;
  if (video.srcObject instanceof MediaStream) {
    return video.srcObject;
  }
  const withCapture = video as HTMLVideoElement & {
    captureStream?: () => MediaStream;
    mozCaptureStream?: () => MediaStream;
  };
  if (typeof withCapture.captureStream === 'function') {
    return withCapture.captureStream();
  }
  if (typeof withCapture.mozCaptureStream === 'function') {
    return withCapture.mozCaptureStream();
  }
  return null;
}

export class ObsStreamBroadcaster {
  private channel: BroadcastChannel | null = null;
  private pc: RTCPeerConnection | null = null;
  private getStream: () => MediaStream | null;

  constructor(getStream: () => MediaStream | null) {
    this.getStream = getStream;
  }

  public start(): void {
    if (typeof BroadcastChannel === 'undefined' || this.channel) return;

    const channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel = channel;

    channel.onmessage = async (ev: MessageEvent<RelaySignal>) => {
      const msg = ev.data;
      if (!msg) return;

      if (msg.type === 'obs-ready') {
        await this.createOffer();
      } else if (msg.type === 'answer' && this.pc) {
        await this.pc.setRemoteDescription(msg.sdp).catch(() => undefined);
      } else if (msg.type === 'ice-to-sender' && this.pc) {
        await this.pc.addIceCandidate(msg.candidate).catch(() => undefined);
      } else if (msg.type === 'obs-bye') {
        this.closePeer();
      }
    };
  }

  public async notifyStreamUpdated(): Promise<void> {
    if (!this.pc) return;
    await this.createOffer();
  }

  private async createOffer(): Promise<void> {
    const stream = this.getStream();
    if (!stream || !this.channel) return;

    this.closePeer();
    const pc = new RTCPeerConnection();
    this.pc = pc;

    for (const track of stream.getTracks()) {
      pc.addTrack(track, stream);
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.channel?.postMessage({
          type: 'ice-to-viewer',
          candidate: e.candidate.toJSON(),
        } satisfies RelaySignal);
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.channel.postMessage({ type: 'offer', sdp: offer } satisfies RelaySignal);
  }

  private closePeer(): void {
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
  }

  public stop(): void {
    this.closePeer();
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }
}

export class ObsStreamReceiver {
  private channel: BroadcastChannel | null = null;
  private pc: RTCPeerConnection | null = null;
  private onStream: (stream: MediaStream) => void;
  private onDisconnected?: () => void;

  constructor(onStream: (stream: MediaStream) => void, onDisconnected?: () => void) {
    this.onStream = onStream;
    this.onDisconnected = onDisconnected;
  }

  public start(): void {
    if (typeof BroadcastChannel === 'undefined' || this.channel) return;

    const channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel = channel;

    channel.onmessage = async (ev: MessageEvent<RelaySignal>) => {
      const msg = ev.data;
      if (!msg) return;

      if (msg.type === 'offer') {
        this.closePeer();
        const pc = new RTCPeerConnection();
        this.pc = pc;

        pc.ontrack = (e) => {
          const stream = e.streams[0] || new MediaStream([e.track]);
          this.onStream(stream);
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
            this.onDisconnected?.();
          }
        };

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            channel.postMessage({
              type: 'ice-to-sender',
              candidate: e.candidate.toJSON(),
            } satisfies RelaySignal);
          }
        };

        await pc.setRemoteDescription(msg.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        channel.postMessage({ type: 'answer', sdp: answer } satisfies RelaySignal);
      } else if (msg.type === 'ice-to-viewer' && this.pc) {
        await this.pc.addIceCandidate(msg.candidate).catch(() => undefined);
      }
    };

    channel.postMessage({ type: 'obs-ready' } satisfies RelaySignal);
  }

  private closePeer(): void {
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
  }

  public stop(): void {
    this.channel?.postMessage({ type: 'obs-bye' } satisfies RelaySignal);
    this.closePeer();
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }
}
