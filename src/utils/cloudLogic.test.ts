import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_SIZE_BYTES,
  canMoveFolder,
  categorizeMimeType,
  collectDescendantFolderIds,
  computeFileChunkPlan,
  filterAndSortItems,
  formatBytes,
  getBreadcrumbPath,
  isPreviewableType,
  validateAndNormalizeIndex,
} from './cloudLogic';
import type { CloudFile, CloudFolder } from '../types/cloud';

test('computeFileChunkPlan splits files larger than 18 MB sequentially', () => {
  const small = computeFileChunkPlan(5 * 1024 * 1024, CHUNK_SIZE_BYTES);
  assert.equal(small.length, 1);
  assert.equal(small[0].size, 5 * 1024 * 1024);

  const exactPlusOne = CHUNK_SIZE_BYTES * 2 + 1024;
  const multi = computeFileChunkPlan(exactPlusOne, CHUNK_SIZE_BYTES);
  assert.equal(multi.length, 3);
  assert.equal(multi[0].partIndex, 0);
  assert.equal(multi[0].size, CHUNK_SIZE_BYTES);
  assert.equal(multi[1].size, CHUNK_SIZE_BYTES);
  assert.equal(multi[2].size, 1024);
  assert.equal(
    multi.reduce((acc, c) => acc + c.size, 0),
    exactPlusOne
  );
});

test('categorizeMimeType and isPreviewableType classify extensions accurately', () => {
  assert.equal(categorizeMimeType('image/png', 'photo.png'), 'images');
  assert.equal(categorizeMimeType('application/octet-stream', 'movie.mkv'), 'videos');
  assert.equal(categorizeMimeType('audio/mpeg', 'track.mp3'), 'audio');
  assert.equal(categorizeMimeType('application/pdf', 'invoice.pdf'), 'documents');
  assert.equal(categorizeMimeType('application/zip', 'archive.zip'), 'archives');

  assert.equal(isPreviewableType('text/markdown', 'README.md'), 'text');
  assert.equal(isPreviewableType('application/pdf', 'doc.pdf'), 'pdf');
  assert.equal(isPreviewableType('application/vnd.android.package-archive', 'app.apk'), 'binary');
});

test('getBreadcrumbPath and canMoveFolder handle nested folders and prevent cycles', () => {
  const folders: CloudFolder[] = [
    { id: 'f1', name: 'Work', parentId: null, createdAt: '', updatedAt: '', isStarred: false, isTrashed: false },
    { id: 'f2', name: 'Invoices', parentId: 'f1', createdAt: '', updatedAt: '', isStarred: false, isTrashed: false },
    { id: 'f3', name: '2026', parentId: 'f2', createdAt: '', updatedAt: '', isStarred: false, isTrashed: false },
  ];

  const path = getBreadcrumbPath(folders, 'f3');
  assert.deepEqual(
    path.map((f) => f.name),
    ['Work', 'Invoices', '2026']
  );

  const descendants = collectDescendantFolderIds(folders, 'f1');
  assert.equal(descendants.has('f1'), true);
  assert.equal(descendants.has('f2'), true);
  assert.equal(descendants.has('f3'), true);

  assert.equal(canMoveFolder(folders, 'f1', 'f3'), false);
  assert.equal(canMoveFolder(folders, 'f1', 'f1'), false);
  assert.equal(canMoveFolder(folders, 'f3', null), true);
});

test('filterAndSortItems respects Trash, Starred, Category, Search, and Sorting', () => {
  const folders: CloudFolder[] = [
    { id: 'f1', name: 'Beta', parentId: null, createdAt: '2026-01-01', updatedAt: '2026-01-02', isStarred: true, isTrashed: false },
    { id: 'f2', name: 'Alpha', parentId: null, createdAt: '2026-01-01', updatedAt: '2026-01-03', isStarred: false, isTrashed: false },
    { id: 'f3', name: 'DeletedFolder', parentId: null, createdAt: '2026-01-01', updatedAt: '2026-01-01', isStarred: false, isTrashed: true },
  ];
  const files: CloudFile[] = [
    {
      id: 'a1',
      name: 'Invoice_May.pdf',
      mimeType: 'application/pdf',
      size: 2048,
      parentId: null,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-05',
      isStarred: true,
      isTrashed: false,
      telegramChannelId: '-1001',
      chunks: [],
      isChunked: false,
    },
    {
      id: 'a2',
      name: 'Cover.png',
      mimeType: 'image/png',
      size: 4096,
      parentId: 'f1',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-06',
      isStarred: false,
      isTrashed: false,
      telegramChannelId: '-1001',
      chunks: [],
      isChunked: false,
    },
  ];

  const rootRes = filterAndSortItems(folders, files, {
    section: 'my-cloud',
    category: 'all',
    currentFolderId: null,
    searchQuery: '',
    sortField: 'name',
    sortDirection: 'asc',
  });
  assert.deepEqual(rootRes.folders.map((f) => f.name), ['Alpha', 'Beta']);
  assert.deepEqual(rootRes.files.map((f) => f.name), ['Invoice_May.pdf']);

  const searchRes = filterAndSortItems(folders, files, {
    section: 'my-cloud',
    category: 'all',
    currentFolderId: null,
    searchQuery: 'png',
    sortField: 'name',
    sortDirection: 'asc',
  });
  assert.deepEqual(searchRes.files.map((f) => f.name), ['Cover.png']);

  const trashRes = filterAndSortItems(folders, files, {
    section: 'trash',
    category: 'all',
    currentFolderId: null,
    searchQuery: '',
    sortField: 'name',
    sortDirection: 'asc',
  });
  assert.deepEqual(trashRes.folders.map((f) => f.name), ['DeletedFolder']);
});

test('formatBytes and validateAndNormalizeIndex handle edge cases', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1024), '1.00 KB');
  const normalized = validateAndNormalizeIndex({ folders: [{ id: '1', name: 'Docs' }], files: null });
  assert.equal(normalized.folders.length, 1);
  assert.equal(normalized.files.length, 0);
});
