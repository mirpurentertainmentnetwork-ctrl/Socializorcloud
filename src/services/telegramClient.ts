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

async function verifyBackendHealth(): Promise<boolean> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return false;
    const data = await parseJsonResponse<{ ok?: boolean }>(res, 'Backend health');
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

async function assertBackendAliveOn404(res: Response): Promise<void> {
  if (res.status !== 404) return;
  const backendAlive = await verifyBackendHealth();
  if (!backendAlive) {
    throw new Error(
      'Backend API service (/api) is not reachable at this URL (HTTP 404). Make sure the Node/Express server is running instead of static-only hosting.'
    );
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
  await assertBackendAliveOn404(res);
  return parseJsonResponse<TelegramConnectionResult>(res, 'Telegram connection check');
}

export interface ChunkUploadProgress {
  uploadedBytes: number;
  currentPart: number;
  totalParts: number;
  speedBps: number;
}

const HTTP_UPLOAD_SLICE_BYTES = 4 * 1024 * 1024; // 4 MB per HTTP request
const FALLBACK_UPLOAD_SLICE_BYTES = 1 * 1024 * 1024; // 1 MB fallback for strict proxies

async function uploadSingleDirectChunk(params: {
  file: File;
  sliceBlob: Blob;
  virtualFileId: string;
  partIndex: number;
  totalParts: number;
  settings: TelegramSettings;
  signal?: AbortSignal;
}): Promise<{ channelId?: string; messageId: number; fileId: string; size: number }> {
  const { file, sliceBlob, virtualFileId, partIndex, totalParts, settings, signal } = params;
  const headers = await buildAuthHeaders();
  const form = new FormData();
  form.append('chunk', sliceBlob, file.name);
  form.append('fileId', virtualFileId);
  form.append('fileName', file.name);
  form.append('partIndex', String(partIndex));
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

  await assertBackendAliveOn404(res);

  const data = await parseJsonResponse<{
    ok?: boolean;
    error?: string;
    channelId?: string;
    partIndex?: number;
    messageId?: number;
    fileId?: string;
    size?: number;
  }>(res, `Chunk ${partIndex + 1}/${totalParts} upload`);

  if (!res.ok || !data.ok || !data.fileId || !data.messageId) {
    throw new Error(data.error || `Chunk ${partIndex + 1}/${totalParts} upload failed.`);
  }

  return {
    channelId: data.channelId,
    messageId: data.messageId,
    fileId: data.fileId,
    size: data.size ?? sliceBlob.size,
  };
}

class SliceSizeLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SliceSizeLimitError';
  }
}

