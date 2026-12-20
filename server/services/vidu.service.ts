import fs from 'node:fs/promises';
import path from 'node:path';
import { env, isPublicUrlReachableByVidu, isViduConfigured, logger } from '../config/env.ts';
import { UPLOADS_DIR } from './storage.service.ts';
import {
  VIDU_MODEL,
  type ViduCallMode,
  type ViduCreateEditingStreamRequest,
  type ViduCreateEditingStreamResponse,
  type ViduCreateSessionRequest,
  type ViduCreateSessionResponse,
  type ViduQuerySessionResponse,
  type ViduRecordingResponse,
} from '../../src/types/vidu.ts';

export class ViduApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly retryable: boolean;

  constructor(message: string, statusCode = 500, code = 'VIDU_API_ERROR', retryable = false) {
    super(message);
    this.name = 'ViduApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
  }
}

export interface CreateLiveSessionParams {
  callMode: ViduCallMode;
  persona: string;
  imageUri: string;
  voice?: string;
  enableRecording?: boolean;
}

/**
 * Avatar APIs expect `Token vda_...`.
 * S3 editing APIs expect the raw key (`vda_...`) with no Token prefix.
 */
export function viduAuthorizationValue(apiKey: string, product: 'avatar' | 'editing'): string {
  const key = apiKey.trim().replace(/^token\s+/i, '');
  if (product === 'editing') return key;
  return `Token ${key}`;
}

function getAuthHeaders(apiKeyOverride?: string, product: 'avatar' | 'editing' = 'avatar'): Record<string, string> {
  const effectiveKey = apiKeyOverride?.trim() || env.VIDU_API_KEY.trim();
  if (!effectiveKey) {
    throw new ViduApiError(
      'VIDU_API_KEY is not configured on the server. Add your Vidu API key to .env or in Settings.',
      503,
      'VIDU_API_KEY_MISSING',
      false
    );
  }

  return {
    Authorization: viduAuthorizationValue(effectiveKey, product),
    'Content-Type': 'application/json',
  };
}

function parseViduErrorBody(bodyText: string): { reason?: string; message?: string; traceId?: string } {
  try {
    const data = JSON.parse(bodyText) as {
      reason?: unknown;
      message?: unknown;
      metadata?: { trace_id?: unknown };
    };
    return {
      reason: typeof data.reason === 'string' ? data.reason : undefined,
      message: typeof data.message === 'string' ? data.message : undefined,
      traceId: typeof data.metadata?.trace_id === 'string' ? data.metadata.trace_id : undefined,
    };
  } catch {
    return {};
  }
}

function mapHttpError(status: number, bodyText: string): ViduApiError {
  const lower = bodyText.toLowerCase();

  if (status === 401) {
    return new ViduApiError(
      'Invalid Vidu API key or unauthorized credentials.',
      401,
      'VIDU_INVALID_API_KEY',
      false
    );
  }
  if (status === 402 || lower.includes('credit') || lower.includes('balance') || lower.includes('quota')) {
    return new ViduApiError(
      'Insufficient Vidu account balance or quota.',
      402,
      'VIDU_INSUFFICIENT_QUOTA',
      false
    );
  }
  if (status === 400 && (lower.includes('image') || lower.includes('uri') || lower.includes('avatar'))) {
    return new ViduApiError(
      `The reference image was rejected by Vidu (${bodyText.slice(0, 200)}). Ensure image_uri is a direct, publicly accessible JPG, PNG, or WebP image file (not an HTML page).`,
      400,
      'VIDU_UNSUPPORTED_IMAGE',
      false
    );
  }
  if (status === 429) {
    return new ViduApiError(
      'Vidu API rate limit reached. Please wait a moment before retrying.',
      429,
      'VIDU_RATE_LIMITED',
      true
    );
  }
  if (status >= 500) {
    const parsed = parseViduErrorBody(bodyText);
    const detail = [parsed.reason, parsed.message].filter(Boolean).join(': ');
    const trace = parsed.traceId ? ` trace_id=${parsed.traceId}` : '';
    return new ViduApiError(
      detail
        ? `Vidu service is temporarily unavailable (${detail}).${trace}`
        : `Vidu service is temporarily unavailable.${trace}`,
      502,
      'VIDU_UPSTREAM_UNAVAILABLE',
      true
    );
  }

  return new ViduApiError(
    `Vidu API request failed with status ${status}: ${bodyText.slice(0, 300)}`,
    status,
    'VIDU_REQUEST_FAILED',
    false
  );
}

