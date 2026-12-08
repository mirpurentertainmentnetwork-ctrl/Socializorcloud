import net from 'node:net';

const DEFAULT_TELEGRAM_API = 'https://api.telegram.org';
const BOT_TOKEN_REGEX = /^\d{5,15}:[A-Za-z0-9_-]{20,64}$/;
const CHANNEL_ID_REGEX = /^(-?\d{5,20}|@[A-Za-z0-9_]{5,32})$/;
const FILE_ID_REGEX = /^[A-Za-z0-9_-]{10,220}$/;

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    lower === 'localhost' ||
    lower === 'metadata.google.internal' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === '0.0.0.0' ||
    lower === '::1'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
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
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local
    if (lower.startsWith('fe80')) return true; // link-local
    if (lower.startsWith('::ffff:')) {
      const mappedV4 = lower.slice(7);
      return isPrivateOrBlockedHost(mappedV4);
    }
    return false;
  }

  return false;
}

export function resolveTelegramApiBase(
  customUrl?: string | null,
  envDefaultUrl?: string | null
): { ok: true; baseUrl: string } | { ok: false; error: string } {
  const trimmedCustom = typeof customUrl === 'string' ? customUrl.trim() : '';
  const trimmedEnv = typeof envDefaultUrl === 'string' ? envDefaultUrl.trim() : '';

  if (!trimmedCustom) {
    const fallback = trimmedEnv || DEFAULT_TELEGRAM_API;
    return { ok: true, baseUrl: fallback.replace(/\/+$/, '') };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedCustom);
  } catch {
    return { ok: false, error: 'Invalid Telegram Bot API Server URL format.' };
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return { ok: false, error: 'Bot API URL must not include credentials, query strings, or fragments.' };
  }

  // Allow matching the exact admin-configured env origin if set
  if (trimmedEnv) {
    try {
      const envParsed = new URL(trimmedEnv);
      if (parsed.origin === envParsed.origin) {
        return { ok: true, baseUrl: parsed.origin };
      }
    } catch {
      // ignore invalid env URL
    }
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Custom Telegram Bot API URLs must use HTTPS (set TELEGRAM_API_BASE_URL on the server for internal HTTP instances).',
    };
  }

  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return {
      ok: false,
      error: 'Blocked private or loopback host in custom Bot API URL.',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return { ok: true, baseUrl: `${parsed.origin}${cleanPath}` };
}

export function validateBotToken(token?: string | null): boolean {
  if (!token || typeof token !== 'string') return false;
  return BOT_TOKEN_REGEX.test(token.trim());
}

export function validateChannelId(channelId?: string | null): boolean {
  if (!channelId || typeof channelId !== 'string') return false;
  return CHANNEL_ID_REGEX.test(channelId.trim());
}

export function validateTelegramFileId(fileId?: string | null): boolean {
  if (!fileId || typeof fileId !== 'string') return false;
  return FILE_ID_REGEX.test(fileId.trim());
}

export function sanitizeContentDispositionFilename(name: string): string {
  const cleaned = name
    .replace(/[\r\n"\\]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_')
    .trim();
  return cleaned || 'download.bin';
}

export function formatChunkCaption(params: {
  fileId: string;
  partIndex: number;
  totalParts: number;
  fileName: string;
}): string {
  const safeName = params.fileName.replace(/[\r\n]/g, ' ').slice(0, 120);
  return `[Socializor] ${params.fileId} | part ${params.partIndex + 1}/${params.totalParts} | ${safeName}`;
}

export function getRetryDelayMs(status: number, bodyRetryAfterSec?: number, attempt = 0): number | null {
  if (status === 429) {
    const sec = typeof bodyRetryAfterSec === 'number' && bodyRetryAfterSec > 0 ? bodyRetryAfterSec : 2;
    return Math.min(sec * 1000 + 400, 30_000);
  }
  if (status >= 500 && attempt < 2) {
    return (attempt + 1) * 800;
  }
  return null;
}

export async function telegramFetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 4
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await fetch(url, init);
      if (response.status === 429) {
        let retryAfterSec = 2;
        try {
          const cloned = response.clone();
          const data = (await cloned.json()) as { parameters?: { retry_after?: number } };
          if (data?.parameters?.retry_after) {
            retryAfterSec = data.parameters.retry_after;
          }
        } catch {
          // ignore json parse error
        }
        const delayMs = getRetryDelayMs(429, retryAfterSec, attempt);
        if (delayMs !== null && attempt < maxAttempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
      } else if (response.status >= 500 && attempt < maxAttempts - 1) {
        const delayMs = getRetryDelayMs(response.status, undefined, attempt);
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
  throw lastError instanceof Error ? lastError : new Error('Telegram API request failed after retries.');
}

export async function parseTelegramJsonResponse<T>(
  response: Response,
  contextLabel: string
): Promise<T> {
  const rawText = await response.text();
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(`Telegram API (${contextLabel}) returned an empty response (HTTP ${response.status}).`);
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const snippet = trimmed
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
    throw new Error(
      `Telegram API (${contextLabel}) returned a non-JSON response (HTTP ${response.status})${
        snippet ? `: "${snippet}"` : ''
      }. Verify your Bot API Server URL.`
    );
  }
}

