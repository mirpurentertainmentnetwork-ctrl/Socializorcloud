import { useState, type DragEvent, type MouseEvent } from 'react';
import {
  FolderOpen,
  MoreVertical,
  Star,
  Upload,
} from 'lucide-react';
import type { CloudFile, CloudFolder, NavSection, ViewMode } from '../types/cloud';
import { formatBytes, formatRelativeDate, getShortTypeLabel } from '../utils/cloudLogic';
import { FileTypeIcon } from './FileTypeIcon';

export type SelectedItemRef =
  | { kind: 'folder'; item: CloudFolder }
  | { kind: 'file'; item: CloudFile };

interface FileExplorerViewProps {
  folders: CloudFolder[];
  files: CloudFile[];
  viewMode: ViewMode;
  section: NavSection;
  searchQuery: string;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onSelectAll: (checked: boolean) => void;
  onOpenFolder: (folder: CloudFolder) => void;
  onPreviewFile: (file: CloudFile) => void;
  onOpenContextMenu: (
    target: SelectedItemRef,
    position: { x: number; y: number }
  ) => void;
  onDropFiles: (files: File[]) => void;
  onUploadClick: () => void;
}

export function FileExplorerView({
  folders,
  files,
  viewMode,
  section,
  searchQuery,
  selectedIds,
  onToggleSelect,
  onSelectAll,
  onOpenFolder,
  onPreviewFile,
  onOpenContextMenu,
  onDropFiles,
  onUploadClick,
}: FileExplorerViewProps) {
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const totalItems = folders.length + files.length;
  const allSelected =
    totalItems > 0 &&
    folders.every((f) => selectedIds.has(f.id)) &&
    files.every((f) => selectedIds.has(f.id));

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingOver) setIsDraggingOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) {
      onDropFiles(dropped);
    }
  };

  const handleContext = (
    e: MouseEvent,
    target: SelectedItemRef
  ) => {
    e.preventDefault();
    e.stopPropagation();
    onOpenContextMenu(target, { x: e.clientX, y: e.clientY });
  };

  const handleDotButton = (
    e: MouseEvent<HTMLButtonElement>,
    target: SelectedItemRef
  ) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    onOpenContextMenu(target, { x: rect.right, y: rect.bottom + 4 });
  };

  return (
    <div
      className="relative flex-1 overflow-y-auto bg-white dark:bg-slate-900"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag-and-Drop Overlay */}
      {isDraggingOver && (
        <div className="absolute inset-3 z-30 rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/90 dark:bg-blue-950/85 flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-10 h-10 text-blue-600 dark:text-blue-400 mb-2" />
          <p className="text-base font-semibold text-blue-900 dark:text-blue-100">
            Drop files to upload to Socializor Cloud
          </p>
          <p className="text-xs text-blue-700 dark:text-blue-300 mt-1">
            Files larger than 18 MB are automatically split into uncompressed chunks
          </p>
        </div>
      )}

      {/* Empty State */}
      {totalItems === 0 ? (
        <div className="h-full min-h-[360px] flex flex-col items-center justify-center px-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 mb-4">
            <FolderOpen className="w-7 h-7" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {searchQuery.trim()
              ? 'No matching files or folders'
              : section === 'trash'
              ? 'Trash is empty'
              : section === 'starred'
              ? 'No starred items yet'
              : 'This folder is empty'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mt-1">
            {searchQuery.trim()
              ? 'Try another filename or file extension, or clear your search filter.'
              : section === 'trash'
              ? 'Deleted items appear here until you permanently remove them.'
              : 'Drag and drop files anywhere here or upload uncompressed files directly to Telegram storage.'}
          </p>
          {section === 'my-cloud' && !searchQuery.trim() && (
            <button
              type="button"
              onClick={onUploadClick}
              className="mt-4 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Files</span>
            </button>
          )}
        </div>
      ) : viewMode === 'list' ? (
        /* Compact Windows 11 File Explorer Details View */
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse md:min-w-[680px]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(e) => onSelectAll(e.target.checked)}
                    aria-label="Select all items"
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-2">Name</th>
                <th className="hidden md:table-cell py-2.5 px-3 w-36">Type</th>
                <th className="hidden sm:table-cell py-2.5 px-3 w-28 text-right">Size</th>
                <th className="hidden lg:table-cell py-2.5 px-3 w-36">Date Modified</th>
                <th className="hidden xl:table-cell py-2.5 px-3 w-28">Storage</th>
                <th className="w-10 pr-3 py-2.5 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {folders.map((folder) => {
                const isSelected = selectedIds.has(folder.id);
                return (
                  <tr
                    key={folder.id}
                    onContextMenu={(e) => handleContext(e, { kind: 'folder', item: folder })}
                    onDoubleClick={() => onOpenFolder(folder)}
                    className={`h-11 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="px-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(folder.id)}
                        aria-label={`Select folder ${folder.name}`}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="px-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenFolder(folder)}
                        className="flex items-center gap-2.5 w-full text-left font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 min-w-0"
                      >
                        <FileTypeIcon isFolder />
                        <span className="truncate max-w-[180px] sm:max-w-xs md:max-w-md">{folder.name}</span>
                        {folder.isStarred && (
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                        )}
                      </button>
                    </td>
                    <td className="hidden md:table-cell px-3 text-xs text-slate-500 dark:text-slate-400">
                      Folder
                    </td>
                    <td className="hidden sm:table-cell px-3 text-xs text-slate-500 dark:text-slate-400 text-right tabular-nums">
                      —
                    </td>
                    <td className="hidden lg:table-cell px-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatRelativeDate(folder.updatedAt)}
                    </td>
                    <td className="hidden xl:table-cell px-3 text-xs text-slate-500 dark:text-slate-400">
                      Drive Index
                    </td>
                    <td className="pr-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => handleDotButton(e, { kind: 'folder', item: folder })}
                        aria-label={`Actions for folder ${folder.name}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {files.map((file) => {
                const isSelected = selectedIds.has(file.id);
                return (
                  <tr
                    key={file.id}
                    onContextMenu={(e) => handleContext(e, { kind: 'file', item: file })}
                    onDoubleClick={() => onPreviewFile(file)}
                    className={`h-11 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="px-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(file.id)}
                        aria-label={`Select file ${file.name}`}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="px-2 min-w-0 py-1.5">
                      <button
                        type="button"
                        onClick={() => onPreviewFile(file)}
                        className="flex items-center gap-2.5 w-full text-left font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 min-w-0"
                      >
                        <FileTypeIcon mimeType={file.mimeType} fileName={file.name} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate max-w-[180px] sm:max-w-xs md:max-w-md">
                              {file.name}
                            </span>
                            {file.isStarred && (
                              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                            )}
                          </div>
                          <p className="sm:hidden text-[11px] font-normal text-slate-500 dark:text-slate-400 tabular-nums truncate">
                            {formatBytes(file.size)} · {getShortTypeLabel(file.mimeType, file.name)}
                          </p>
                        </div>
                      </button>
                    </td>
                    <td className="hidden md:table-cell px-3 text-xs text-slate-500 dark:text-slate-400">
                      {getShortTypeLabel(file.mimeType, file.name)}
                    </td>
                    <td className="hidden sm:table-cell px-3 text-xs text-slate-600 dark:text-slate-300 text-right font-mono tabular-nums">
                      {formatBytes(file.size)}
                    </td>
                    <td className="hidden lg:table-cell px-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatRelativeDate(file.updatedAt)}
                    </td>
                    <td className="hidden xl:table-cell px-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {file.isChunked ? `${file.chunks.length} parts` : '1 part'}
                    </td>
                    <td className="pr-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => handleDotButton(e, { kind: 'file', item: file })}
                        aria-label={`Actions for file ${file.name}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Google Files Thumbnail Grid View */
        <div className="p-4 sm:p-5 space-y-6">
          {folders.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                Folders
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
                {folders.map((folder) => {
                  const isSelected = selectedIds.has(folder.id);
                  return (
                    <div
                      key={folder.id}
                      onContextMenu={(e) => handleContext(e, { kind: 'folder', item: folder })}
                      className={`group relative rounded-xl border p-3 flex items-center gap-3 transition-colors ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(folder.id)}
                        aria-label={`Select folder ${folder.name}`}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => onOpenFolder(folder)}
                        className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                      >
                        <FileTypeIcon isFolder />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {folder.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                            Folder · {formatRelativeDate(folder.updatedAt)}
                          </p>
                        </div>
                      </button>
                      {folder.isStarred && (
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                      )}
                      <button
                        type="button"
                        onClick={(e) => handleDotButton(e, { kind: 'folder', item: folder })}
                        aria-label={`Actions for folder ${folder.name}`}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {files.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                Files
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {files.map((file) => {
                  const isSelected = selectedIds.has(file.id);
                  return (
                    <div
                      key={file.id}
                      onContextMenu={(e) => handleContext(e, { kind: 'file', item: file })}
                      className={`group rounded-xl border overflow-hidden transition-colors flex flex-col ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onPreviewFile(file)}
                        aria-label={`Preview ${file.name}`}
                        className="h-28 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-center border-b border-slate-100 dark:border-slate-800 relative"
                      >
                        <FileTypeIcon mimeType={file.mimeType} fileName={file.name} size="lg" />
                        {file.isStarred && (
                          <Star className="w-4 h-4 text-amber-500 fill-amber-400 absolute top-2.5 right-2.5" />
                        )}
                      </button>

                      <div className="p-3 flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(file.id)}
                          aria-label={`Select file ${file.name}`}
                          className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-blue-600 cursor-pointer shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => onPreviewFile(file)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {file.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                            {formatBytes(file.size)} ·{' '}
                            {file.isChunked ? `${file.chunks.length} parts` : getShortTypeLabel(file.mimeType, file.name)}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDotButton(e, { kind: 'file', item: file })}
                          aria-label={`Actions for file ${file.name}`}
                          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