async function resolveImageUriForVidu(imageUri: string): Promise<string> {
  if (imageUri.startsWith('data:image/')) {
    return imageUri;
  }

  // If the URL points to our local /uploads/ directory and PUBLIC_BASE_URL is not publicly reachable,
  // convert it to a Base64 Data URI (officially supported by Vidu S3 image_uri).
  const uploadsMarker = '/uploads/';
  const markerIdx = imageUri.indexOf(uploadsMarker);
  if (markerIdx !== -1 && !isPublicUrlReachableByVidu()) {
    const filename = path.basename(imageUri.slice(markerIdx + uploadsMarker.length).split('?')[0]);
    if (filename) {
      const filePath = path.join(UPLOADS_DIR, filename);
      let buffer: Buffer;
      try {
        buffer = await fs.readFile(filePath);
      } catch {
        throw new ViduApiError(
          `Uploaded reference image "${filename}" was not found on the server. Please re-upload the image in Avatar Studio.`,
          400,
          'UPLOADED_IMAGE_NOT_FOUND',
          false
        );
      }
      const ext = path.extname(filename).toLowerCase();
      const mime =
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      logger.info('vidu.service', 'Converted local upload to Base64 Data URI for Vidu S3', {
        filename,
        bytes: buffer.byteLength,
      });
      return `data:${mime};base64,${buffer.toString('base64')}`;
    }
  }

  return imageUri;
}

