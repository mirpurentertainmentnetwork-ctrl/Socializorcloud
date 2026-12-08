import type { TelegramChunk, TelegramConnectionResult, TelegramSettings } from '../types/cloud';
import { CHUNK_SIZE_BYTES, computeFileChunkPlan } from '../utils/cloudLogic';
import { parseJsonResponse } from '../utils/httpJson';
import { getServerAuthToken } from './authService';

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const token = await getServerAuthToken();
  if (!token) {
    throw new Error('Authentication required. Please sign in with Google.');
  }
  return { Authorization: `Bearer ${token}` };
}

export async function fetchServerConfigStatus(): Promise<{
  serverDefaultConfigured: boolean;
  hasServerToken: boolean;
  hasServerChannel: boolean;
  hasCustomServer: boolean;
}> {
  try {
    const res = await fetch('/api/telegram/config-status');
    if (!res.ok) {
      return {
        serverDefaultConfigured: false,
        hasServerToken: false,
        hasServerChannel: false,
        hasCustomServer: false,
      };
    }
    return await parseJsonResponse(res, 'Telegram config status');
  } catch {
    return {
      serverDefaultConfigured: false,
      hasServerToken: false,
      hasServerChannel: false,
      hasCustomServer: false,
    };
  }
}

export async function testTelegramConnection(
  settings: TelegramSettings
): Promise<TelegramConnectionResult> {
  const headers = await buildAuthHeaders();
  const payload = settings.useCustomConfig
    ? {
        botToken: settings.botToken.trim(),
        channelId: settings.channelId.trim(),
        apiBaseUrl: settings.apiBaseUrl.trim(),
      }
    : {};

  const res = await fetch('/api/telegram/test-connection', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<TelegramConnectionResult>(res, 'Telegram connection check');
}

export interface ChunkUploadProgress {
  uploadedBytes: number;
  currentPart: number;
  totalParts: number;
  speedBps: number;
}

export async function uploadFileInChunksToTelegram(params: {
  file: File;
  virtualFileId: string;
  settings: TelegramSettings;
  signal?: AbortSignal;
  onProgress: (progress: ChunkUploadProgress) => void;
}): Promise<{ channelId: string; chunks: TelegramChunk[]; isChunked: boolean }> {
  const { file, virtualFileId, settings, signal, onProgress } = params;
  const plan = computeFileChunkPlan(file.size, CHUNK_SIZE_BYTES);
  const totalParts = plan.length;
  const chunks: TelegramChunk[] = [];
  let resolvedChannelId = '';
  let uploadedSoFar = 0;
  const startedAt = Date.now();

  for (const sliceSpec of plan) {
    if (signal?.aborted) {
      throw new DOMException('Upload cancelled', 'AbortError');
    }

    const headers = await buildAuthHeaders();
    const sliceBlob = file.slice(sliceSpec.start, sliceSpec.end);
    const form = new FormData();
    form.append('chunk', sliceBlob, file.name);
    form.append('fileId', virtualFileId);
    form.append('fileName', file.name);
    form.append('partIndex', String(sliceSpec.partIndex));
    form.append('totalParts', String(totalParts));

    if (settings.useCustomConfig) {
      if (settings.botToken.trim()) form.append('botToken', settings.botToken.trim());
      if (settings.channelId.trim()) form.append('channelId', settings.channelId.trim());
      if (settings.apiBaseUrl.trim()) form.append('apiBaseUrl', settings.apiBaseUrl.trim());
    }

    const res = await fetch('/api/telegram/upload', {
      method: 'POST',
      headers,
      body: form,
      signal,
    });

    const data = await parseJsonResponse<{
      ok?: boolean;
      error?: string;
      channelId?: string;
      partIndex?: number;
      messageId?: number;
      fileId?: string;
      size?: number;
    }>(res, `Chunk ${sliceSpec.partIndex + 1}/${totalParts} upload`);

    if (!res.ok || !data.ok || !data.fileId || !data.messageId) {
      throw new Error(data.error || `Chunk ${sliceSpec.partIndex + 1}/${totalParts} upload failed.`);
    }

    resolvedChannelId = data.channelId || resolvedChannelId;
    chunks.push({
      partIndex: sliceSpec.partIndex,
      messageId: data.messageId,
      fileId: data.fileId,
      size: data.size ?? sliceSpec.size,
    });

    uploadedSoFar += sliceSpec.size;
    const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
    onProgress({
      uploadedBytes: uploadedSoFar,
      currentPart: sliceSpec.partIndex + 1,
      totalParts,
      speedBps: uploadedSoFar / elapsedSec,
    });
  }

  return {
    channelId: resolvedChannelId,
    chunks,
    isChunked: totalParts > 1,
  };
}

export async function prepareTelegramStreamUrl(params: {
  name: string;
  mimeType: string;
  chunks: TelegramChunk[];
  settings: TelegramSettings;
  asDownload?: boolean;
}): Promise<string> {
  const headers = await buildAuthHeaders();
  const res = await fetch('/api/telegram/prepare-stream', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: params.name,
      mimeType: params.mimeType,
      chunks: params.chunks,
      botToken: params.settings.useCustomConfig ? params.settings.botToken.trim() : undefined,
      apiBaseUrl: params.settings.useCustomConfig ? params.settings.apiBaseUrl.trim() : undefined,
    }),
  });

  const data = await parseJsonResponse<{ ok?: boolean; streamUrl?: string; error?: string }>(
    res,
    'Prepare stream'
  );
  if (!res.ok || !data.ok || !data.streamUrl) {
    throw new Error(data.error || 'Failed to prepare Telegram stream URL.');
  }

  return params.asDownload ? `${data.streamUrl}?download=1` : data.streamUrl;
}

export async function deleteTelegramMessages(params: {
  channelId: string;
  messageIds: number[];
  settings: TelegramSettings;
}): Promise<void> {
  if (params.messageIds.length === 0) return;
  const headers = await buildAuthHeaders();
  const res = await fetch('/api/telegram/delete', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      channelId: params.channelId,
      messageIds: params.messageIds,
      botToken: params.settings.useCustomConfig ? params.settings.botToken.trim() : undefined,
      apiBaseUrl: params.settings.useCustomConfig ? params.settings.apiBaseUrl.trim() : undefined,
    }),
  });

  if (!res.ok) {
    const data = await parseJsonResponse<{ error?: string }>(res, 'Delete Telegram messages');
    throw new Error(data.error || 'Failed to delete Telegram messages.');
  }
}
