import type {
  CategoryFilter,
  CloudFile,
  CloudFolder,
  NavSection,
  SocializorIndex,
  SortDirection,
  SortField,
} from '../types/cloud';

export const CHUNK_SIZE_BYTES = 18 * 1024 * 1024; // 18 MB safe chunk threshold for Telegram public Bot API

export interface ChunkSliceSpec {
  partIndex: number;
  start: number;
  end: number;
  size: number;
}

export function computeFileChunkPlan(
  totalSize: number,
  chunkSize: number = CHUNK_SIZE_BYTES
): ChunkSliceSpec[] {
  if (totalSize <= 0) {
    return [{ partIndex: 0, start: 0, end: 0, size: 0 }];
  }
  const safeChunkSize = Math.max(1024, chunkSize);
  const slices: ChunkSliceSpec[] = [];
  let start = 0;
  let partIndex = 0;
  while (start < totalSize) {
    const end = Math.min(start + safeChunkSize, totalSize);
    slices.push({
      partIndex,
      start,
      end,
      size: end - start,
    });
    start = end;
    partIndex++;
  }
  return slices;
}

export function categorizeMimeType(
  mimeType: string,
  fileName: string
): Exclude<CategoryFilter, 'all'> {
  const mime = (mimeType || '').toLowerCase();
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : '';

  if (
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif', 'heic'].includes(ext)
  ) {
    return 'images';
  }
  if (
    mime.startsWith('video/') ||
    ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'flv'].includes(ext)
  ) {
    return 'videos';
  }
  if (
    mime.startsWith('audio/') ||
    ['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'opus'].includes(ext)
  ) {
    return 'audio';
  }
  if (
    mime.includes('pdf') ||
    mime.startsWith('text/') ||
    mime.includes('json') ||
    mime.includes('xml') ||
    mime.includes('word') ||
    mime.includes('document') ||
    mime.includes('spreadsheet') ||
    mime.includes('presentation') ||
    [
      'pdf',
      'doc',
      'docx',
      'xls',
      'xlsx',
      'ppt',
      'pptx',
      'txt',
      'md',
      'csv',
      'json',
      'ts',
      'tsx',
      'js',
      'jsx',
      'py',
      'html',
      'css',
      'yml',
      'yaml',
      'log',
    ].includes(ext)
  ) {
    return 'documents';
  }
  return 'archives';
}

