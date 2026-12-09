// server.ts
import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import { Readable } from "node:stream";

// server/telegramUtils.ts
import net from "node:net";
var DEFAULT_TELEGRAM_API = "https://api.telegram.org";
var BOT_TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{20,64}$/;
var CHANNEL_ID_REGEX = /^(-?\d{5,20}|@[A-Za-z0-9_]{5,32})$/;
var FILE_ID_REGEX = /^[A-Za-z0-9_-]{10,220}$/;
function isPrivateOrBlockedHost(hostname) {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (lower === "localhost" || lower === "metadata.google.internal" || lower.endsWith(".local") || lower.endsWith(".internal") || lower === "0.0.0.0" || lower === "::1") {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (ipVersion === 6) {
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe80")) return true;
    if (lower.startsWith("::ffff:")) {
      const mappedV4 = lower.slice(7);
      return isPrivateOrBlockedHost(mappedV4);
    }
    return false;
  }
  return false;
}
function resolveTelegramApiBase(customUrl, envDefaultUrl) {
  const trimmedCustom = typeof customUrl === "string" ? customUrl.trim() : "";
  const trimmedEnv = typeof envDefaultUrl === "string" ? envDefaultUrl.trim() : "";
  if (!trimmedCustom) {
    const fallback = trimmedEnv || DEFAULT_TELEGRAM_API;
    return { ok: true, baseUrl: fallback.replace(/\/+$/, "") };
  }
  let parsed;
  try {
    parsed = new URL(trimmedCustom);
  } catch {
    return { ok: false, error: "Invalid Telegram Bot API Server URL format." };
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return { ok: false, error: "Bot API URL must not include credentials, query strings, or fragments." };
  }
  if (trimmedEnv) {
    try {
      const envParsed = new URL(trimmedEnv);
      if (parsed.origin === envParsed.origin) {
        return { ok: true, baseUrl: parsed.origin };
      }
    } catch {
    }
  }
  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "Custom Telegram Bot API URLs must use HTTPS (set TELEGRAM_API_BASE_URL on the server for internal HTTP instances)."
    };
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return {
      ok: false,
      error: "Blocked private or loopback host in custom Bot API URL."
    };
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  return { ok: true, baseUrl: `${parsed.origin}${cleanPath}` };
}
function validateBotToken(token) {
  if (!token || typeof token !== "string") return false;
  return BOT_TOKEN_REGEX.test(token.trim());
}
function validateChannelId(channelId) {
  if (!channelId || typeof channelId !== "string") return false;
  return CHANNEL_ID_REGEX.test(channelId.trim());
}
function validateTelegramFileId(fileId) {
  if (!fileId || typeof fileId !== "string") return false;
  return FILE_ID_REGEX.test(fileId.trim());
}
function sanitizeContentDispositionFilename(name) {
  const cleaned = name.replace(/[\r\n"\\]/g, "_").replace(/[^\x20-\x7E]/g, "_").trim();
  return cleaned || "download.bin";
}
function formatChunkCaption(params) {
  const safeName = params.fileName.replace(/[\r\n]/g, " ").slice(0, 120);
  return `[Socializor] ${params.fileId} | part ${params.partIndex + 1}/${params.totalParts} | ${safeName}`;
}
function getRetryDelayMs(status, bodyRetryAfterSec, attempt = 0) {
  if (status === 429) {
    const sec = typeof bodyRetryAfterSec === "number" && bodyRetryAfterSec > 0 ? bodyRetryAfterSec : 2;
    return Math.min(sec * 1e3 + 400, 3e4);
  }
  if (status >= 500 && attempt < 2) {
    return (attempt + 1) * 800;
  }
  return null;
}
async function telegramFetchWithRetry(url, init, maxAttempts = 4) {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await fetch(url, init);
      if (response.status === 429) {
        let retryAfterSec = 2;
        try {
          const cloned = response.clone();
          const data = await cloned.json();
          if (data?.parameters?.retry_after) {
            retryAfterSec = data.parameters.retry_after;
          }
        } catch {
        }
        const delayMs = getRetryDelayMs(429, retryAfterSec, attempt);
        if (delayMs !== null && attempt < maxAttempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
      } else if (response.status >= 500 && attempt < maxAttempts - 1) {
        const delayMs = getRetryDelayMs(response.status, void 0, attempt);
        if (delayMs !== null) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 700));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Telegram API request failed after retries.");
}
async function parseTelegramJsonResponse(response, contextLabel) {
  const rawText = await response.text();
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`Telegram API (${contextLabel}) returned an empty response (HTTP ${response.status}).`);
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    const snippet = trimmed.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
    throw new Error(
      `Telegram API (${contextLabel}) returned a non-JSON response (HTTP ${response.status})${snippet ? `: "${snippet}"` : ""}. Verify your Bot API Server URL.`
    );
  }
}

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var IS_PROD = process.env.NODE_ENV === "production";
var APP_ROOT = path.dirname(fileURLToPath(import.meta.url));
function loadFirebaseWebConfig() {
  try {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, "utf8"));
    }
  } catch {
  }
  return {};
}
var firebaseWebConfig = loadFirebaseWebConfig();
var authCache = /* @__PURE__ */ new Map();
async function verifyBearerToken(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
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
  const isJwt = token.split(".").length === 3;
  try {
    if (isJwt && firebaseWebConfig.apiKey) {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebConfig.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: token })
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        const user = data.users?.[0];
        if (user?.localId) {
          const entry = {
            uid: user.localId,
            email: user.email || "",
            expiresAt: Date.now() + 5 * 60 * 1e3
          };
          if (authCache.size > 500) authCache.clear();
          authCache.set(token, entry);
          return entry;
        }
      }
    }
    const oauthResp = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`
    );
    if (oauthResp.ok) {
      const info = await oauthResp.json();
      if (info.sub) {
        const ttlSec = Math.min(Number(info.expires_in) || 300, 300);
        const entry = {
          uid: info.sub,
          email: info.email || "",
          expiresAt: Date.now() + ttlSec * 1e3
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
async function requireAuth(req, res, next) {
  const user = await verifyBearerToken(req.headers.authorization);
  if (!user) {
    res.status(401).json({
      error: "Authentication required. Please sign in with Google to access Telegram cloud storage."
    });
    return;
  }
  req.authUser = user;
  next();
}
var streamManifests = /* @__PURE__ */ new Map();
function pruneExpiredStreams() {
  const now = Date.now();
  for (const [id, manifest] of streamManifests.entries()) {
    if (manifest.expiresAt <= now) {
      streamManifests.delete(id);
    }
  }
}
var UPLOAD_SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
var MAX_ASSEMBLED_CHUNK_BYTES = 25 * 1024 * 1024;
var uploadPartSessions = /* @__PURE__ */ new Map();
function pruneExpiredUploadSessions() {
  const now = Date.now();
  for (const [id, session] of uploadPartSessions.entries()) {
    if (session.expiresAt <= now) {
      uploadPartSessions.delete(id);
      fs.promises.unlink(session.tempPath).catch(() => {
      });
    }
  }
}
function resolveTelegramCredentials(input) {
  const customToken = typeof input?.botToken === "string" ? input.botToken.trim() : "";
  const customChannel = typeof input?.channelId === "string" ? input.channelId.trim() : "";
  const customUrl = typeof input?.apiBaseUrl === "string" ? input.apiBaseUrl.trim() : "";
  const usingCustom = Boolean(customToken || customChannel);
  const botToken = customToken || (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const channelId = customChannel || (process.env.TELEGRAM_CHANNEL_ID || "").trim();
  if (!botToken) {
    return {
      ok: false,
      error: "No Telegram Bot Token configured. Set TELEGRAM_BOT_TOKEN on the server or provide one in Storage Settings."
    };
  }
  if (!validateBotToken(botToken)) {
    return { ok: false, error: "Invalid Telegram Bot Token format." };
  }
  if (!channelId) {
    return {
      ok: false,
      error: "No Telegram Channel ID configured. Set TELEGRAM_CHANNEL_ID on the server or provide one in Storage Settings."
    };
  }
  if (!validateChannelId(channelId)) {
    return {
      ok: false,
      error: "Invalid Telegram Channel ID format (expected numeric ID like -1001234567890 or @channelname)."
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
    source: usingCustom ? "custom" : "server-default"
  };
}
function resolveTelegramBotOnly(input) {
  const customToken = typeof input?.botToken === "string" ? input.botToken.trim() : "";
  const customUrl = typeof input?.apiBaseUrl === "string" ? input.apiBaseUrl.trim() : "";
  const botToken = customToken || (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!botToken || !validateBotToken(botToken)) {
    return { ok: false, error: "Valid Telegram Bot Token is required." };
  }
  const baseResolution = resolveTelegramApiBase(customUrl, process.env.TELEGRAM_API_BASE_URL);
  if (baseResolution.ok === false) {
    return { ok: false, error: baseResolution.error };
  }
  return { ok: true, botToken, baseUrl: baseResolution.baseUrl };
}
var uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024
    // 25 MB per chunk request (client slices into 18 MB chunks)
  }
});
async function fetchTelegramFileStream(baseUrl, botToken, telegramFileId) {
  const getFileRes = await telegramFetchWithRetry(
    `${baseUrl}/bot${botToken}/getFile?file_id=${encodeURIComponent(telegramFileId)}`,
    { method: "GET" }
  );
  const getFileJson = await parseTelegramJsonResponse(getFileRes, "getFile");
  if (!getFileRes.ok || !getFileJson.ok || !getFileJson.result?.file_path) {
    throw new Error(getFileJson.description || "Failed to resolve Telegram file path via getFile.");
  }
  const filePath = getFileJson.result.file_path;
  if (filePath.includes("..") || filePath.includes("://")) {
    throw new Error("Invalid Telegram file path.");
  }
  const fileRes = await telegramFetchWithRetry(`${baseUrl}/file/bot${botToken}/${filePath}`, {
    method: "GET"
  });
  if (!fileRes.ok || !fileRes.body) {
    throw new Error(`Telegram file download failed with status ${fileRes.status}.`);
  }
  return { response: fileRes, filePath };
}
var app = express();
app.use(express.json({ limit: "2mb" }));
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "socializor-cloud", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
});
app.get("/api/telegram/config-status", (_req, res) => {
  const hasToken = Boolean((process.env.TELEGRAM_BOT_TOKEN || "").trim());
  const hasChannel = Boolean((process.env.TELEGRAM_CHANNEL_ID || "").trim());
  const hasCustomServer = Boolean((process.env.TELEGRAM_API_BASE_URL || "").trim());
  res.json({
    serverDefaultConfigured: hasToken && hasChannel,
    hasServerToken: hasToken,
    hasServerChannel: hasChannel,
    hasCustomServer
  });
});
app.post("/api/telegram/test-connection", requireAuth, async (req, res) => {
  const body = req.body || {};
  const creds = resolveTelegramCredentials(body);
  if (creds.ok === false) {
    res.status(400).json({ ok: false, error: creds.error });
    return;
  }
  try {
    const meRes = await telegramFetchWithRetry(`${creds.baseUrl}/bot${creds.botToken}/getMe`, {
      method: "GET"
    });
    const meData = await parseTelegramJsonResponse(meRes, "getMe");
    if (!meRes.ok || !meData.ok || !meData.result) {
      res.status(400).json({
        ok: false,
        source: creds.source,
        error: meData.description || "Invalid Bot Token: Telegram getMe failed."
      });
      return;
    }
    const chatRes = await telegramFetchWithRetry(
      `${creds.baseUrl}/bot${creds.botToken}/getChat?chat_id=${encodeURIComponent(creds.channelId)}`,
      { method: "GET" }
    );
    const chatData = await parseTelegramJsonResponse(chatRes, "getChat");
    if (!chatRes.ok || !chatData.ok || !chatData.result) {
      res.status(400).json({
        ok: false,
        source: creds.source,
        botUsername: meData.result.username,
        error: chatData.description || "Unable to access target Channel. Ensure the Channel ID is correct and the bot is a member."
      });
      return;
    }
    const memberRes = await telegramFetchWithRetry(
      `${creds.baseUrl}/bot${creds.botToken}/getChatMember?chat_id=${encodeURIComponent(
        creds.channelId
      )}&user_id=${meData.result.id}`,
      { method: "GET" }
    );
    const memberData = await parseTelegramJsonResponse(memberRes, "getChatMember");
    const status = memberData.result?.status || "";
    const isAdmin = status === "administrator" || status === "creator";
    const canPostMessages = status === "creator" || isAdmin && (memberData.result?.can_post_messages ?? true);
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
        error: "Bot must be an Administrator in the channel with permission to post messages."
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
      canPostMessages: true
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : "Failed to connect to Telegram Bot API."
    });
  }
});
app.post(
  "/api/telegram/upload",
  requireAuth,
  uploadMiddleware.single("chunk"),
  async (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Missing file chunk payload." });
      return;
    }
    const body = req.body || {};
    const creds = resolveTelegramCredentials({
      botToken: body.botToken,
      channelId: body.channelId,
      apiBaseUrl: body.apiBaseUrl
    });
    if (creds.ok === false) {
      res.status(400).json({ error: creds.error });
      return;
    }
    const virtualFileId = (body.fileId || crypto.randomUUID()).trim();
    const originalName = (body.fileName || file.originalname || "file.bin").trim();
    const partIndex = Math.max(0, Number.parseInt(body.partIndex || "0", 10) || 0);
    const totalParts = Math.max(1, Number.parseInt(body.totalParts || "1", 10) || 1);
    const uploadFilename = totalParts > 1 ? `${originalName}.part${String(partIndex + 1).padStart(3, "0")}` : originalName;
    const caption = formatChunkCaption({
      fileId: virtualFileId,
      partIndex,
      totalParts,
      fileName: originalName
    });
    try {
      const form = new FormData();
      form.append("chat_id", creds.channelId);
      form.append("caption", caption);
      form.append("disable_notification", "true");
      const blob = new Blob([new Uint8Array(file.buffer)], {
        type: "application/octet-stream"
      });
      form.append("document", blob, uploadFilename);
      const tgRes = await telegramFetchWithRetry(
        `${creds.baseUrl}/bot${creds.botToken}/sendDocument`,
        {
          method: "POST",
          body: form
        }
      );
      const tgData = await parseTelegramJsonResponse(tgRes, "sendDocument");
      if (!tgRes.ok || !tgData.ok || !tgData.result?.document?.file_id) {
        res.status(502).json({
          error: tgData.description || "Telegram sendDocument rejected the file upload."
        });
        return;
      }
      res.json({
        ok: true,
        channelId: creds.channelId,
        partIndex,
        messageId: tgData.result.message_id,
        fileId: tgData.result.document.file_id,
        size: file.size
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Telegram upload error."
      });
    }
  }
);
app.post(
  "/api/telegram/upload-part",
  requireAuth,
  uploadMiddleware.single("slice"),
  async (req, res) => {
    pruneExpiredUploadSessions();
    const authUser = req.authUser;
    const sliceFile = req.file;
    if (!sliceFile) {
      res.status(400).json({ error: "Missing slice payload." });
      return;
    }
    const body = req.body || {};
    const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
    if (!UPLOAD_SESSION_ID_REGEX.test(sessionId)) {
      res.status(400).json({ error: "Invalid upload sessionId." });
      return;
    }
    const sliceIndex = Number.parseInt(body.sliceIndex || "", 10);
    const totalSlices = Number.parseInt(body.totalSlices || "", 10);
    if (!Number.isInteger(sliceIndex) || !Number.isInteger(totalSlices) || sliceIndex < 0 || totalSlices < 1 || sliceIndex >= totalSlices || totalSlices > 128) {
      res.status(400).json({ error: "Invalid slice index or count." });
      return;
    }
    let session = uploadPartSessions.get(sessionId);
    if (sliceIndex === 0) {
      if (session) {
        uploadPartSessions.delete(sessionId);
        await fs.promises.unlink(session.tempPath).catch(() => {
        });
      }
      if (uploadPartSessions.size > 200) {
        pruneExpiredUploadSessions();
      }
      const tempPath = path.join(
        os.tmpdir(),
        `socializor-part-${sessionId}-${crypto.randomUUID()}.bin`
      );
      session = {
        uid: authUser?.uid || "",
        tempPath,
        expectedSlices: totalSlices,
        receivedSlices: 0,
        bytesReceived: 0,
        expiresAt: Date.now() + 15 * 60 * 1e3
      };
      uploadPartSessions.set(sessionId, session);
    } else if (!session) {
      res.status(409).json({
        code: "UPLOAD_SESSION_MISSING",
        error: "Upload slice session expired or missing. Restarting chunk upload."
      });
      return;
    }
    if (session.uid !== (authUser?.uid || "")) {
      res.status(403).json({ error: "Forbidden upload session access." });
      return;
    }
    if (sliceIndex !== session.receivedSlices || totalSlices !== session.expectedSlices) {
      res.status(409).json({
        error: `Unexpected slice order (expected ${session.receivedSlices}, got ${sliceIndex}).`
      });
      return;
    }
    if (session.bytesReceived + sliceFile.size > MAX_ASSEMBLED_CHUNK_BYTES) {
      uploadPartSessions.delete(sessionId);
      await fs.promises.unlink(session.tempPath).catch(() => {
      });
      res.status(413).json({ error: "Assembled chunk exceeds 25 MB limit." });
      return;
    }
    await fs.promises.appendFile(session.tempPath, sliceFile.buffer);
    session.receivedSlices += 1;
    session.bytesReceived += sliceFile.size;
    session.expiresAt = Date.now() + 15 * 60 * 1e3;
    res.json({
      ok: true,
      sessionId,
      receivedSlices: session.receivedSlices,
      bytesReceived: session.bytesReceived
    });
  }
);
app.post("/api/telegram/upload-commit", requireAuth, async (req, res) => {
  pruneExpiredUploadSessions();
  const authUser = req.authUser;
  const body = req.body || {};
  const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  if (!UPLOAD_SESSION_ID_REGEX.test(sessionId)) {
    res.status(400).json({ error: "Invalid upload sessionId." });
    return;
  }
  const session = uploadPartSessions.get(sessionId);
  if (!session) {
    res.status(409).json({
      code: "UPLOAD_SESSION_MISSING",
      error: "Upload slice session expired or not found."
    });
    return;
  }
  if (session.uid !== (authUser?.uid || "")) {
    res.status(403).json({ error: "Forbidden upload session access." });
    return;
  }
  if (session.receivedSlices !== session.expectedSlices) {
    res.status(400).json({
      error: `Incomplete chunk slices (${session.receivedSlices}/${session.expectedSlices}).`
    });
    return;
  }
  const creds = resolveTelegramCredentials({
    botToken: body.botToken,
    channelId: body.channelId,
    apiBaseUrl: body.apiBaseUrl
  });
  if (creds.ok === false) {
    res.status(400).json({ error: creds.error });
    return;
  }
  uploadPartSessions.delete(sessionId);
  try {
    const assembledBuffer = await fs.promises.readFile(session.tempPath);
    const virtualFileId = (body.fileId || crypto.randomUUID()).trim();
    const originalName = (body.fileName || "file.bin").trim();
    const partIndex = Math.max(0, Number(body.partIndex) || 0);
    const totalParts = Math.max(1, Number(body.totalParts) || 1);
    const uploadFilename = totalParts > 1 ? `${originalName}.part${String(partIndex + 1).padStart(3, "0")}` : originalName;
    const caption = formatChunkCaption({
      fileId: virtualFileId,
      partIndex,
      totalParts,
      fileName: originalName
    });
    const form = new FormData();
    form.append("chat_id", creds.channelId);
    form.append("caption", caption);
    form.append("disable_notification", "true");
    const blob = new Blob([new Uint8Array(assembledBuffer)], {
      type: "application/octet-stream"
    });
    form.append("document", blob, uploadFilename);
    const tgRes = await telegramFetchWithRetry(
      `${creds.baseUrl}/bot${creds.botToken}/sendDocument`,
      {
        method: "POST",
        body: form
      }
    );
    const tgData = await parseTelegramJsonResponse(tgRes, "sendDocument");
    if (!tgRes.ok || !tgData.ok || !tgData.result?.document?.file_id) {
      res.status(502).json({
        error: tgData.description || "Telegram sendDocument rejected the file upload."
      });
      return;
    }
    res.json({
      ok: true,
      channelId: creds.channelId,
      partIndex,
      messageId: tgData.result.message_id,
      fileId: tgData.result.document.file_id,
      size: assembledBuffer.byteLength
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : "Telegram upload error."
    });
  } finally {
    await fs.promises.unlink(session.tempPath).catch(() => {
    });
  }
});
app.post("/api/telegram/prepare-stream", requireAuth, async (req, res) => {
  pruneExpiredStreams();
  const authUser = req.authUser;
  const body = req.body || {};
  const botOnly = resolveTelegramBotOnly({
    botToken: body.botToken,
    apiBaseUrl: body.apiBaseUrl
  });
  if (botOnly.ok === false) {
    res.status(400).json({ error: botOnly.error });
    return;
  }
  if (!Array.isArray(body.chunks) || body.chunks.length === 0 || body.chunks.length > 500) {
    res.status(400).json({ error: "Invalid chunk list." });
    return;
  }
  const sortedChunks = [...body.chunks].sort((a, b) => a.partIndex - b.partIndex);
  for (const chunk of sortedChunks) {
    if (!validateTelegramFileId(chunk.fileId)) {
      res.status(400).json({ error: "Invalid Telegram file_id in chunks." });
      return;
    }
  }
  const streamId = `stream_${crypto.randomUUID()}`;
  if (streamManifests.size > 300) {
    streamManifests.clear();
  }
  streamManifests.set(streamId, {
    uid: authUser?.uid || "",
    name: body.name || "file.bin",
    mimeType: body.mimeType || "application/octet-stream",
    chunks: sortedChunks,
    botToken: botOnly.botToken,
    baseUrl: botOnly.baseUrl,
    expiresAt: Date.now() + 15 * 60 * 1e3
  });
  res.json({
    ok: true,
    streamId,
    streamUrl: `/api/telegram/download/${streamId}`
  });
});
app.get("/api/telegram/download/:fileId", async (req, res) => {
  pruneExpiredStreams();
  const rawParam = req.params.fileId;
  const fileIdParam = Array.isArray(rawParam) ? rawParam[0] : rawParam;
  const isDownloadAttachment = req.query.download === "1";
  if (!fileIdParam) {
    res.status(400).json({ error: "Missing fileId." });
    return;
  }
  if (fileIdParam.startsWith("stream_")) {
    const manifest = streamManifests.get(fileIdParam);
    if (!manifest) {
      res.status(404).json({ error: "Stream session expired or not found. Please retry." });
      return;
    }
    const safeName = sanitizeContentDispositionFilename(manifest.name);
    const totalLength = manifest.chunks.reduce((sum, c) => sum + (Number(c.size) || 0), 0);
    res.setHeader("Content-Type", manifest.mimeType || "application/octet-stream");
    res.setHeader(
      "Content-Disposition",
      `${isDownloadAttachment ? "attachment" : "inline"}; filename="${safeName}"`
    );
    if (totalLength > 0) {
      res.setHeader("Content-Length", String(totalLength));
    }
    res.setHeader("Cache-Control", "private, no-store");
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
          response.body
        );
        await new Promise((resolve, reject) => {
          nodeStream.on("data", (dataChunk) => {
            if (!res.write(dataChunk)) {
              nodeStream.pause();
              res.once("drain", () => nodeStream.resume());
            }
          });
          nodeStream.on("end", resolve);
          nodeStream.on("error", reject);
          res.on("close", () => {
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
          error: err instanceof Error ? err.message : "Failed to stream file from Telegram."
        });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
    return;
  }
  const authUser = await verifyBearerToken(req.headers.authorization);
  if (!authUser) {
    res.status(401).json({ error: "Authentication required for direct Telegram file downloads." });
    return;
  }
  if (!validateTelegramFileId(fileIdParam)) {
    res.status(400).json({ error: "Invalid Telegram file_id." });
    return;
  }
  const customToken = typeof req.headers["x-telegram-bot-token"] === "string" ? req.headers["x-telegram-bot-token"] : void 0;
  const customApiUrl = typeof req.headers["x-telegram-api-url"] === "string" ? req.headers["x-telegram-api-url"] : void 0;
  const botOnly = resolveTelegramBotOnly({
    botToken: customToken,
    apiBaseUrl: customApiUrl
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
    const requestedName = typeof req.query.name === "string" ? req.query.name : "download.bin";
    const requestedMime = typeof req.query.mimeType === "string" ? req.query.mimeType : "application/octet-stream";
    const safeName = sanitizeContentDispositionFilename(requestedName);
    res.setHeader("Content-Type", requestedMime);
    res.setHeader(
      "Content-Disposition",
      `${isDownloadAttachment ? "attachment" : "inline"}; filename="${safeName}"`
    );
    const contentLen = response.headers.get("content-length");
    if (contentLen) {
      res.setHeader("Content-Length", contentLen);
    }
    const nodeStream = Readable.fromWeb(
      response.body
    );
    nodeStream.pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Telegram download failed."
      });
    }
  }
});
app.post("/api/telegram/delete", requireAuth, async (req, res) => {
  const body = req.body || {};
  const creds = resolveTelegramCredentials({
    botToken: body.botToken,
    channelId: body.channelId,
    apiBaseUrl: body.apiBaseUrl
  });
  if (creds.ok === false) {
    res.status(400).json({ error: creds.error });
    return;
  }
  if (!Array.isArray(body.messageIds) || body.messageIds.length === 0) {
    res.status(400).json({ error: "messageIds array is required." });
    return;
  }
  const results = [];
  for (const rawId of body.messageIds.slice(0, 200)) {
    const messageId = Number(rawId);
    if (!Number.isInteger(messageId) || messageId <= 0) {
      results.push({ messageId, deleted: false, error: "Invalid messageId" });
      continue;
    }
    try {
      const tgRes = await telegramFetchWithRetry(
        `${creds.baseUrl}/bot${creds.botToken}/deleteMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: creds.channelId,
            message_id: messageId
          })
        }
      );
      const data = await parseTelegramJsonResponse(
        tgRes,
        "deleteMessage"
      );
      results.push({
        messageId,
        deleted: Boolean(data.ok),
        error: data.ok ? void 0 : data.description
      });
    } catch (err) {
      results.push({
        messageId,
        deleted: false,
        error: err instanceof Error ? err.message : "Delete failed"
      });
    }
  }
  res.json({ ok: true, results });
});
app.use("/api", (_req, res) => {
  res.status(404).json({ ok: false, error: "API endpoint not found." });
});
app.use("/api", (err, _req, res, _next) => {
  const status = typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" ? err.status : 500;
  const message = err instanceof Error ? err.message : "Internal server error.";
  res.status(status).json({ ok: false, error: message });
});
var distDir = path.resolve(APP_ROOT, "dist");
var distIndex = path.join(distDir, "index.html");
if (!IS_PROD || !fs.existsSync(distIndex)) {
  import("vite").then(async ({ createServer: createViteServer }) => {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }).catch(() => {
  });
} else {
  app.use(express.static(distDir));
  app.get("*", (_req, res) => {
    res.sendFile(distIndex);
  });
}
if (process.env.VERCEL !== "1" && process.env.NODE_ENV !== "test") {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Socializor Cloud server listening on http://0.0.0.0:${PORT}`);
  });
}
var server_default = app;
export {
  server_default as default
};
