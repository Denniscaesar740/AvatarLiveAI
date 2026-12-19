import { useCallback, useEffect, useState } from 'react';

export interface MediaInputDevice {
  deviceId: string;
  label: string;
}

export type AudioInputDevice = MediaInputDevice;

export function useMediaDevices() {
  const [audioInputs, setAudioInputs] = useState<MediaInputDevice[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaInputDevice[]>([]);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${idx + 1}`,
        }));
      const cameras = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      setAudioInputs(mics);
      setVideoInputs(cameras);
      setPermissionError(null);
    } catch (err) {
      setPermissionError(err instanceof Error ? err.message : 'Could not list media devices');
    }
  }, []);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  return { audioInputs, videoInputs, permissionError, refreshDevices };
}
