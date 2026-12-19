import { Router } from 'express';
import multer from 'multer';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  deleteUploadedImage,
  MAX_IMAGE_SIZE_BYTES,
  saveUploadedImage,
} from '../services/storage.service.ts';
import { isPublicUrlReachableByVidu, logger } from '../config/env.ts';

export const uploadRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Unsupported file type. Only JPG, JPEG, PNG, and WebP are allowed.'));
      return;
    }
    cb(null, true);
  },
});

uploadRouter.post('/', upload.single('image'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No image file provided', code: 'NO_FILE' });
    return;
  }

  try {
    const saved = await saveUploadedImage(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname
    );
    res.status(201).json({
      ...saved,
      publicUrlReachableByVidu: isPublicUrlReachableByVidu(),
    });
  } catch (err) {
    logger.error('upload.routes', 'Upload failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to store uploaded image',
      code: 'UPLOAD_FAILED',
    });
  }
});

uploadRouter.delete('/:filename', async (req, res) => {
  try {
    const deleted = await deleteUploadedImage(req.params.filename);
    if (!deleted) {
      res.status(404).json({ error: 'Image not found', code: 'NOT_FOUND' });
      return;
    }
    res.status(200).json({ deleted: true });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to delete image',
      code: 'DELETE_FAILED',
    });
  }
});
