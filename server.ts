import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { Readable } from 'node:stream';
import {
  formatChunkCaption,
  parseTelegramJsonResponse,
  resolveTelegramApiBase,
  sanitizeContentDispositionFilename,
  telegramFetchWithRetry,
  validateBotToken,
  validateChannelId,
  validateTelegramFileId,
} from './server/telegramUtils.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const APP_ROOT = path.dirname(fileURLToPath(import.meta.url));

interface FirebaseConfigFile {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseWebConfig(): FirebaseConfigFile {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseConfigFile;
    }
  } catch {
    // ignore missing config
  }
  return {};
}

const firebaseWebConfig = loadFirebaseWebConfig();

interface CachedAuthUser {
  uid: string;
  email: string;
  expiresAt: number;
}

const authCache = new Map<string, CachedAuthUser>();

async function verifyBearerToken(authHeader?: string): Promise<CachedAuthUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length < 20) return null;

  const cached = authCache.get(token);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }
  if (cached) {
    authCache.delete(token);
  }

  // Firebase ID tokens are 3-part JWTs
  const isJwt = token.split('.').length === 3;
  try {
    if (isJwt && firebaseWebConfig.apiKey) {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
        }
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          users?: Array<{ localId?: string; email?: string }>;
        };
        const user = data.users?.[0];
        if (user?.localId) {
          const entry: CachedAuthUser = {
            uid: user.localId,
            email: user.email || '',
            expiresAt: Date.now() + 5 * 60 * 1000,
          };
          if (authCache.size > 500) authCache.clear();
          authCache.set(token, entry);
          return entry;
        }
      }
    }

    // Fallback: verify Google OAuth access token via tokeninfo
    const oauthResp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`
    );
    if (oauthResp.ok) {
      const info = (await oauthResp.json()) as { sub?: string; email?: string; expires_in?: string };
      if (info.sub) {
        const ttlSec = Math.min(Number(info.expires_in) || 300, 300);
        const entry: CachedAuthUser = {
          uid: info.sub,
          email: info.email || '',
          expiresAt: Date.now() + ttlSec * 1000,
        };
        if (authCache.size > 500) authCache.clear();
        authCache.set(token, entry);
        return entry;
      }
    }
  } catch {
    return null;
  }

  return null;
}

async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = await verifyBearerToken(req.headers.authorization);
  if (!user) {
    res.status(401).json({
      error: 'Authentication required. Please sign in with Google to access Telegram cloud storage.',
    });
    return;
  }
  (req as Request & { authUser?: CachedAuthUser }).authUser = user;
  next();
}

interface StreamChunkSpec {
  partIndex: number;
  fileId: string;
  size: number;
}

interface StreamManifest {
  uid: string;
  name: string;
  mimeType: string;
  chunks: StreamChunkSpec[];
  botToken: string;
  baseUrl: string;
  expiresAt: number;
}

const streamManifests = new Map<string, StreamManifest>();

function pruneExpiredStreams(): void {
  const now = Date.now();
  for (const [id, manifest] of streamManifests.entries()) {
    if (manifest.expiresAt <= now) {
      streamManifests.delete(id);
    }
  }
}

interface UploadPartSession {
  uid: string;
  tempPath: string;
  expectedSlices: number;
  receivedSlices: number;
  bytesReceived: number;
  expiresAt: number;
}

const UPLOAD_SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const MAX_ASSEMBLED_CHUNK_BYTES = 25 * 1024 * 1024;
const uploadPartSessions = new Map<string, UploadPartSession>();

function pruneExpiredUploadSessions(): void {
  const now = Date.now();
  for (const [id, session] of uploadPartSessions.entries()) {
    if (session.expiresAt <= now) {
      uploadPartSessions.delete(id);
      fs.promises.unlink(session.tempPath).catch(() => {});
    }
  }
}

function resolveTelegramCredentials(input?: {
  botToken?: string;
  channelId?: string;
  apiBaseUrl?: string;
}):
  | {
      ok: true;
      botToken: string;
      channelId: string;
      baseUrl: string;
      source: 'custom' | 'server-default';
    }
  | { ok: false; error: string } {
  const customToken = typeof input?.botToken === 'string' ? input.botToken.trim() : '';
  const customChannel = typeof input?.channelId === 'string' ? input.channelId.trim() : '';
  const customUrl = typeof input?.apiBaseUrl === 'string' ? input.apiBaseUrl.trim() : '';

  const usingCustom = Boolean(customToken || customChannel);
  const botToken = customToken || (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const channelId = customChannel || (process.env.TELEGRAM_CHANNEL_ID || '').trim();

  if (!botToken) {
    return {
      ok: false,
      error: 'No Telegram Bot Token configured. Set TELEGRAM_BOT_TOKEN on the server or provide one in Storage Settings.',
    };
  }
  if (!validateBotToken(botToken)) {
    return { ok: false, error: 'Invalid Telegram Bot Token format.' };
  }
  if (!channelId) {
    return {
      ok: false,
      error: 'No Telegram Channel ID configured. Set TELEGRAM_CHANNEL_ID on the server or provide one in Storage Settings.',
    };
  }
  if (!validateChannelId(channelId)) {
    return {
      ok: false,
      error: 'Invalid Telegram Channel ID format (expected numeric ID like -1001234567890 or @channelname).',
    };
  }

  const baseResolution = resolveTelegramApiBase(customUrl, process.env.TELEGRAM_API_BASE_URL);
  if (baseResolution.ok === false) {
    return { ok: false, error: baseResolution.error };
  }

  return {
    ok: true,
    botToken,
    channelId,
    baseUrl: baseResolution.baseUrl,
    source: usingCustom ? 'custom' : 'server-default',
  };
}

function resolveTelegramBotOnly(input?: {
  botToken?: string;
  apiBaseUrl?: string;
}): { ok: true; botToken: string; baseUrl: string } | { ok: false; error: string } {
  const customToken = typeof input?.botToken === 'string' ? input.botToken.trim() : '';
  const customUrl = typeof input?.apiBaseUrl === 'string' ? input.apiBaseUrl.trim() : '';
  const botToken = customToken || (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!botToken || !validateBotToken(botToken)) {
    return { ok: false, error: 'Valid Telegram Bot Token is required.' };
  }
  const baseResolution = resolveTelegramApiBase(customUrl, process.env.TELEGRAM_API_BASE_URL);
  if (baseResolution.ok === false) {
    return { ok: false, error: baseResolution.error };
  }
  return { ok: true, botToken, baseUrl: baseResolution.baseUrl };
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per chunk request (client slices into 18 MB chunks)
  },
});

async function fetchTelegramFileStream(
  baseUrl: string,
  botToken: string,
  telegramFileId: string
): Promise<{ response: globalThis.Response; filePath: string }> {
  const getFileRes = await telegramFetchWithRetry(
    `${baseUrl}/bot${botToken}/getFile?file_id=${encodeURIComponent(telegramFileId)}`,
    { method: 'GET' }
  );
  const getFileJson = await parseTelegramJsonResponse<{
    ok: boolean;
    description?: string;
    result?: { file_path?: string };
  }>(getFileRes, 'getFile');

  if (!getFileRes.ok || !getFileJson.ok || !getFileJson.result?.file_path) {
    throw new Error(getFileJson.description || 'Failed to resolve Telegram file path via getFile.');
  }

  const filePath = getFileJson.result.file_path;
  if (filePath.includes('..') || filePath.includes('://')) {
    throw new Error('Invalid Telegram file path.');
  }

  const fileRes = await telegramFetchWithRetry(`${baseUrl}/file/bot${botToken}/${filePath}`, {
    method: 'GET',
  });

  if (!fileRes.ok || !fileRes.body) {
    throw new Error(`Telegram file download failed with status ${fileRes.status}.`);
  }

  return { response: fileRes, filePath };
}

const app = express();
app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'socializor-cloud', timestamp: new Date().toISOString() });
  });

  app.get('/api/telegram/config-status', (_req: Request, res: Response) => {
    const hasToken = Boolean((process.env.TELEGRAM_BOT_TOKEN || '').trim());
    const hasChannel = Boolean((process.env.TELEGRAM_CHANNEL_ID || '').trim());
    const hasCustomServer = Boolean((process.env.TELEGRAM_API_BASE_URL || '').trim());
    res.json({
      serverDefaultConfigured: hasToken && hasChannel,
      hasServerToken: hasToken,
      hasServerChannel: hasChannel,
      hasCustomServer,
    });
  });

  app.post('/api/telegram/test-connection', requireAuth, async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      botToken?: string;
      channelId?: string;
      apiBaseUrl?: string;
    };
    const creds = resolveTelegramCredentials(body);
    if (creds.ok === false) {
      res.status(400).json({ ok: false, error: creds.error });
      return;
    }

    try {
      const meRes = await telegramFetchWithRetry(`${creds.baseUrl}/bot${creds.botToken}/getMe`, {
        method: 'GET',
      });
      const meData = await parseTelegramJsonResponse<{
        ok: boolean;
        description?: string;
        result?: { id: number; username?: string; first_name?: string };
      }>(meRes, 'getMe');
      if (!meRes.ok || !meData.ok || !meData.result) {
        res.status(400).json({
          ok: false,
          source: creds.source,
          error: meData.description || 'Invalid Bot Token: Telegram getMe failed.',
        });
        return;
      }

      const chatRes = await telegramFetchWithRetry(
        `${creds.baseUrl}/bot${creds.botToken}/getChat?chat_id=${encodeURIComponent(creds.channelId)}`,
        { method: 'GET' }
      );
      const chatData = await parseTelegramJsonResponse<{
        ok: boolean;
        description?: string;
        result?: { id: number; title?: string; username?: string; type?: string };
      }>(chatRes, 'getChat');
      if (!chatRes.ok || !chatData.ok || !chatData.result) {
        res.status(400).json({
          ok: false,
          source: creds.source,
          botUsername: meData.result.username,
          error:
            chatData.description ||
            'Unable to access target Channel. Ensure the Channel ID is correct and the bot is a member.',
        });
        return;
      }

      const memberRes = await telegramFetchWithRetry(
        `${creds.baseUrl}/bot${creds.botToken}/getChatMember?chat_id=${encodeURIComponent(
          creds.channelId
        )}&user_id=${meData.result.id}`,
        { method: 'GET' }
      );
      const memberData = await parseTelegramJsonResponse<{
        ok: boolean;
        description?: string;
        result?: {
          status?: string;
          can_post_messages?: boolean;
          can_delete_messages?: boolean;
        };
      }>(memberRes, 'getChatMember');

      const status = memberData.result?.status || '';
      const isAdmin = status === 'administrator' || status === 'creator';
      const canPostMessages =
        status === 'creator' ||
        (isAdmin && (memberData.result?.can_post_messages ?? true));

      if (!isAdmin || !canPostMessages) {
        res.status(400).json({
          ok: false,
          source: creds.source,
          botUsername: meData.result.username,
          botName: meData.result.first_name,
          chatTitle: chatData.result.title || chatData.result.username || String(chatData.result.id),
          chatId: String(chatData.result.id),
          chatType: chatData.result.type,
          isAdmin,
          canPostMessages,
          error: 'Bot must be an Administrator in the channel with permission to post messages.',
        });
        return;
      }

      res.json({
        ok: true,
        source: creds.source,
        botUsername: meData.result.username,
        botName: meData.result.first_name,
        chatTitle: chatData.result.title || chatData.result.username || String(chatData.result.id),
        chatId: String(chatData.result.id),
        chatType: chatData.result.type,
        isAdmin: true,
        canPostMessages: true,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to connect to Telegram Bot API.',
      });
    }
  });

  app.post(
    '/api/telegram/upload',
    requireAuth,
    uploadMiddleware.single('chunk'),
    async (req: Request, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Missing file chunk payload.' });
        return;
      }

      const body = (req.body || {}) as {
        fileId?: string;
        fileName?: string;
        partIndex?: string;
        totalParts?: string;
        botToken?: string;
        channelId?: string;
        apiBaseUrl?: string;
      };

      const creds = resolveTelegramCredentials({
        botToken: body.botToken,
        channelId: body.channelId,
        apiBaseUrl: body.apiBaseUrl,
      });

      if (creds.ok === false) {
        res.status(400).json({ error: creds.error });
        return;
      }

      const virtualFileId = (body.fileId || crypto.randomUUID()).trim();
      const originalName = (body.fileName || file.originalname || 'file.bin').trim();
      const partIndex = Math.max(0, Number.parseInt(body.partIndex || '0', 10) || 0);
      const totalParts = Math.max(1, Number.parseInt(body.totalParts || '1', 10) || 1);

      const uploadFilename =
        totalParts > 1 ? `${originalName}.part${String(partIndex + 1).padStart(3, '0')}` : originalName;

      const caption = formatChunkCaption({
        fileId: virtualFileId,
        partIndex,
        totalParts,
        fileName: originalName,
      });

      try {
        const form = new FormData();
        form.append('chat_id', creds.channelId);
        form.append('caption', caption);
        form.append('disable_notification', 'true');
        const blob = new Blob([new Uint8Array(file.buffer)], {
          type: 'application/octet-stream',
        });
        form.append('document', blob, uploadFilename);

        // Always use sendDocument to preserve original uncompressed bytes for all file types
        const tgRes = await telegramFetchWithRetry(
          `${creds.baseUrl}/bot${creds.botToken}/sendDocument`,
          {
            method: 'POST',
            body: form,
          }
        );

        const tgData = await parseTelegramJsonResponse<{
          ok: boolean;
          description?: string;
          result?: {
            message_id: number;
            document?: { file_id: string; file_size?: number };
          };
        }>(tgRes, 'sendDocument');

        if (!tgRes.ok || !tgData.ok || !tgData.result?.document?.file_id) {
          res.status(502).json({
            error: tgData.description || 'Telegram sendDocument rejected the file upload.',
          });
          return;
        }

        res.json({
          ok: true,
          channelId: creds.channelId,
          partIndex,
          messageId: tgData.result.message_id,
          fileId: tgData.result.document.file_id,
          size: file.size,
        });
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Telegram upload error.',
        });
      }
    }
  );

  app.post(
    '/api/telegram/upload-part',
    requireAuth,
    uploadMiddleware.single('slice'),
    async (req: Request, res: Response) => {
      pruneExpiredUploadSessions();
      const authUser = (req as Request & { authUser?: CachedAuthUser }).authUser;
      const sliceFile = req.file;
      if (!sliceFile) {
        res.status(400).json({ error: 'Missing slice payload.' });
        return;
      }

      const body = (req.body || {}) as {
        sessionId?: string;
        sliceIndex?: string;
        totalSlices?: string;
      };
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      if (!UPLOAD_SESSION_ID_REGEX.test(sessionId)) {
        res.status(400).json({ error: 'Invalid upload sessionId.' });
        return;
      }

      const sliceIndex = Number.parseInt(body.sliceIndex || '', 10);
      const totalSlices = Number.parseInt(body.totalSlices || '', 10);
      if (
        !Number.isInteger(sliceIndex) ||
        !Number.isInteger(totalSlices) ||
        sliceIndex < 0 ||
        totalSlices < 1 ||
        sliceIndex >= totalSlices ||
        totalSlices > 128
      ) {
        res.status(400).json({ error: 'Invalid slice index or count.' });
        return;
      }

      let session = uploadPartSessions.get(sessionId);
      if (sliceIndex === 0) {
        if (session) {
          uploadPartSessions.delete(sessionId);
          await fs.promises.unlink(session.tempPath).catch(() => {});
        }
        if (uploadPartSessions.size > 200) {
          pruneExpiredUploadSessions();
        }
        const tempPath = path.join(
          os.tmpdir(),
          `socializor-part-${sessionId}-${crypto.randomUUID()}.bin`
        );
        session = {
          uid: authUser?.uid || '',
          tempPath,
          expectedSlices: totalSlices,
          receivedSlices: 0,
          bytesReceived: 0,
          expiresAt: Date.now() + 15 * 60 * 1000,
        };
        uploadPartSessions.set(sessionId, session);
      } else if (!session) {
        res.status(409).json({
          code: 'UPLOAD_SESSION_MISSING',
          error: 'Upload slice session expired or missing. Restarting chunk upload.',
        });
        return;
      }

      if (session.uid !== (authUser?.uid || '')) {
        res.status(403).json({ error: 'Forbidden upload session access.' });
        return;
      }
      if (sliceIndex !== session.receivedSlices || totalSlices !== session.expectedSlices) {
        res.status(409).json({
          error: `Unexpected slice order (expected ${session.receivedSlices}, got ${sliceIndex}).`,
        });
        return;
      }
      if (session.bytesReceived + sliceFile.size > MAX_ASSEMBLED_CHUNK_BYTES) {
        uploadPartSessions.delete(sessionId);
        await fs.promises.unlink(session.tempPath).catch(() => {});
        res.status(413).json({ error: 'Assembled chunk exceeds 25 MB limit.' });
        return;
      }

      await fs.promises.appendFile(session.tempPath, sliceFile.buffer);
      session.receivedSlices += 1;
      session.bytesReceived += sliceFile.size;
      session.expiresAt = Date.now() + 15 * 60 * 1000;

      res.json({
        ok: true,
        sessionId,
        receivedSlices: session.receivedSlices,
        bytesReceived: session.bytesReceived,
      });
    }
  );

  app.post('/api/telegram/upload-commit', requireAuth, async (req: Request, res: Response) => {
    pruneExpiredUploadSessions();
    const authUser = (req as Request & { authUser?: CachedAuthUser }).authUser;
    const body = (req.body || {}) as {
      sessionId?: string;
      fileId?: string;
      fileName?: string;
      partIndex?: number;
      totalParts?: number;
      botToken?: string;
      channelId?: string;
      apiBaseUrl?: string;
    };

    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    if (!UPLOAD_SESSION_ID_REGEX.test(sessionId)) {
      res.status(400).json({ error: 'Invalid upload sessionId.' });
      return;
    }

    const session = uploadPartSessions.get(sessionId);
    if (!session) {
      res.status(409).json({
        code: 'UPLOAD_SESSION_MISSING',
        error: 'Upload slice session expired or not found.',
      });
      return;
    }
    if (session.uid !== (authUser?.uid || '')) {
      res.status(403).json({ error: 'Forbidden upload session access.' });
      return;
    }
    if (session.receivedSlices !== session.expectedSlices) {
      res.status(400).json({
        error: `Incomplete chunk slices (${session.receivedSlices}/${session.expectedSlices}).`,
      });
      return;
    }

    const creds = resolveTelegramCredentials({
      botToken: body.botToken,
      channelId: body.channelId,
      apiBaseUrl: body.apiBaseUrl,
    });
    if (creds.ok === false) {
      res.status(400).json({ error: creds.error });
      return;
    }

    uploadPartSessions.delete(sessionId);

    try {
      const assembledBuffer = await fs.promises.readFile(session.tempPath);
      const virtualFileId = (body.fileId || crypto.randomUUID()).trim();
      const originalName = (body.fileName || 'file.bin').trim();
      const partIndex = Math.max(0, Number(body.partIndex) || 0);
      const totalParts = Math.max(1, Number(body.totalParts) || 1);

      const uploadFilename =
        totalParts > 1 ? `${originalName}.part${String(partIndex + 1).padStart(3, '0')}` : originalName;

      const caption = formatChunkCaption({
        fileId: virtualFileId,
        partIndex,
        totalParts,
        fileName: originalName,
      });

      const form = new FormData();
      form.append('chat_id', creds.channelId);
      form.append('caption', caption);
      form.append('disable_notification', 'true');
      const blob = new Blob([new Uint8Array(assembledBuffer)], {
        type: 'application/octet-stream',
      });
      form.append('document', blob, uploadFilename);

      const tgRes = await telegramFetchWithRetry(
        `${creds.baseUrl}/bot${creds.botToken}/sendDocument`,
        {
          method: 'POST',
          body: form,
        }
      );

      const tgData = await parseTelegramJsonResponse<{
        ok: boolean;
        description?: string;
        result?: {
          message_id: number;
          document?: { file_id: string; file_size?: number };
        };
      }>(tgRes, 'sendDocument');

      if (!tgRes.ok || !tgData.ok || !tgData.result?.document?.file_id) {
        res.status(502).json({
          error: tgData.description || 'Telegram sendDocument rejected the file upload.',
        });
        return;
      }

      res.json({
        ok: true,
        channelId: creds.channelId,
        partIndex,
        messageId: tgData.result.message_id,
        fileId: tgData.result.document.file_id,
        size: assembledBuffer.byteLength,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Telegram upload error.',
      });
    } finally {
      await fs.promises.unlink(session.tempPath).catch(() => {});
    }
  });

  app.post('/api/telegram/prepare-stream', requireAuth, async (req: Request, res: Response) => {
    pruneExpiredStreams();
    const authUser = (req as Request & { authUser?: CachedAuthUser }).authUser;
    const body = (req.body || {}) as {
      name?: string;
      mimeType?: string;
      chunks?: StreamChunkSpec[];
      botToken?: string;
      apiBaseUrl?: string;
    };

    const botOnly = resolveTelegramBotOnly({
      botToken: body.botToken,
      apiBaseUrl: body.apiBaseUrl,
    });
    if (botOnly.ok === false) {
      res.status(400).json({ error: botOnly.error });
      return;
    }

    if (!Array.isArray(body.chunks) || body.chunks.length === 0 || body.chunks.length > 500) {
      res.status(400).json({ error: 'Invalid chunk list.' });
      return;
    }

    const sortedChunks = [...body.chunks].sort((a, b) => a.partIndex - b.partIndex);
    for (const chunk of sortedChunks) {
      if (!validateTelegramFileId(chunk.fileId)) {
        res.status(400).json({ error: 'Invalid Telegram file_id in chunks.' });
        return;
      }
    }

    const streamId = `stream_${crypto.randomUUID()}`;
    if (streamManifests.size > 300) {
      streamManifests.clear();
    }
    streamManifests.set(streamId, {
      uid: authUser?.uid || '',
      name: body.name || 'file.bin',
      mimeType: body.mimeType || 'application/octet-stream',
      chunks: sortedChunks,
      botToken: botOnly.botToken,
      baseUrl: botOnly.baseUrl,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });

    res.json({
      ok: true,
      streamId,
      streamUrl: `/api/telegram/download/${streamId}`,
    });
  });

  app.get('/api/telegram/download/:fileId', async (req: Request, res: Response) => {
    pruneExpiredStreams();
    const rawParam = req.params.fileId;
    const fileIdParam = Array.isArray(rawParam) ? rawParam[0] : rawParam;
    const isDownloadAttachment = req.query.download === '1';

    if (!fileIdParam) {
      res.status(400).json({ error: 'Missing fileId.' });
      return;
    }

    // Stream manifest path (works for <img>, <video>, <audio>, <iframe>, and multi-chunk downloads)
    if (fileIdParam.startsWith('stream_')) {
      const manifest = streamManifests.get(fileIdParam);
      if (!manifest) {
        res.status(404).json({ error: 'Stream session expired or not found. Please retry.' });
        return;
      }

      const safeName = sanitizeContentDispositionFilename(manifest.name);
      const totalLength = manifest.chunks.reduce((sum, c) => sum + (Number(c.size) || 0), 0);

      res.setHeader('Content-Type', manifest.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `${isDownloadAttachment ? 'attachment' : 'inline'}; filename="${safeName}"`
      );
      if (totalLength > 0) {
        res.setHeader('Content-Length', String(totalLength));
      }
      res.setHeader('Cache-Control', 'private, no-store');

      try {
        for (const chunk of manifest.chunks) {
          if (res.writableEnded || res.destroyed) break;
          const { response } = await fetchTelegramFileStream(
            manifest.baseUrl,
            manifest.botToken,
            chunk.fileId
          );
          if (!response.body) continue;
          const nodeStream = Readable.fromWeb(
            response.body as unknown as import('node:stream/web').ReadableStream<Uint8Array>
          );
          await new Promise<void>((resolve, reject) => {
            nodeStream.on('data', (dataChunk) => {
              if (!res.write(dataChunk)) {
                nodeStream.pause();
                res.once('drain', () => nodeStream.resume());
              }
            });
            nodeStream.on('end', resolve);
            nodeStream.on('error', reject);
            res.on('close', () => {
              nodeStream.destroy();
              resolve();
            });
          });
        }
        if (!res.writableEnded) {
          res.end();
        }
      } catch (err) {
        if (!res.headersSent) {
          res.status(502).json({
            error: err instanceof Error ? err.message : 'Failed to stream file from Telegram.',
          });
        } else if (!res.writableEnded) {
          res.end();
        }
      }
      return;
    }

    // Direct single-chunk Telegram file_id download requires authentication
    const authUser = await verifyBearerToken(req.headers.authorization);
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required for direct Telegram file downloads.' });
      return;
    }

    if (!validateTelegramFileId(fileIdParam)) {
      res.status(400).json({ error: 'Invalid Telegram file_id.' });
      return;
    }

    const customToken = typeof req.headers['x-telegram-bot-token'] === 'string'
      ? req.headers['x-telegram-bot-token']
      : undefined;
    const customApiUrl = typeof req.headers['x-telegram-api-url'] === 'string'
      ? req.headers['x-telegram-api-url']
      : undefined;

    const botOnly = resolveTelegramBotOnly({
      botToken: customToken,
      apiBaseUrl: customApiUrl,
    });
    if (botOnly.ok === false) {
      res.status(400).json({ error: botOnly.error });
      return;
    }

    try {
      const { response } = await fetchTelegramFileStream(
        botOnly.baseUrl,
        botOnly.botToken,
        fileIdParam
      );
      const requestedName =
        typeof req.query.name === 'string' ? req.query.name : 'download.bin';
      const requestedMime =
        typeof req.query.mimeType === 'string'
          ? req.query.mimeType
          : 'application/octet-stream';
      const safeName = sanitizeContentDispositionFilename(requestedName);

      res.setHeader('Content-Type', requestedMime);
      res.setHeader(
        'Content-Disposition',
        `${isDownloadAttachment ? 'attachment' : 'inline'}; filename="${safeName}"`
      );
      const contentLen = response.headers.get('content-length');
      if (contentLen) {
        res.setHeader('Content-Length', contentLen);
      }

      const nodeStream = Readable.fromWeb(
        response.body as unknown as import('node:stream/web').ReadableStream<Uint8Array>
      );
      nodeStream.pipe(res);
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Telegram download failed.',
        });
      }
    }
  });

  app.post('/api/telegram/delete', requireAuth, async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      channelId?: string;
      messageIds?: number[];
      botToken?: string;
      apiBaseUrl?: string;
    };

    const creds = resolveTelegramCredentials({
      botToken: body.botToken,
      channelId: body.channelId,
      apiBaseUrl: body.apiBaseUrl,
    });
    if (creds.ok === false) {
      res.status(400).json({ error: creds.error });
      return;
    }

    if (!Array.isArray(body.messageIds) || body.messageIds.length === 0) {
      res.status(400).json({ error: 'messageIds array is required.' });
      return;
    }

    const results: Array<{ messageId: number; deleted: boolean; error?: string }> = [];
    for (const rawId of body.messageIds.slice(0, 200)) {
      const messageId = Number(rawId);
      if (!Number.isInteger(messageId) || messageId <= 0) {
        results.push({ messageId, deleted: false, error: 'Invalid messageId' });
        continue;
      }
      try {
        const tgRes = await telegramFetchWithRetry(
          `${creds.baseUrl}/bot${creds.botToken}/deleteMessage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: creds.channelId,
              message_id: messageId,
            }),
          }
        );
        const data = await parseTelegramJsonResponse<{ ok: boolean; description?: string }>(
          tgRes,
          'deleteMessage'
        );
        results.push({
          messageId,
          deleted: Boolean(data.ok),
          error: data.ok ? undefined : data.description,
        });
      } catch (err) {
        results.push({
          messageId,
          deleted: false,
          error: err instanceof Error ? err.message : 'Delete failed',
        });
      }
    }

    res.json({ ok: true, results });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Internal server error.';
    res.status(status).json({ ok: false, error: message });
  });

  const distDir = path.resolve(APP_ROOT, 'dist');
  const distIndex = path.join(distDir, 'index.html');

  if (!IS_PROD || !fs.existsSync(distIndex)) {
    import('vite').then(async ({ createServer: createViteServer }) => {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }).catch(() => {});
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(distIndex);
    });
  }

  if (process.env.VERCEL !== '1' && process.env.NODE_ENV !== 'test') {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Socializor Cloud server listening on http://0.0.0.0:${PORT}`);
    });
  }

  export default app;
