import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, ShieldAlert, X } from 'lucide-react';
import type { TelegramConnectionResult, TelegramSettings } from '../types/cloud';

interface StorageSettingsModalProps {
  isOpen: boolean;
  settings: TelegramSettings;
  serverDefaultConfigured: boolean;
  isDemoMode: boolean;
  onSave: (settings: TelegramSettings) => void;
  onTestConnection: (settings: TelegramSettings) => Promise<TelegramConnectionResult>;
  onClose: () => void;
}

export function StorageSettingsModal({
  isOpen,
  settings,
  serverDefaultConfigured,
  isDemoMode,
  onSave,
  onTestConnection,
  onClose,
}: StorageSettingsModalProps) {
  const [draft, setDraft] = useState<TelegramSettings>(settings);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TelegramConnectionResult | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(settings);
      setTestResult(null);
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await onTestConnection(draft);
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        source: draft.useCustomConfig ? 'custom' : 'server-default',
        error: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Telegram Storage Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Storage Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Configure Telegram Bot storage backend (18 MB uncompressed chunks)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close storage settings"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Server Default Environment
            </p>
            <p className="text-slate-600 dark:text-slate-400">
              {serverDefaultConfigured
                ? 'Configured via server TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID.'
                : 'No server default Telegram credentials detected. Supply custom Bot credentials below or set environment variables.'}
            </p>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draft.useCustomConfig}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, useCustomConfig: e.target.checked }))
              }
              className="mt-0.5 w-4 h-4 rounded accent-blue-600"
            />
            <div>
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Use custom Telegram Bot & Channel
              </span>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Override server defaults with your own bot token, channel ID, or Bot API server.
              </p>
            </div>
          </label>

          {draft.useCustomConfig && (
            <div className="space-y-3 pt-1">
              <div>
                <label
                  htmlFor="tg-bot-token"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Telegram Bot Token
                </label>
                <input
                  id="tg-bot-token"
                  type="password"
                  value={draft.botToken}
                  onChange={(e) => setDraft((prev) => ({ ...prev, botToken: e.target.value }))}
                  placeholder="123456789:ABCdefGHIjklMNOpqrSTUvwxYZ"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 font-mono outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label
                  htmlFor="tg-channel-id"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Target Channel ID
                </label>
                <input
                  id="tg-channel-id"
                  type="text"
                  value={draft.channelId}
                  onChange={(e) => setDraft((prev) => ({ ...prev, channelId: e.target.value }))}
                  placeholder="-1001234567890"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 font-mono outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  The bot must be added as an Administrator in this channel with post permission.
                </p>
              </div>

              <div>
                <label
                  htmlFor="tg-api-url"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Custom Bot API Server URL (Optional)
                </label>
                <input
                  id="tg-api-url"
                  type="url"
                  value={draft.apiBaseUrl}
                  onChange={(e) => setDraft((prev) => ({ ...prev, apiBaseUrl: e.target.value }))}
                  placeholder="https://api.telegram.org"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 font-mono outline-none focus:border-blue-500"
                />
              </div>
            </div>
          )}

          {isDemoMode && (
            <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg px-3 py-2">
              Sign in with Google to run live Telegram API checks and upload files to your channel.
            </p>
          )}

          {testResult && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                testResult.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-200'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                {testResult.ok ? (
                  <>
                    <p className="font-semibold">
                      Connected · @{testResult.botUsername} → {testResult.chatTitle}
                    </p>
                    <p>Bot verified as channel administrator with post permissions.</p>
                  </>
                ) : (
                  <p>{testResult.error || 'Connection check failed.'}</p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || isDemoMode}
            className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-2 transition-colors"
          >
            {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Test Connection</span>
          </button>

          <div className="flex items-center gap-2">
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
                onSave(draft);
                onClose();
              }}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors"
            >
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
