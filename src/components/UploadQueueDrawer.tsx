import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCw,
  Upload,
  X,
} from 'lucide-react';
import type { UploadTask } from '../types/cloud';
import { formatBytes, formatSpeed } from '../utils/cloudLogic';

interface UploadQueueDrawerProps {
  tasks: UploadTask[];
  onCancelTask: (taskId: string) => void;
  onRetryTask: (taskId: string) => void;
  onClearCompleted: () => void;
}

export function UploadQueueDrawer({
  tasks,
  onCancelTask,
  onRetryTask,
  onClearCompleted,
}: UploadQueueDrawerProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (tasks.length === 0) return null;

  const activeCount = tasks.filter(
    (t) => t.status === 'queued' || t.status === 'uploading' || t.status === 'syncing'
  ).length;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;

  return (
    <section
      aria-label="Upload queue"
      data-testid="upload-queue-drawer"
      className="fixed bottom-4 right-4 z-40 w-[min(24rem,calc(100vw-2rem))] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
    >
      {/* Header */}
      <div className="h-11 px-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {activeCount > 0 ? (
            <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
          ) : (
            <Upload className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
          )}
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate tabular-nums">
            {activeCount > 0
              ? `Uploading ${activeCount} item${activeCount > 1 ? 's' : ''}`
              : `${completedCount} upload${completedCount === 1 ? '' : 's'} finished`}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {completedCount > 0 && activeCount === 0 && (
            <button
              type="button"
              onClick={onClearCompleted}
              className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand upload queue' : 'Collapse upload queue'}
            className="p-1 rounded text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            {collapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Queue List */}
      {!collapsed && (
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {tasks.map((task) => {
            const pct =
              task.totalSize > 0
                ? Math.min(100, Math.round((task.uploadedBytes / task.totalSize) * 100))
                : task.status === 'completed'
                ? 100
                : 0;

            return (
              <div key={task.id} className="px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {task.fileName}
                  </p>
                  <div className="flex items-center gap-1 shrink-0">
                    {(task.status === 'uploading' || task.status === 'queued') && (
                      <button
                        type="button"
                        onClick={() => onCancelTask(task.id)}
                        aria-label={`Cancel upload of ${task.fileName}`}
                        className="p-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {(task.status === 'failed' || task.status === 'cancelled') && task.fileRef && (
                      <button
                        type="button"
                        onClick={() => onRetryTask(task.id)}
                        aria-label={`Retry upload of ${task.fileName}`}
                        className="p-1 rounded text-slate-500 hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {task.status === 'completed' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    )}
                    {task.status === 'failed' && (
                      <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      task.status === 'failed'
                        ? 'bg-red-500'
                        : task.status === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-blue-600'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span
                    className={
                      task.status === 'failed'
                        ? 'whitespace-normal break-words text-red-600 dark:text-red-400'
                        : 'truncate'
                    }
                  >
                    {task.status === 'uploading' &&
                      (task.totalParts > 1
                        ? `Uploading part ${task.currentPart}/${task.totalParts}...`
                        : 'Uploading to Telegram...')}
                    {task.status === 'syncing' && 'Syncing to Google Drive...'}
                    {task.status === 'queued' && 'Waiting in queue...'}
                    {task.status === 'completed' &&
                      `${formatBytes(task.totalSize)} · ${task.totalParts > 1 ? `${task.totalParts} parts` : 'Uploaded'}`}
                    {task.status === 'cancelled' && 'Cancelled'}
                    {task.status === 'failed' && (task.error || 'Upload failed')}
                  </span>

                  {task.status === 'uploading' && (
                    <span className="shrink-0 font-mono">
                      {pct}% · {formatSpeed(task.speedBps)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