export function getShortTypeLabel(mimeType: string, fileName: string): string {
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toUpperCase() : '';
  if (ext && ext.length <= 6) return `${ext} file`;
  if (mimeType) {
    const sub = mimeType.split('/').pop()?.toUpperCase();
    if (sub && sub.length <= 10) return sub;
  }
  return 'Binary file';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value >= 10 || idx === 0 ? value.toFixed(idx === 0 ? 0 : 1) : value.toFixed(2)} ${units[idx]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 KB/s';
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatRelativeDate(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getBreadcrumbPath(
  folders: CloudFolder[],
  currentFolderId: string | null
): CloudFolder[] {
  if (!currentFolderId) return [];
  const byId = new Map<string, CloudFolder>();
  for (const f of folders) {
    byId.set(f.id, f);
  }
  const chain: CloudFolder[] = [];
  const visited = new Set<string>();
  let cursor: string | null = currentFolderId;
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const folder = byId.get(cursor);
    if (!folder) break;
    chain.unshift(folder);
    cursor = folder.parentId;
  }
  return chain;
}

export function collectDescendantFolderIds(
  folders: CloudFolder[],
  rootFolderId: string
): Set<string> {
  const result = new Set<string>([rootFolderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const folder of folders) {
      if (folder.parentId && result.has(folder.parentId) && !result.has(folder.id)) {
        result.add(folder.id);
        changed = true;
      }
    }
  }
  return result;
}

export function canMoveFolder(
  folders: CloudFolder[],
  folderId: string,
  targetParentId: string | null
): boolean {
  if (targetParentId === null) return true;
  if (folderId === targetParentId) return false;
  const descendants = collectDescendantFolderIds(folders, folderId);
  return !descendants.has(targetParentId);
}

export interface FilterSortOptions {
  section: NavSection;
  category: CategoryFilter;
  currentFolderId: string | null;
  searchQuery: string;
  sortField: SortField;
  sortDirection: SortDirection;
}

export function filterAndSortItems(
  folders: CloudFolder[],
  files: CloudFile[],
  options: FilterSortOptions
): { folders: CloudFolder[]; files: CloudFile[] } {
  const query = options.searchQuery.trim().toLowerCase();
  const isSearching = query.length > 0;

  let filteredFolders: CloudFolder[] = [];
  let filteredFiles: CloudFile[] = [];

  if (options.section === 'trash') {
    // In Trash, show top-level trashed items (or items whose parent isn't trashed)
    const trashedFolderIds = new Set(folders.filter((f) => f.isTrashed).map((f) => f.id));
    filteredFolders = folders.filter(
      (f) => f.isTrashed && (!f.parentId || !trashedFolderIds.has(f.parentId))
    );
    filteredFiles = files.filter(
      (f) => f.isTrashed && (!f.parentId || !trashedFolderIds.has(f.parentId))
    );
  } else if (options.category !== 'all') {
    filteredFolders = [];
    filteredFiles = files.filter(
      (f) => !f.isTrashed && categorizeMimeType(f.mimeType, f.name) === options.category
    );
  } else if (options.section === 'starred') {
    filteredFolders = folders.filter((f) => !f.isTrashed && f.isStarred);
    filteredFiles = files.filter((f) => !f.isTrashed && f.isStarred);
  } else if (options.section === 'recent') {
    filteredFolders = [];
    filteredFiles = [...files]
      .filter((f) => !f.isTrashed)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 50);
  } else if (isSearching) {
    // Global search inside non-trashed My Cloud items
    filteredFolders = folders.filter((f) => !f.isTrashed);
    filteredFiles = files.filter((f) => !f.isTrashed);
  } else {
    filteredFolders = folders.filter(
      (f) => !f.isTrashed && f.parentId === options.currentFolderId
    );
    filteredFiles = files.filter(
      (f) => !f.isTrashed && f.parentId === options.currentFolderId
    );
  }

  if (isSearching) {
    filteredFolders = filteredFolders.filter((f) => f.name.toLowerCase().includes(query));
    filteredFiles = filteredFiles.filter((f) => {
      const typeLabel = getShortTypeLabel(f.mimeType, f.name).toLowerCase();
      const category = categorizeMimeType(f.mimeType, f.name);
      return (
        f.name.toLowerCase().includes(query) ||
        f.mimeType.toLowerCase().includes(query) ||
        typeLabel.includes(query) ||
        category.includes(query)
      );
    });
  }

  const dir = options.sortDirection === 'asc' ? 1 : -1;

  const sortedFolders = [...filteredFolders].sort((a, b) => {
    switch (options.sortField) {
      case 'updatedAt':
        return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dir;
      case 'size':
      case 'type':
      case 'name':
      default:
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * dir;
    }
  });

  const sortedFiles = [...filteredFiles].sort((a, b) => {
    if (options.section === 'recent' && options.sortField === 'updatedAt') {
      return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dir;
    }
    switch (options.sortField) {
      case 'updatedAt':
        return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dir;
      case 'size':
        return (a.size - b.size) * dir;
      case 'type': {
        const typeA = getShortTypeLabel(a.mimeType, a.name);
        const typeB = getShortTypeLabel(b.mimeType, b.name);
        const cmp = typeA.localeCompare(typeB);
        return (cmp !== 0 ? cmp : a.name.localeCompare(b.name)) * dir;
      }
      case 'name':
      default:
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * dir;
    }
  });

  return { folders: sortedFolders, files: sortedFiles };
}

export function calculateTotalBytesUsed(files: CloudFile[]): number {
  return files.reduce((sum, f) => sum + (Number.isFinite(f.size) ? f.size : 0), 0);
}

export function createEmptyIndex(): SocializorIndex {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    folders: [],
    files: [],
  };
}

export function validateAndNormalizeIndex(raw: unknown): SocializorIndex {
  if (!raw || typeof raw !== 'object') {
    return createEmptyIndex();
  }
  const obj = raw as Partial<SocializorIndex>;
  const folders = Array.isArray(obj.folders)
    ? obj.folders.filter(
        (f): f is CloudFolder =>
          Boolean(f && typeof f.id === 'string' && typeof f.name === 'string')
      )
    : [];
  const files = Array.isArray(obj.files)
    ? obj.files.filter(
        (f): f is CloudFile =>
          Boolean(f && typeof f.id === 'string' && typeof f.name === 'string')
      )
    : [];
  return {
    version: typeof obj.version === 'number' ? obj.version : 1,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    folders,
    files,
  };
}

export function isPreviewableType(mimeType: string, fileName: string):
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'text'
  | 'binary' {
  const mime = (mimeType || '').toLowerCase();
  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : '';

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext)) {
    return 'audio';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    [
      'txt',
      'md',
      'json',
      'ts',
      'tsx',
      'js',
      'jsx',
      'css',
      'html',
      'xml',
      'csv',
      'yml',
      'yaml',
      'log',
      'py',
      'sh',
      'env',
      'sql',
    ].includes(ext)
  ) {
    return 'text';
  }
  return 'binary';
}
