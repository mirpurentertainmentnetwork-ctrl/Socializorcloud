# Socializor Cloud

Socializor Cloud is a full-stack cloud file manager where file bytes are stored uncompressed in a Telegram Channel via the Telegram Bot API, while each user's folder hierarchy, file metadata, and Telegram chunk mappings are stored in that user's own Google Drive (`appDataFolder/socializor_cloud_index.json`).

## Architecture

- **Frontend:** React (TypeScript), Tailwind CSS, Vite
- **Authentication & Metadata Sync:** Google Sign-In (Firebase Auth + Google OAuth 2.0 `drive.appdata`) storing `socializor_cloud_index.json` per user.
- **Storage Engine Backend:** Node.js + Express (`server.ts`) proxying Telegram Bot API calls (`sendDocument`, `getFile`, `deleteMessage`, `getMe`, `getChat`, `getChatMember`) with automatic 18 MB chunking and HTTP `429 retry_after` backoff.

## Environment Variables

Copy `.env.example` to `.env` or configure these secrets in Google Cloud Run / AI Studio Secrets:

| Variable | Required | Description |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Recommended | Default Telegram Bot token from `@BotFather` |
| `TELEGRAM_CHANNEL_ID` | Recommended | Target channel ID (e.g. `-1001234567890`) where the bot is an Administrator |
| `TELEGRAM_API_BASE_URL` | Optional | Defaults to `https://api.telegram.org`. Set if using a self-hosted Local Telegram Bot API server |
| `GOOGLE_CLIENT_ID` | Reference | Google OAuth 2.0 Client ID (client auth uses `firebase-applet-config.json`) |
| `GOOGLE_CLIENT_SECRET` | Reference | Google OAuth 2.0 Client Secret (when using custom OAuth projects) |

## Setup Guide

### 1. Create Your Telegram Storage Channel & Bot
1. Open Telegram and message `@BotFather` with `/newbot` to obtain your `TELEGRAM_BOT_TOKEN`.
2. Create a **Private Channel** in Telegram.
3. Open **Channel Settings -> Administrators -> Add Admin**, search for your bot, and grant **Post Messages** and **Delete Messages** permissions.
4. Obtain your channel's numeric ID (starts with `-100...`) and set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHANNEL_ID` as environment variables (or configure them directly inside the app's **Storage Settings** modal).

### 2. Google Drive & OAuth Configuration
- Client authentication is configured via `firebase-applet-config.json` and requests:
  - `https://www.googleapis.com/auth/drive.appdata`
  - `https://www.googleapis.com/auth/userinfo.email`
  - `https://www.googleapis.com/auth/userinfo.profile`
- Each signed-in user automatically gets an isolated `socializor_cloud_index.json` inside their Google Drive `appDataFolder`.

### 3. Local Development & Production (Cloud Run)

```bash
npm install
npm run dev        # Runs Express + Vite dev server on port 3000
```

Production build & start:

```bash
npm run build
npm start          # Starts server.ts serving dist/ and /api/telegram/* on PORT (default 3000)
```
