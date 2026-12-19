import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateImageFileBasic } from '@/lib/validation';

describe('Reference Image Validation', () => {
  it('accepts valid JPG, PNG, and WebP files under 10MB', () => {
    const png = new File([new Uint8Array(1024)], 'portrait.png', { type: 'image/png' });
    const jpg = new File([new Uint8Array(1024)], 'portrait.jpg', { type: 'image/jpeg' });
    const webp = new File([new Uint8Array(1024)], 'portrait.webp', { type: 'image/webp' });

    expect(validateImageFileBasic(png).valid).toBe(true);
    expect(validateImageFileBasic(jpg).valid).toBe(true);
    expect(validateImageFileBasic(webp).valid).toBe(true);
  });

  it('rejects unsupported MIME types', () => {
    const gif = new File([new Uint8Array(1024)], 'anim.gif', { type: 'image/gif' });
    const res = validateImageFileBasic(gif);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Unsupported format');
  });

  it('rejects empty or oversized files', () => {
    const empty = new File([], 'empty.png', { type: 'image/png' });
    expect(validateImageFileBasic(empty).valid).toBe(false);

    const bigBuffer = new Uint8Array(10 * 1024 * 1024 + 1);
    const big = new File([bigBuffer], 'huge.png', { type: 'image/png' });
    expect(validateImageFileBasic(big).valid).toBe(false);
  });
});

describe('Vidu Client Session Validation', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('rejects session response when model is not vidu-s3', async () => {
    const { createLiveSession } = await import('@/services/vidu/vidu-client');
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        live: { id: 'live_1', status: 'waiting', model: 'vidu-s1' },
        client_secret: 'sec_123',
        rtc: {
          provider: 'artc',
          app_id: 'app',
          channel_id: 'chan',
          user_id: 'user',
          token: 'tok',
        },
      }),
    }) as unknown as typeof fetch;

    await expect(
      createLiveSession({
        callMode: 'video',
        persona: 'Helpful assistant',
        imageUri: 'https://example.com/avatar.png',
      })
    ).rejects.toThrow('vidu-s3');
  });

  it('accepts valid vidu-s3 session response', async () => {
    const { createLiveSession } = await import('@/services/vidu/vidu-client');
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        live: { id: 'live_abc', status: 'waiting', model: 'vidu-s3' },
        client_secret: 'sec_xyz',
        rtc: {
          provider: 'artc',
          app_id: 'app',
          channel_id: 'chan',
          user_id: 'user',
          token: 'tok',
        },
      }),
    }) as unknown as typeof fetch;

    const session = await createLiveSession({
      callMode: 'video',
      persona: 'Helpful assistant',
      imageUri: 'https://example.com/avatar.png',
    });

    expect(session.live.id).toBe('live_abc');
    expect(session.live.model).toBe('vidu-s3');
    expect(session.client_secret).toBe('sec_xyz');
  });
});
