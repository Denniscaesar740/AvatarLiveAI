import { useEffect, useRef, useState } from 'react';
import { Maximize2, Radio } from 'lucide-react';
import { OBS_SHARED_ROOM_ID, ObsStreamReceiver } from '@/services/obs-relay';

export function ObsOutputPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const receiverRef = useRef<ObsStreamReceiver | null>(null);
  const [connected, setConnected] = useState(false);
  const [playbackKey, setPlaybackKey] = useState(0);

  useEffect(() => {
    const receiver = new ObsStreamReceiver(
      OBS_SHARED_ROOM_ID,
      () => videoRef.current,
      () => setConnected(true),
      () => setConnected(false),
      () => setPlaybackKey((key) => key + 1)
    );
    receiverRef.current = receiver;
    receiver.start();
    return () => {
      receiver.stop();
      receiverRef.current = null;
    };
  }, []);

  useEffect(() => {
    receiverRef.current?.notifyVideoMounted();
  }, [playbackKey]);

  const enterFullscreen = () => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden group">
      <video
        key={playbackKey}
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className={`w-full h-full object-cover transition-opacity duration-300 ${
          connected ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {!connected && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center">
            <Radio className="w-6 h-6 text-violet-400 animate-pulse" />
          </div>
          <p className="text-sm font-medium text-zinc-200">Waiting for the live output...</p>
          <p className="text-xs text-zinc-500 max-w-md">
            Keep the Real-time Editing tab open and start the transform. Add
            /obs-output as an OBS Browser Source.
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={enterFullscreen}
        title="Enter Browser Fullscreen"
        className="opacity-0 group-hover:opacity-100 transition-opacity fixed bottom-4 right-4 z-20 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/75 border border-white/15 text-xs text-zinc-200 hover:bg-black cursor-pointer"
      >
        <Maximize2 className="w-3.5 h-3.5" />
        Fullscreen
      </button>
    </div>
  );
}
