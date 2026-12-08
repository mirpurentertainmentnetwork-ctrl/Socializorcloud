import { useEffect, useState } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import type { CloudFile } from '../types/cloud';
import { formatBytes, getShortTypeLabel, isPreviewableType } from '../utils/cloudLogic';
import { FileTypeIcon } from './FileTypeIcon';

interface FilePreviewModalProps {
  file: CloudFile | null;
  resolvePreviewUrl: (file: CloudFile) => Promise<{ url?: string; textContent?: string }>;
  onDownload: (file: CloudFile) => void;
  onClose: () => void;
}

export function FilePreviewModal({
  file,
  resolvePreviewUrl,
  onDownload,
  onClose,
}: FilePreviewModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      setTextContent(null);
      setError(null);
      return;
    }

    const kind = isPreviewableType(file.mimeType, file.name);
    if (kind === 'binary') {
      setPreviewUrl(null);
      setTextContent(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setPreviewUrl(null);
    setTextContent(null);

    resolvePreviewUrl(file)
      .then(async (res) => {
        if (cancelled) return;
        if (kind === 'text') {
          if (typeof res.textContent === 'string') {
            setTextContent(res.textContent);
          } else if (res.url) {
            const textRes = await fetch(res.url);
            if (!textRes.ok) throw new Error('Unable to load text preview.');
            const body = await textRes.text();
            if (!cancelled) setTextContent(body.slice(0, 200_000));
          }
        } else {
          setPreviewUrl(res.url || null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Preview failed to load.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file, resolvePreviewUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!file) return null;

  const previewKind = isPreviewableType(file.mimeType, file.name);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="h-14 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileTypeIcon mimeType={file.mimeType} fileName={file.name} />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {file.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatBytes(file.size)} · {getShortTypeLabel(file.mimeType, file.name)}
                {file.isChunked ? ` · ${file.chunks.length} chunks` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(file)}
              className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto bg-slate-50 dark:bg-slate-950 p-4 flex items-center justify-center min-h-[320px]">
          {loading ? (
            <div className="flex flex-col items-center gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
              <span className="text-xs font-medium">Streaming from Telegram storage...</span>
            </div>
          ) : error ? (
            <div className="text-center max-w-md space-y-3">
              <p className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>
              <button
                type="button"
                onClick={() => onDownload(file)}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Download File Instead</span>
              </button>
            </div>
          ) : previewKind === 'image' && previewUrl ? (
            <img
              src={previewUrl}
              alt={file.name}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[70vh] object-contain rounded-lg"
            />
          ) : previewKind === 'video' && previewUrl ? (
            <video
              src={previewUrl}
              controls
              className="w-full max-h-[70vh] rounded-lg bg-black"
            />
          ) : previewKind === 'audio' && previewUrl ? (
            <div className="w-full max-w-md p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col items-center gap-4">
              <FileTypeIcon mimeType={file.mimeType} fileName={file.name} size="lg" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 text-center break-all">
                {file.name}
              </p>
              <audio src={previewUrl} controls className="w-full" />
            </div>
          ) : previewKind === 'pdf' && previewUrl ? (
            <iframe
              src={previewUrl}
              title={file.name}
              className="w-full h-[70vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
            />
          ) : previewKind === 'text' && textContent !== null ? (
            <pre className="w-full self-stretch max-h-[70vh] overflow-auto p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs leading-relaxed text-slate-800 dark:text-slate-200 font-mono whitespace-pre-wrap break-words">
              {textContent}
            </pre>
          ) : (
            <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col items-center text-center max-w-sm">
              <FileTypeIcon mimeType={file.mimeType} fileName={file.name} size="lg" />
              <h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100 break-all">
                {file.name}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {formatBytes(file.size)} · {getShortTypeLabel(file.mimeType, file.name)}
              </p>
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Preview is not available for this binary format. Download it in original uncompressed quality.
              </p>
              <button
                type="button"
                onClick={() => onDownload(file)}
                className="mt-5 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Download Original</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
