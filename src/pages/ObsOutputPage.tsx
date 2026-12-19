import { useEffect, useRef, useState } from 'react';
import { Maximize2, Radio } from 'lucide-react';
import { ObsStreamReceiver } from '@/services/obs-relay';

export function ObsOutputPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const receiver = new ObsStreamReceiver(
      (stream) => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
        setConnected(true);
      },
      () => setConnected(false)
    );

    receiver.start();
    return () => receiver.stop();
  }, []);

  const enterFullscreen = () => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <div className="fixed inset-0 bg-black flex items-center justify-center overflow-hidden group">
      <video
        ref={videoRef}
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
          <p className="text-sm font-medium text-zinc-200">
            Waiting for live Vidu S3 output stream...
          </p>
          <p className="text-xs text-zinc-500 max-w-md">
            Keep your Character Replacement or Avatar Call tab open in the same browser and start
            the live stream. Capture this tab in OBS via Window Capture.
          </p>
        </div>
      )}

      {/* Hover-only fullscreen button */}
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
