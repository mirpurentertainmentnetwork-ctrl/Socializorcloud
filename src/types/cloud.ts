export interface TelegramChunk {
  partIndex: number;
  messageId: number;
  fileId: string;
  size: number;
}

export interface CloudFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
  isStarred: boolean;
  isTrashed: boolean;
}

export interface CloudFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
  isStarred: boolean;
  isTrashed: boolean;
  telegramChannelId: string;
  chunks: TelegramChunk[];
  isChunked: boolean;
  /** Optional demo-only content key when exploring local demo workspace */
  demoPayloadKey?: string;
}

export interface SocializorIndex {
  version: number;
  updatedAt: string;
  folders: CloudFolder[];
  files: CloudFile[];
}

export interface TelegramSettings {
  useCustomConfig: boolean;
  botToken: string;
  channelId: string;
  apiBaseUrl: string;
}

export interface TelegramConnectionResult {
  ok: boolean;
  source: 'custom' | 'server-default';
  botUsername?: string;
  botName?: string;
  chatTitle?: string;
  chatId?: string;
  chatType?: string;
  isAdmin?: boolean;
  canPostMessages?: boolean;
  error?: string;
}

export type SortField = 'name' | 'updatedAt' | 'size' | 'type';
export type SortDirection = 'asc' | 'desc';
export type ViewMode = 'list' | 'grid';
export type NavSection = 'my-cloud' | 'recent' | 'starred' | 'trash';
export type CategoryFilter = 'all' | 'images' | 'videos' | 'audio' | 'documents' | 'archives';

export interface UploadTask {
  id: string;
  fileName: string;
  mimeType: string;
  totalSize: number;
  uploadedBytes: number;
  currentPart: number;
  totalParts: number;
  speedBps: number;
  status: 'queued' | 'uploading' | 'syncing' | 'completed' | 'failed' | 'cancelled';
  error?: string;
  parentId: string | null;
  fileRef?: File;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}

export interface RemoteLiveUploadTask {
  id: string;
  userId: string;
  fileName: string;
  fileSize: number;
  uploadedBytes: number;
  currentPart: number;
  totalParts: number;
  speedBps: number;
  status: 'queued' | 'uploading' | 'completed' | 'failed' | 'cancelled';
  deviceName: string;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
  isRemote?: boolean;
}

export interface CloudIndexSyncSignal {
  userId: string;
  version: number;
  filesCount: number;
  totalBytes: number;
  lastAction: string;
  updatedByDevice: string;
  updatedAt: string;
}