export async function createLiveSession(
  params: CreateLiveSessionParams,
  apiKeyOverride?: string
): Promise<ViduCreateSessionResponse> {
  if (env.VIDU_MOCK_MODE) {
    logger.warn('vidu.service', 'Running in VIDU_MOCK_MODE — returning mocked session');
    return {
      live: {
        id: `mock_live_${Date.now()}`,
        status: 'waiting',
        model: VIDU_MODEL,
        resolution: '720p',
        call_mode: params.callMode,
      },
      client_secret: `mock_secret_${Date.now()}`,
      rtc: {
        provider: 'artc',
        app_id: 'mock_app_id',
        channel_id: `mock_channel_${Date.now()}`,
        user_id: `mock_user_${Date.now()}`,
        token: 'mock_rtc_token',
        token_expire_at: Math.floor(Date.now() / 1000) + 3600,
      },
      recording: {
        enabled: Boolean(params.enableRecording),
      },
    };
  }

  const resolvedImageUri = await resolveImageUriForVidu(params.imageUri);

  const requestBody: ViduCreateSessionRequest = {
    model: VIDU_MODEL,
    call_mode: params.callMode,
    avatar: {
      persona: params.persona,
      image_uri: resolvedImageUri,
      ...(params.voice ? { voice: params.voice } : {}),
    },
    ...(params.enableRecording !== undefined
      ? { recording: { enabled: params.enableRecording } }
      : {}),
  };

  const url = `${env.VIDU_BASE_URL.replace(/\/$/, '')}/live/s_avatar/realtime`;
  logger.info('vidu.service', 'Creating Vidu S3 live session', {
    url,
    model: requestBody.model,
    callMode: requestBody.call_mode,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: getAuthHeaders(apiKeyOverride),
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    const rawText = await response.text();
    if (!response.ok) {
      logger.error('vidu.service', 'Vidu createLiveSession failed', {
        status: response.status,
        body: rawText.slice(0, 500),
      });
      throw mapHttpError(response.status, rawText);
    }

    const data = JSON.parse(rawText) as ViduCreateSessionResponse;

    if (!data?.live?.id || data.live.id.trim() === '') {
      throw new ViduApiError('Vidu response missing live.id', 502, 'VIDU_INVALID_RESPONSE', false);
    }
    if (!data.client_secret || data.client_secret.trim() === '') {
      throw new ViduApiError('Vidu response missing client_secret', 502, 'VIDU_INVALID_RESPONSE', false);
    }
    if (data.live.model !== VIDU_MODEL) {
      throw new ViduApiError(
        `Unexpected model returned by Vidu: expected "${VIDU_MODEL}", got "${data.live.model}"`,
        502,
        'VIDU_MODEL_MISMATCH',
        false
      );
    }
    if (!data.rtc?.token || !data.rtc?.user_id || !data.rtc?.channel_id) {
      throw new ViduApiError(
        'Vidu response missing required RTC credentials',
        502,
        'VIDU_INVALID_RTC_CREDENTIALS',
        false
      );
    }

    logger.info('vidu.service', 'Vidu S3 live session created', {
      liveId: data.live.id,
      model: data.live.model,
      status: data.live.status,
      rtcProvider: data.rtc.provider,
    });

    return data;
  } catch (err) {
    if (err instanceof ViduApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ViduApiError('Vidu session creation timed out', 504, 'VIDU_TIMEOUT', true);
    }
    const cause = err instanceof Error && 'cause' in err ? (err as { cause?: { code?: string; message?: string } }).cause : undefined;
    const detail = cause?.code || cause?.message || (err instanceof Error ? err.message : 'Network error');
    throw new ViduApiError(
      `Failed to connect to ${env.VIDU_BASE_URL} (${detail}). Check your internet, VPN, or firewall.`,
      502,
      'VIDU_NETWORK_ERROR',
      true
    );
  } finally {
    clearTimeout(timeout);
  }
}

export interface CreateEditingStreamParams {
  prompt: string;
  images: string[];
  enhance?: boolean;
  resolution?: '720p' | '1080p';
  moderation?: 'strict' | 'lenient' | 'disabled';
}

export async function resolveEditingImages(images: string[]): Promise<string[]> {
  return Promise.all(images.map((img) => resolveImageUriForVidu(img)));
}

export async function recaptionEditingPrompt(
  params: {
    prompt: string;
    images: string[];
    moderation?: 'strict' | 'lenient' | 'disabled';
  },
  apiKeyOverride?: string
): Promise<{ prompt: string }> {
  const resolvedImages = await resolveEditingImages(params.images);

  if (env.VIDU_MOCK_MODE) {
    logger.warn('vidu.service', 'Running in VIDU_MOCK_MODE — returning prompt unchanged');
    return { prompt: params.prompt };
  }

  const requestBody = {
    live_type: 'editing',
    model: VIDU_MODEL,
    scene: 'editing',
    prompt: params.prompt,
    images: resolvedImages,
    moderation: params.moderation ?? 'strict',
  };

  const url = `${env.VIDU_BASE_URL.replace(/\/$/, '')}/live/v1/streams/recaption`;
  logger.info('vidu.service', 'Requesting Vidu S3 prompt enhancement', {
    url,
    imageCount: resolvedImages.length,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: getAuthHeaders(apiKeyOverride, 'editing'),
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    const rawText = await response.text();
    if (!response.ok) {
      logger.error('vidu.service', 'Vidu recaption failed', {
        status: response.status,
        body: rawText.slice(0, 500),
      });
      throw mapHttpError(response.status, rawText);
    }

    const data = JSON.parse(rawText) as { prompt?: unknown };
    const prompt = typeof data.prompt === 'string' ? data.prompt.trim() : '';
    if (!prompt) {
      throw new ViduApiError(
        'Vidu prompt enhancement returned an empty prompt',
        502,
        'VIDU_INVALID_RESPONSE',
        false
      );
    }

    return { prompt };
  } catch (err) {
    if (err instanceof ViduApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ViduApiError('Vidu prompt enhancement timed out', 504, 'VIDU_TIMEOUT', true);
    }
    const cause = err instanceof Error && 'cause' in err ? (err as { cause?: { code?: string; message?: string } }).cause : undefined;
    const detail = cause?.code || cause?.message || (err instanceof Error ? err.message : 'Network error');
    throw new ViduApiError(
      `Failed to connect to ${env.VIDU_BASE_URL} (${detail}). Check your internet, VPN, or firewall.`,
      502,
      'VIDU_NETWORK_ERROR',
      true
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function createEditingStreamSession(
  params: CreateEditingStreamParams,
  apiKeyOverride?: string
): Promise<ViduCreateEditingStreamResponse> {
  const resolvedImages = await Promise.all(
    params.images.map((img) => resolveImageUriForVidu(img))
  );

  const requestBody: ViduCreateEditingStreamRequest = {
    model: VIDU_MODEL,
    prompt: params.prompt,
    images: resolvedImages,
    enhance: params.enhance ?? true,
    resolution: params.resolution ?? '720p',
    moderation: params.moderation ?? 'strict',
  };

  const url = `${env.VIDU_BASE_URL.replace(/\/$/, '')}/live/v1/streams`;
  logger.info('vidu.service', 'Creating Vidu S3-Editing stream session', {
    url,
    model: requestBody.model,
    imageCount: requestBody.images.length,
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: getAuthHeaders(apiKeyOverride, 'editing'),
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    const rawText = await response.text();
    if (!response.ok) {
      logger.error('vidu.service', 'Vidu createEditingStreamSession failed', {
        status: response.status,
        body: rawText.slice(0, 500),
      });
      throw mapHttpError(response.status, rawText);
    }

    const data = JSON.parse(rawText) as ViduCreateEditingStreamResponse;
    const liveId = data?.live?.live_id || data?.live?.id;

    if (!liveId) {
      throw new ViduApiError('Vidu editing response missing live_id', 502, 'VIDU_INVALID_RESPONSE', false);
    }
    if (!data.client_secret) {
      throw new ViduApiError('Vidu editing response missing client_secret', 502, 'VIDU_INVALID_RESPONSE', false);
    }
    if (!data.rtc?.token || !data.rtc?.user_id) {
      throw new ViduApiError('Vidu editing response missing RTC credentials', 502, 'VIDU_INVALID_RTC_CREDENTIALS', false);
    }

    logger.info('vidu.service', 'Vidu S3-Editing stream session created', {
      liveId,
      model: data.live.model,
      renderUid: data.rtc.render_uid,
    });

    return data;
  } catch (err) {
    if (err instanceof ViduApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ViduApiError('Vidu editing session creation timed out', 504, 'VIDU_TIMEOUT', true);
    }
    const cause = err instanceof Error && 'cause' in err ? (err as { cause?: { code?: string; message?: string } }).cause : undefined;
    const detail = cause?.code || cause?.message || (err instanceof Error ? err.message : 'Network error');
    throw new ViduApiError(
      `Failed to connect to ${env.VIDU_BASE_URL} (${detail}). Check your internet, VPN, or firewall.`,
      502,
      'VIDU_NETWORK_ERROR',
      true
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function queryLiveSession(
  liveId: string,
  apiKeyOverride?: string
): Promise<ViduQuerySessionResponse> {
  if (env.VIDU_MOCK_MODE) {
    return {
      live: {
        id: liveId,
        status: 'ended',
        model: VIDU_MODEL,
        billed_seconds: 12,
        credits_cost: 1,
      },
    };
  }

  const url = `${env.VIDU_BASE_URL.replace(/\/$/, '')}/live/v1/lives/${encodeURIComponent(liveId)}`;
  const response = await fetch(url, {
    method: 'GET',
    headers: getAuthHeaders(apiKeyOverride),
  });

  const rawText = await response.text();
  if (!response.ok) {
    throw mapHttpError(response.status, rawText);
  }

  return JSON.parse(rawText) as ViduQuerySessionResponse;
}

export async function queryRecording(
  liveId: string,
  apiKeyOverride?: string
): Promise<ViduRecordingResponse> {
  if (env.VIDU_MOCK_MODE) {
    return {
      available: false,
      status: 'not_recorded',
    };
  }

  const url = `${env.VIDU_BASE_URL.replace(/\/$/, '')}/live/v1/lives/${encodeURIComponent(liveId)}/recording`;
  const response = await fetch(url, {
    method: 'GET',
    headers: getAuthHeaders(apiKeyOverride),
  });

  if (response.status === 404) {
    return { available: false, status: 'unavailable' };
  }

  const rawText = await response.text();
  if (!response.ok) {
    throw mapHttpError(response.status, rawText);
  }

  const data = JSON.parse(rawText) as Record<string, unknown>;
  const recordingUrl =
    (typeof data.recording_url === 'string' && data.recording_url) ||
    (typeof data.url === 'string' && data.url) ||
    undefined;

  return {
    available: Boolean(recordingUrl),
    recording_url: recordingUrl,
    url: recordingUrl,
    status: typeof data.status === 'string' ? data.status : undefined,
    duration_seconds: typeof data.duration_seconds === 'number' ? data.duration_seconds : undefined,
  };
}

export function getDiagnostics() {
  return {
    viduApiKeyConfigured: isViduConfigured(),
    viduBaseUrl: env.VIDU_BASE_URL,
    viduWsUrl: env.VIDU_WS_URL,
    expectedModel: VIDU_MODEL,
    mockMode: Boolean(env.VIDU_MOCK_MODE),
    storageProvider: env.STORAGE_PROVIDER,
    publicBaseUrl: env.PUBLIC_BASE_URL,
    publicUrlReachableByVidu: isPublicUrlReachableByVidu(),
  };
}
