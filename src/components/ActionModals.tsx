import { useEffect, useState, type FormEvent } from 'react';
import { Folder, X } from 'lucide-react';
import type { CloudFile, CloudFolder } from '../types/cloud';
import { canMoveFolder, formatBytes, formatRelativeDate } from '../utils/cloudLogic';
import type { SelectedItemRef } from './FileExplorerView';

interface NameInputModalProps {
  isOpen: boolean;
  title: string;
  label: string;
  initialValue: string;
  submitLabel: string;
  onSubmit: (value: string) => void;
  onClose: () => void;
}

export function NameInputModal({
  isOpen,
  title,
  label,
  initialValue,
  submitLabel,
  onSubmit,
  onClose,
}: NameInputModalProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setValue(initialValue);
      setError(null);
    }
  }, [isOpen, initialValue]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setError('Name cannot be empty.');
      return;
    }
    if (trimmed.includes('/')) {
      setError('Name cannot contain slashes (/).');
      return;
    }
    onSubmit(trimmed);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-2">
          <label
            htmlFor="modal-name-input"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            {label}
          </label>
          <input
            id="modal-name-input"
            type="text"
            autoFocus
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(null);
            }}
            className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
          />
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

interface MoveToFolderModalProps {
  isOpen: boolean;
  allFolders: CloudFolder[];
  movingFolderIds: string[];
  itemCount: number;
  onMove: (targetParentId: string | null) => void;
  onClose: () => void;
}

export function MoveToFolderModal({
  isOpen,
  allFolders,
  movingFolderIds,
  itemCount,
  onMove,
  onClose,
}: MoveToFolderModalProps) {
  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) setSelectedParentId(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const availableFolders = allFolders.filter(
    (f) =>
      !f.isTrashed &&
      movingFolderIds.every((movingId) => canMoveFolder(allFolders, movingId, f.id))
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Move items to folder"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Move {itemCount} item{itemCount === 1 ? '' : 's'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close move modal"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 max-h-72 overflow-y-auto space-y-1">
          <button
            type="button"
            onClick={() => setSelectedParentId(null)}
            className={`w-full px-3 py-2 rounded-lg text-left text-sm flex items-center gap-2.5 ${
              selectedParentId === null
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Folder className="w-4 h-4 text-amber-500" />
            <span>My Cloud (Root)</span>
          </button>

          {availableFolders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelectedParentId(folder.id)}
              className={`w-full px-3 py-2 rounded-lg text-left text-sm flex items-center gap-2.5 ${
                selectedParentId === folder.id
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-medium'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Folder className="w-4 h-4 text-amber-500" />
              <span className="truncate">{folder.name}</span>
            </button>
          ))}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onMove(selectedParentId);
              onClose();
            }}
            className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
          >
            Move Here
          </button>
        </div>
      </div>
    </div>
  );
}

interface PropertiesModalProps {
  target: SelectedItemRef | null;
  syncLabel: string;
  onClose: () => void;
}

export function PropertiesModal({ target, syncLabel, onClose }: PropertiesModalProps) {
  if (!target) return null;

  const isFile = target.kind === 'file';
  const fileItem = isFile ? (target.item as CloudFile) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Properties for ${target.item.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate pr-4">
            Properties
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close properties"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <dl className="grid grid-cols-3 gap-y-2.5 gap-x-3">
            <dt className="text-slate-500 dark:text-slate-400">Name</dt>
            <dd className="col-span-2 font-medium text-slate-900 dark:text-slate-100 break-all">
              {target.item.name}
            </dd>

            <dt className="text-slate-500 dark:text-slate-400">Kind</dt>
            <dd className="col-span-2 text-slate-800 dark:text-slate-200">
              {isFile ? fileItem?.mimeType || 'application/octet-stream' : 'Folder'}
            </dd>

            {fileItem && (
              <>
                <dt className="text-slate-500 dark:text-slate-400">Size</dt>
                <dd className="col-span-2 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {formatBytes(fileItem.size)} ({fileItem.size.toLocaleString()} bytes)
                </dd>
              </>
            )}

            <dt className="text-slate-500 dark:text-slate-400">Created</dt>
            <dd className="col-span-2 tabular-nums text-slate-800 dark:text-slate-200">
              {formatRelativeDate(target.item.createdAt)}
            </dd>

            <dt className="text-slate-500 dark:text-slate-400">Modified</dt>
            <dd className="col-span-2 tabular-nums text-slate-800 dark:text-slate-200">
              {formatRelativeDate(target.item.updatedAt)}
            </dd>

            <dt className="text-slate-500 dark:text-slate-400">Drive Index Sync</dt>
            <dd className="col-span-2 text-slate-800 dark:text-slate-200">{syncLabel}</dd>

            {fileItem && (
              <>
                <dt className="text-slate-500 dark:text-slate-400">Telegram Channel</dt>
                <dd className="col-span-2 font-mono text-slate-800 dark:text-slate-200">
                  {fileItem.telegramChannelId || 'Default'}
                </dd>
              </>
            )}
          </dl>

          {fileItem && fileItem.chunks.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="font-semibold text-slate-800 dark:text-slate-200 mb-2">
                Telegram Chunks ({fileItem.chunks.length})
              </p>
              <div className="max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {fileItem.chunks.map((chunk) => (
                  <div
                    key={`${chunk.partIndex}-${chunk.messageId}`}
                    className="px-3 py-1.5 flex items-center justify-between gap-3 font-mono text-[11px] tabular-nums"
                  >
                    <span className="text-slate-700 dark:text-slate-300">
                      Part {chunk.partIndex + 1} · Msg #{chunk.messageId}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {formatBytes(chunk.size)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  destructive = true,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation dialog"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {description}
          </p>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`h-9 px-4 rounded-lg text-xs font-medium text-white transition-colors ${
              destructive
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
