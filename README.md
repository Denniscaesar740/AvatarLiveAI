# AVATAR LIVE AI — Vidu S3 Real-Time Video Calling Platform

A production-oriented TypeScript + Vite + React + Express application integrating the **Vidu Avatar Real-time Edition API (`vidu-s3`)** for real-time voice and video conversations with reference-image AI avatars.

## Architecture Overview

- **Frontend (`src/`)**: React 19, TypeScript, Vite, Tailwind CSS v4, Zustand (local workspace persistence), `aliyun-rtc-sdk` (AliRTC media), and a typed WebSocket control service.
- **Backend (`server/`)**: Node.js + Express + `ws` server that keeps `VIDU_API_KEY` strictly server-side, proxies WebSocket control frames to `wss://api.vidu.com/live/ws/live/connect` with `Authorization: Token ...`, handles reference portrait uploads, and enforces `model: "vidu-s3"`.

### Vidu S3 Integration Flow

1. **Create Session**: `POST /api/vidu/create-session` -> `POST https://api.vidu.com/live/s_avatar/realtime` with `model: "vidu-s3"`, `call_mode`, and `avatar` (`persona`, `image_uri`, `voice`).
2. **Control WebSocket**: Browser connects to `/ws/vidu?live_id=...` -> server relays to `wss://api.vidu.com/live/ws/live/connect?live_id=...`. Client sends `conn_init` (`type: 1`) and waits for `conn_init_ack` (`type: 2`, `success: true`), retrying on `NOT_READY`.
3. **AliRTC Media**: Client joins the AliRTC channel via `aliyun-rtc-sdk` using the returned `rtc` credentials, publishes microphone audio, and subscribes to the avatar's video and audio tracks.
4. **Termination**: Client sends `hangup` (`type: 5`), leaves the RTC room, stops microphone tracks, closes WebSocket, and polls `GET /live/v1/lives/{live_id}` until `live.status === "ended"`.

## Local Development

1. Copy `.env.example` to `.env` and set your `VIDU_API_KEY`:
   ```bash
   cp .env.example .env
   ```
   > **Note on `image_uri`:** Vidu's cloud servers must be able to fetch the `image_uri`. If uploading local files, set `PUBLIC_BASE_URL` to a publicly reachable URL (e.g. an ngrok tunnel or cloud storage bucket), or paste a public HTTPS image URL directly in Avatar Studio.

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start both the Vite client and Express backend:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001`

## Testing & Build

```bash
# Run automated unit tests (uses mocked fetch/WebSocket)
npm test

# Typecheck and build production bundle
npm run build
```

## Production Deployment

1. Build the frontend bundle: `npm run build` (outputs to `dist/`).
2. Set `VIDU_API_KEY`, `VIDU_BASE_URL=https://api.vidu.com`, `PUBLIC_BASE_URL=https://your-domain.com`, and `VIDU_MOCK_MODE=false` in your production environment.
3. Run the Express server behind HTTPS/WSS (`tsx server/index.ts`) and serve `dist/` via your CDN or reverse proxy (forwarding `/api/*`, `/uploads/*`, and `/ws/*` to the Node server).