async function uploadChunkViaSlices(params: {
  file: File;
  chunkBlob: Blob;
  sliceBytes: number;
  virtualFileId: string;
  partIndex: number;
  totalParts: number;
  chunkStartBytes: number;
  totalFileSize: number;
  startedAt: number;
  settings: TelegramSettings;
  signal?: AbortSignal;
  onProgress: (progress: ChunkUploadProgress) => void;
}): Promise<{ channelId?: string; messageId: number; fileId: string; size: number }> {
  const {
    file,
    chunkBlob,
    sliceBytes,
    virtualFileId,
    partIndex,
    totalParts,
    chunkStartBytes,
    totalFileSize,
    startedAt,
    settings,
    signal,
    onProgress,
  } = params;

  const httpPlan = computeFileChunkPlan(chunkBlob.size, sliceBytes);
  const sessionId = `u_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;

  for (const subSlice of httpPlan) {
    if (signal?.aborted) {
      throw new DOMException('Upload cancelled', 'AbortError');
    }
    const headers = await buildAuthHeaders();
    const subBlob = chunkBlob.slice(subSlice.start, subSlice.end);
    const form = new FormData();
    form.append('slice', subBlob, `${file.name}.slice`);
    form.append('sessionId', sessionId);
    form.append('sliceIndex', String(subSlice.partIndex));
    form.append('totalSlices', String(httpPlan.length));

    const partRes = await fetch('/api/telegram/upload-part', {
      method: 'POST',
      headers,
      body: form,
      signal,
    });

    await assertBackendAliveOn404(partRes);

    if ((partRes.status === 404 || partRes.status === 413) && sliceBytes > FALLBACK_UPLOAD_SLICE_BYTES) {
      throw new SliceSizeLimitError(`HTTP ${partRes.status} at ${sliceBytes} bytes`);
    }

    const partData = await parseJsonResponse<{ ok?: boolean; error?: string; code?: string }>(
      partRes,
      `Chunk ${partIndex + 1}/${totalParts} upload`
    );

    if (!partRes.ok || !partData.ok) {
      if (partData.code === 'UPLOAD_SESSION_MISSING') {
        return uploadSingleDirectChunk({
          file,
          sliceBlob: chunkBlob,
          virtualFileId,
          partIndex,
          totalParts,
          settings,
          signal,
        });
      }
      throw new Error(
        partData.error || `Chunk ${partIndex + 1}/${totalParts} slice upload failed.`
      );
    }

    const uploadedSoFar = chunkStartBytes + subSlice.end;
    const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
    onProgress({
      uploadedBytes: Math.min(uploadedSoFar, totalFileSize),
      currentPart: partIndex + 1,
      totalParts,
      speedBps: uploadedSoFar / elapsedSec,
    });
  }

  const commitHeaders = await buildAuthHeaders();
  const commitRes = await fetch('/api/telegram/upload-commit', {
    method: 'POST',
    headers: {
      ...commitHeaders,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sessionId,
      fileId: virtualFileId,
      fileName: file.name,
      partIndex,
      totalParts,
      botToken: settings.useCustomConfig ? settings.botToken.trim() : undefined,
      channelId: settings.useCustomConfig ? settings.channelId.trim() : undefined,
      apiBaseUrl: settings.useCustomConfig ? settings.apiBaseUrl.trim() : undefined,
    }),
    signal,
  });

  await assertBackendAliveOn404(commitRes);

  const commitData = await parseJsonResponse<{
    ok?: boolean;
    error?: string;
    code?: string;
    channelId?: string;
    messageId?: number;
    fileId?: string;
    size?: number;
  }>(commitRes, `Chunk ${partIndex + 1}/${totalParts} commit`);

  if (!commitRes.ok || !commitData.ok || !commitData.fileId || !commitData.messageId) {
    if (commitData.code === 'UPLOAD_SESSION_MISSING') {
      return uploadSingleDirectChunk({
        file,
        sliceBlob: chunkBlob,
        virtualFileId,
        partIndex,
        totalParts,
        settings,
        signal,
      });
    }
    throw new Error(
      commitData.error || `Chunk ${partIndex + 1}/${totalParts} upload failed.`
    );
  }

  return {
    channelId: commitData.channelId,
    messageId: commitData.messageId,
    fileId: commitData.fileId,
    size: commitData.size ?? chunkBlob.size,
  };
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

    const chunkStartBytes = uploadedSoFar;
    const chunkBlob = file.slice(sliceSpec.start, sliceSpec.end);
    let result: { channelId?: string; messageId: number; fileId: string; size: number };

    if (chunkBlob.size <= HTTP_UPLOAD_SLICE_BYTES) {
      result = await uploadSingleDirectChunk({
        file,
        sliceBlob: chunkBlob,
        virtualFileId,
        partIndex: sliceSpec.partIndex,
        totalParts,
        settings,
        signal,
      });
    } else {
      try {
        result = await uploadChunkViaSlices({
          file,
          chunkBlob,
          sliceBytes: HTTP_UPLOAD_SLICE_BYTES,
          virtualFileId,
          partIndex: sliceSpec.partIndex,
          totalParts,
          chunkStartBytes,
          totalFileSize: file.size,
          startedAt,
          settings,
          signal,
          onProgress,
        });
      } catch (err) {
        if (err instanceof SliceSizeLimitError) {
          result = await uploadChunkViaSlices({
            file,
            chunkBlob,
            sliceBytes: FALLBACK_UPLOAD_SLICE_BYTES,
            virtualFileId,
            partIndex: sliceSpec.partIndex,
            totalParts,
            chunkStartBytes,
            totalFileSize: file.size,
            startedAt,
            settings,
            signal,
            onProgress,
          });
        } else {
          throw err;
        }
      }
    }

    resolvedChannelId = result.channelId || resolvedChannelId;
    chunks.push({
      partIndex: sliceSpec.partIndex,
      messageId: result.messageId,
      fileId: result.fileId,
      size: result.size,
    });

    uploadedSoFar = chunkStartBytes + sliceSpec.size;
    const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
    onProgress({
      uploadedBytes: Math.min(uploadedSoFar, file.size),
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

  await assertBackendAliveOn404(res);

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

  await assertBackendAliveOn404(res);

  if (!res.ok) {
    const data = await parseJsonResponse<{ error?: string }>(res, 'Delete Telegram messages');
    throw new Error(data.error || 'Failed to delete Telegram messages.');
  }
}
