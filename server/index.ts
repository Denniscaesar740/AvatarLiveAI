import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import express from 'express';
import cors from 'cors';
import type { WebSocketServer } from 'ws';
import { env, logger } from './config/env.ts';
import { viduRouter } from './routes/vidu.routes.ts';
import { uploadRouter } from './routes/upload.routes.ts';
import { ensureUploadsDir, UPLOADS_DIR } from './services/storage.service.ts';
import { attachViduWebSocketProxy } from './ws/vidu-proxy.ts';
import { attachObsRelay } from './ws/obs-relay.ts';

function routeWebSockets(
  server: http.Server,
  routes: { path: string; wss: WebSocketServer }[]
): void {
  server.on('upgrade', (req, socket: Duplex, head) => {
    const raw = req.url || '/';
    const query = raw.indexOf('?');
    const pathname = query === -1 ? raw : raw.slice(0, query);
    const route = routes.find((item) => item.path === pathname);
    if (!route) {
      socket.destroy();
      return;
    }
    route.wss.handleUpgrade(req, socket, head, (ws) => {
      route.wss.emit('connection', ws, req);
    });
  });
}

export async function createAppServer() {
  await ensureUploadsDir();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, service: 'avatar-live-ai-server' });
  });

  app.use('/uploads', express.static(UPLOADS_DIR));
  app.use('/api/vidu', viduRouter);
  app.use('/api/upload', uploadRouter);

  // Serve built Vite frontend in production
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      logger.error('server', 'Unhandled error', { error: err.message });
      res.status(400).json({ error: err.message || 'Request error' });
    }
  );

  const server = http.createServer(app);
  routeWebSockets(server, [
    { path: '/ws/vidu', wss: attachViduWebSocketProxy() },
    { path: '/ws/obs', wss: attachObsRelay() },
  ]);

  return { app, server };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() || '');

if (isDirectRun) {
  createAppServer()
    .then(({ server }) => {
      server.listen(env.PORT, () => {
        logger.info('server', `Backend listening on http://localhost:${env.PORT}`, {
          viduBaseUrl: env.VIDU_BASE_URL,
          mockMode: Boolean(env.VIDU_MOCK_MODE),
        });
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
