import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  VIDU_API_KEY: z.string().optional().default(''),
  VIDU_BASE_URL: z.string().url().default('https://api.vidu.com'),
  VIDU_WS_URL: z.string().default('wss://api.vidu.com/live/ws/live/connect'),
  PORT: z.coerce.number().int().positive().default(3001),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:3001'),
  STORAGE_PROVIDER: z.enum(['local', 's3', 'cloudinary']).default('local'),
  STORAGE_BUCKET: z.string().optional().default(''),
  STORAGE_ACCESS_KEY: z.string().optional().default(''),
  STORAGE_SECRET_KEY: z.string().optional().default(''),
  VIDU_MOCK_MODE: z
    .string()
    .optional()
    .transform((val) => val === 'true'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('[ENV] Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid server environment configuration');
}

export const env = parsed.data;

export function isViduConfigured(): boolean {
  return Boolean(env.VIDU_API_KEY && env.VIDU_API_KEY.trim().length > 0);
}

export function isPublicUrlReachableByVidu(): boolean {
  try {
    const url = new URL(env.PUBLIC_BASE_URL);
    return !['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname);
  } catch {
    return false;
  }
}

export const logger = {
  info(scope: string, message: string, meta?: Record<string, unknown>) {
    console.log(JSON.stringify({ level: 'info', ts: new Date().toISOString(), scope, message, ...meta }));
  },
  warn(scope: string, message: string, meta?: Record<string, unknown>) {
    console.warn(JSON.stringify({ level: 'warn', ts: new Date().toISOString(), scope, message, ...meta }));
  },
  error(scope: string, message: string, meta?: Record<string, unknown>) {
    console.error(JSON.stringify({ level: 'error', ts: new Date().toISOString(), scope, message, ...meta }));
  },
};
