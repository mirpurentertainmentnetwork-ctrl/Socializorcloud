import { useEffect, useRef } from 'react';
import {
  Download,
  Edit3,
  Eye,
  FolderInput,
  FolderOpen,
  Info,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import type { SelectedItemRef } from './FileExplorerView';

interface ContextMenuProps {
  target: SelectedItemRef | null;
  position: { x: number; y: number } | null;
  onClose: () => void;
  onOpen: (target: SelectedItemRef) => void;
  onDownload: (target: SelectedItemRef) => void;
  onRename: (target: SelectedItemRef) => void;
  onMove: (target: SelectedItemRef) => void;
  onToggleStar: (target: SelectedItemRef) => void;
  onProperties: (target: SelectedItemRef) => void;
  onTrash: (target: SelectedItemRef) => void;
  onRestore: (target: SelectedItemRef) => void;
  onDeletePermanent: (target: SelectedItemRef) => void;
}

export function ContextMenu({
  target,
  position,
  onClose,
  onOpen,
  onDownload,
  onRename,
  onMove,
  onToggleStar,
  onProperties,
  onTrash,
  onRestore,
  onDeletePermanent,
}: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  if (!target || !position) return null;

  const isTrashed = target.item.isTrashed;
  const isStarred = target.item.isStarred;
  const menuWidth = 220;
  const menuHeight = isTrashed ? 130 : 290;
  const clampedX = Math.min(position.x, Math.max(12, window.innerWidth - menuWidth - 12));
  const clampedY = Math.min(position.y, Math.max(12, window.innerHeight - menuHeight - 12));

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={`Actions for ${target.item.name}`}
      style={{ left: clampedX, top: clampedY }}
      className="fixed z-50 w-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 text-sm"
    >
      {isTrashed ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRestore(target);
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
          >
            <RotateCcw className="w-4 h-4 text-slate-500" />
            <span>Restore</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeletePermanent(target);
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete Permanently</span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpen(target);
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
          >
            {target.kind === 'folder' ? (
              <FolderOpen className="w-4 h-4 text-slate-500" />
            ) : (
              <Eye className="w-4 h-4 text-slate-500" />
            )}
            <span>{target.kind === 'folder' ? 'Open Folder' : 'Open / Preview'}</span>
          </button>

          {target.kind === 'file' && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onDownload(target);
                onClose();
              }}
              className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
            >
              <Download className="w-4 h-4 text-slate-500" />
              <span>Download</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRename(target);
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
          >
            <Edit3 className="w-4 h-4 text-slate-500" />
            <span>Rename</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onMove(target);
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
          >
            <FolderInput className="w-4 h-4 text-slate-500" />
            <span>Move to Folder</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onToggleStar(target);
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
          >
            <Star
              className={`w-4 h-4 ${isStarred ? 'text-amber-500 fill-amber-400' : 'text-slate-500'}`}
            />
            <span>{isStarred ? 'Remove from Starred' : 'Add to Starred'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onProperties(target);
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
          >
            <Info className="w-4 h-4 text-slate-500" />
            <span>File Properties</span>
          </button>

          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onTrash(target);
              onClose();
            }}
            className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5"
          >
            <Trash2 className="w-4 h-4" />
            <span>Move to Trash</span>
          </button>
        </>
      )}
    </div>
  );
}
