import { Router } from 'express';
import { z } from 'zod';
import {
  createEditingStreamSession,
  createLiveSession,
  getDiagnostics,
  queryLiveSession,
  queryRecording,
  recaptionEditingPrompt,
  resolveEditingImages,
  ViduApiError,
} from '../services/vidu.service.ts';
import { logger } from '../config/env.ts';

export const viduRouter = Router();

const createSessionSchema = z.object({
  callMode: z.enum(['video', 'audio']).default('video'),
  persona: z.string().trim().min(1, 'Persona prompt is required').max(2000),
  imageUri: z
    .string()
    .trim()
    .min(1, 'image_uri is required')
    .refine(
      (val) =>
        val.startsWith('http://') ||
        val.startsWith('https://') ||
        /^data:image\/(png|jpeg|jpg|webp);base64,/.test(val),
      'image_uri must be an http(s) URL or a valid base64 data:image/(png|jpeg|webp) URI'
    ),
  voice: z.string().trim().max(120).optional().default(''),
  enableRecording: z.boolean().optional().default(false),
});

viduRouter.post('/create-session', async (req, res) => {
  const parsed = createSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid session creation payload',
      code: 'VALIDATION_ERROR',
      details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    });
    return;
  }

  try {
    const apiKeyOverride = req.header('x-vidu-api-key')?.trim();
    const session = await createLiveSession(parsed.data, apiKeyOverride);
    res.status(200).json(session);
  } catch (err) {
    if (err instanceof ViduApiError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        retryable: err.retryable,
      });
      return;
    }
    logger.error('vidu.routes', 'Unexpected error in create-session', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({
      error: 'Unexpected server error creating Vidu session',
      code: 'INTERNAL_ERROR',
    });
  }
});

const editingImagesSchema = z.array(z.string().trim().min(1)).max(2).default([]);
const editingModerationSchema = z.enum(['strict', 'lenient', 'disabled']).optional().default('strict');

const createEditingStreamSchema = z.object({
  prompt: z.string().trim().min(1, 'Editing prompt is required').max(8192),
  images: editingImagesSchema,
  enhance: z.boolean().optional().default(true),
  resolution: z.enum(['720p', '1080p']).optional().default('720p'),
  moderation: editingModerationSchema,
});

const recaptionSchema = z.object({
  prompt: z.string().trim().min(1, 'Editing prompt is required').max(8192),
  images: editingImagesSchema,
  moderation: editingModerationSchema,
});

viduRouter.post('/recaption', async (req, res) => {
  const parsed = recaptionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid prompt enhancement payload',
      code: 'VALIDATION_ERROR',
      details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    });
    return;
  }

  try {
    const apiKeyOverride = req.header('x-vidu-api-key')?.trim();
    const result = await recaptionEditingPrompt(parsed.data, apiKeyOverride);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof ViduApiError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        retryable: err.retryable,
      });
      return;
    }
    logger.error('vidu.routes', 'Unexpected error in recaption', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({
      error: 'Unexpected server error enhancing the editing prompt',
      code: 'INTERNAL_ERROR',
    });
  }
});

viduRouter.post('/resolve-editing-images', async (req, res) => {
  const parsed = z.object({ images: editingImagesSchema }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid editing image payload',
      code: 'VALIDATION_ERROR',
      details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    });
    return;
  }

  try {
    const images = await resolveEditingImages(parsed.data.images);
    res.status(200).json({ images });
  } catch (err) {
    if (err instanceof ViduApiError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        retryable: err.retryable,
      });
      return;
    }
    res.status(500).json({
      error: 'Unexpected server error preparing editing images',
      code: 'INTERNAL_ERROR',
    });
  }
});

viduRouter.post('/create-editing-stream', async (req, res) => {
  const parsed = createEditingStreamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid editing stream payload',
      code: 'VALIDATION_ERROR',
      details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    });
    return;
  }

  try {
    const apiKeyOverride = req.header('x-vidu-api-key')?.trim();
    const session = await createEditingStreamSession(parsed.data, apiKeyOverride);
    res.status(200).json(session);
  } catch (err) {
    if (err instanceof ViduApiError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        retryable: err.retryable,
      });
      return;
    }
    logger.error('vidu.routes', 'Unexpected error in create-editing-stream', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({
      error: 'Unexpected server error creating Vidu editing stream',
      code: 'INTERNAL_ERROR',
    });
  }
});

viduRouter.get('/query-session/:liveId', async (req, res) => {
  const liveId = req.params.liveId?.trim();
  if (!liveId) {
    res.status(400).json({ error: 'liveId is required', code: 'VALIDATION_ERROR' });
    return;
  }

  try {
    const apiKeyOverride = req.header('x-vidu-api-key')?.trim();
    const result = await queryLiveSession(liveId, apiKeyOverride);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof ViduApiError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        retryable: err.retryable,
      });
      return;
    }
    res.status(500).json({ error: 'Failed to query Vidu session', code: 'INTERNAL_ERROR' });
  }
});

viduRouter.get('/query-recording/:liveId', async (req, res) => {
  const liveId = req.params.liveId?.trim();
  if (!liveId) {
    res.status(400).json({ error: 'liveId is required', code: 'VALIDATION_ERROR' });
    return;
  }

  try {
    const apiKeyOverride = req.header('x-vidu-api-key')?.trim();
    const result = await queryRecording(liveId, apiKeyOverride);
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof ViduApiError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        retryable: err.retryable,
      });
      return;
    }
    res.status(500).json({ error: 'Failed to query Vidu recording', code: 'INTERNAL_ERROR' });
  }
});

viduRouter.get('/diagnostics', (_req, res) => {
  res.status(200).json(getDiagnostics());
});
