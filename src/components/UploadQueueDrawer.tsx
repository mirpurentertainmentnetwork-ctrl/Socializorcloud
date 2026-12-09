import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Laptop,
  Loader2,
  RotateCw,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import type { RemoteLiveUploadTask, UploadTask } from '../types/cloud';
import { formatBytes, formatSpeed } from '../utils/cloudLogic';

interface UploadQueueDrawerProps {
  tasks: UploadTask[];
  remoteTasks: RemoteLiveUploadTask[];
  onCancelTask: (taskId: string) => void;
  onRetryTask: (taskId: string) => void;
  onClearCompleted: () => void;
  isOpen?: boolean;
  onClose?: () => void;
}

export function UploadQueueDrawer({
  tasks,
  remoteTasks,
  onCancelTask,
  onRetryTask,
  onClearCompleted,
  isOpen = false,
  onClose,
}: UploadQueueDrawerProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<'active' | 'history'>('active');

  // Active remote tasks (from other devices currently uploading)
  const activeRemote = remoteTasks.filter(
    (t) => t.isRemote && (t.status === 'uploading' || t.status === 'queued')
  );

  // Active local tasks
  const activeLocal = tasks.filter(
    (t) => t.status === 'queued' || t.status === 'uploading' || t.status === 'syncing'
  );

  const completedLocalCount = tasks.filter((t) => t.status === 'completed').length;
  const totalActive = activeLocal.length + activeRemote.length;

  // Filter tasks from today for history
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const todayRemoteTasks = remoteTasks.filter((t) => {
    const taskDate = new Date(t.updatedAt);
    return !isNaN(taskDate.getTime()) && taskDate >= todayStart;
  });

  const shouldShow = isOpen || totalActive > 0 || tasks.length > 0;
  if (!shouldShow) return null;

  const getDeviceIcon = (deviceName: string) => {
    const lower = deviceName.toLowerCase();
    if (lower.includes('phone') || lower.includes('android') || lower.includes('iphone')) {
      return <Smartphone className="w-3.5 h-3.5 text-blue-500 shrink-0" />;
    }
    return <Laptop className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
  };

  return (
    <section
      aria-label="Upload queue and device transfer activity"
      data-testid="upload-queue-drawer"
      className="fixed bottom-4 right-4 z-40 w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-200"
    >
      {/* Header */}
      <div className="h-12 px-3.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {totalActive > 0 ? (
            <div className="relative">
              <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-950 animate-pulse" />
            </div>
          ) : (
            <Upload className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
          )}
          <div className="min-w-0">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate block">
              {activeRemote.length > 0 && activeLocal.length > 0
                ? `${totalActive} uploads active (PC & Mobile)`
                : activeRemote.length > 0
                ? `${activeRemote.length} upload active from ${activeRemote[0].deviceName}`
                : activeLocal.length > 0
                ? `Uploading ${activeLocal.length} item${activeLocal.length > 1 ? 's' : ''}`
                : `Uploads & Device Activity`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {completedLocalCount > 0 && activeLocal.length === 0 && (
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
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close upload drawer"
              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Subheader Tabs: Active vs Today's History */}
          <div className="flex items-center border-b border-slate-100 dark:border-slate-800 bg-slate-100/60 dark:bg-slate-900/60 px-3 py-1.5 gap-2 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('active')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                activeTab === 'active'
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Active ({totalActive})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                activeTab === 'history'
                  ? 'bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Today's Uploads ({todayRemoteTasks.length})
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {activeTab === 'active' ? (
              <>
                {/* 1. Remote Active Uploads (e.g. PC uploading video while viewing from phone) */}
                {activeRemote.map((rt) => {
                  const pct =
                    rt.fileSize > 0
                      ? Math.min(100, Math.round((rt.uploadedBytes / rt.fileSize) * 100))
                      : 0;

                  return (
                    <div
                      key={rt.id}
                      className="px-3.5 py-2.5 bg-blue-50/50 dark:bg-blue-950/20 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {getDeviceIcon(rt.deviceName)}
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {rt.fileName}
                          </p>
                        </div>
                        <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 shrink-0">
                          {rt.deviceName}
                        </span>
                      </div>

                      {/* Progress Bar */}
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full bg-blue-600 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                        <span className="truncate">
                          Part {rt.currentPart}/{rt.totalParts} · {formatBytes(rt.uploadedBytes)} of {formatBytes(rt.fileSize)}
                        </span>
                        <span className="shrink-0 font-mono font-medium text-blue-600 dark:text-blue-400">
                          {pct}% · {formatSpeed(rt.speedBps)}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {/* 2. Local uploads from this device */}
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
                          className="h-full transition-all duration-200"
                          style={{
                            width: `${pct}%`,
                            backgroundColor:
                              task.status === 'failed'
                                ? '#ef4444'
                                : task.status === 'completed'
                                ? '#10b981'
                                : '#2563eb',
                          }}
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

                {totalActive === 0 && tasks.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No active uploads right now. Upload files from any connected device to see real-time transfer progress.
                  </div>
                )}
              </>
            ) : (
              /* History of Today's Uploads across all devices */
              <>
                {todayRemoteTasks.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No uploads recorded today yet.
                  </div>
                ) : (
                  todayRemoteTasks.map((item) => (
                    <div key={item.id} className="px-3.5 py-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {getDeviceIcon(item.deviceName)}
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.fileName}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                            item.status === 'completed'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : item.status === 'uploading'
                              ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{item.deviceName} · {formatBytes(item.fileSize)}</span>
                        <span>
                          {item.totalParts > 1 ? `${item.totalParts} chunks` : 'Direct'}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
