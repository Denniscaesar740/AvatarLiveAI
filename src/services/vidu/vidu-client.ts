import { useAppStore } from '@/store/app-store';
import {
  VIDU_MODEL,
  type ViduCallMode,
  type ViduCreateEditingStreamResponse,
  type ViduCreateSessionResponse,
  type ViduQuerySessionResponse,
  type ViduRecordingResponse,
} from '@/types/vidu';

export interface CreateEditingStreamInput {
  prompt: string;
  images: string[];
  enhance?: boolean;
  resolution?: '720p' | '1080p';
  moderation?: 'strict' | 'lenient' | 'disabled';
}

export interface CreateSessionInput {
  callMode: ViduCallMode;
  persona: string;
  imageUri: string;
  voice?: string;
  enableRecording?: boolean;
}

export interface UploadImageResponse {
  filename: string;
  url: string;
  relativeUrl: string;
  size: number;
  publicUrlReachableByVidu: boolean;
}

export interface ViduDiagnosticsResponse {
  viduApiKeyConfigured: boolean;
  viduBaseUrl: string;
  viduWsUrl: string;
  expectedModel: string;
  mockMode: boolean;
  storageProvider: string;
  publicBaseUrl: string;
  publicUrlReachableByVidu: boolean;
}

export class ViduClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly retryable: boolean;

  constructor(message: string, code = 'CLIENT_ERROR', status = 500, retryable = false) {
    super(message);
    this.name = 'ViduClientError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ViduClientError(
      (typeof data.error === 'string' && data.error) || `Request failed (${res.status})`,
      (typeof data.code === 'string' && data.code) || 'HTTP_ERROR',
      res.status,
      Boolean(data.retryable)
    );
  }
  return data as T;
}

function getViduOverrideHeaders(): Record<string, string> {
  const customKey = useAppStore.getState().customViduApiKey?.trim();
  return customKey ? { 'x-vidu-api-key': customKey } : {};
}

export async function createLiveSession(
  input: CreateSessionInput
): Promise<ViduCreateSessionResponse> {
  const res = await fetch('/api/vidu/create-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getViduOverrideHeaders() },
    body: JSON.stringify(input),
  });

  const data = await parseJsonOrThrow<ViduCreateSessionResponse>(res);

  if (!data.live?.id || !data.client_secret || data.live.model !== VIDU_MODEL) {
    throw new ViduClientError(
      `Invalid Vidu session response (expected model ${VIDU_MODEL})`,
      'INVALID_SESSION_RESPONSE',
      502,
      false
    );
  }

  return data;
}

export async function enhanceEditingPrompt(input: {
  prompt: string;
  images: string[];
  moderation?: 'strict' | 'lenient' | 'disabled';
}): Promise<{ prompt: string }> {
  const res = await fetch('/api/vidu/recaption', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getViduOverrideHeaders() },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ prompt?: string }>(res);
  if (!data.prompt?.trim()) {
    throw new ViduClientError(
      'Prompt enhancement returned an empty prompt',
      'INVALID_SESSION_RESPONSE',
      502,
      false
    );
  }
  return { prompt: data.prompt.trim() };
}

export async function resolveEditingImages(images: string[]): Promise<string[]> {
  if (images.length === 0) return [];
  const res = await fetch('/api/vidu/resolve-editing-images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getViduOverrideHeaders() },
    body: JSON.stringify({ images }),
  });
  const data = await parseJsonOrThrow<{ images?: string[] }>(res);
  return Array.isArray(data.images) ? data.images : images;
}

export async function createEditingStreamSession(
  input: CreateEditingStreamInput
): Promise<ViduCreateEditingStreamResponse> {
  const res = await fetch('/api/vidu/create-editing-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getViduOverrideHeaders() },
    body: JSON.stringify(input),
  });

  const data = await parseJsonOrThrow<ViduCreateEditingStreamResponse>(res);
  const liveId = data.live?.live_id || data.live?.id;
  if (!liveId || !data.client_secret || data.live.model !== VIDU_MODEL) {
    throw new ViduClientError(
      `Invalid Vidu editing stream response (expected model ${VIDU_MODEL})`,
      'INVALID_SESSION_RESPONSE',
      502,
      false
    );
  }
  return data;
}

export async function queryLiveSession(liveId: string): Promise<ViduQuerySessionResponse> {
  const res = await fetch(`/api/vidu/query-session/${encodeURIComponent(liveId)}`, {
    headers: getViduOverrideHeaders(),
  });
  return parseJsonOrThrow<ViduQuerySessionResponse>(res);
}

export async function queryRecording(liveId: string): Promise<ViduRecordingResponse> {
  const res = await fetch(`/api/vidu/query-recording/${encodeURIComponent(liveId)}`, {
    headers: getViduOverrideHeaders(),
  });
  return parseJsonOrThrow<ViduRecordingResponse>(res);
}

export async function getDiagnostics(): Promise<ViduDiagnosticsResponse> {
  const res = await fetch('/api/vidu/diagnostics');
  return parseJsonOrThrow<ViduDiagnosticsResponse>(res);
}

export async function uploadReferenceImage(file: File): Promise<UploadImageResponse> {
  const formData = new FormData();
  formData.append('image', file);

  const res = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  });

  return parseJsonOrThrow<UploadImageResponse>(res);
}

export async function deleteReferenceImage(filename: string): Promise<void> {
  const res = await fetch(`/api/upload/${encodeURIComponent(filename)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ deleted: boolean }>(res);
}
