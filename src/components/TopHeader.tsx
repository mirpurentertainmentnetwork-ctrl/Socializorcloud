import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  AlertTriangle,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';

export type DriveSyncState = 'synced' | 'syncing' | 'error' | 'expired' | 'demo';

interface TopHeaderProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  user: User | null;
  isDemoMode: boolean;
  syncState: DriveSyncState;
  remoteActiveCount?: number;
  remoteActiveLabel?: string;
  onOpenUploadQueue?: () => void;
  onReconnectGoogle: () => void;
  onSignOut: () => void;
  onOpenStorageSettings: () => void;
}

export function TopHeader({
  searchQuery,
  onSearchChange,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  user,
  isDemoMode,
  syncState,
  remoteActiveCount,
  remoteActiveLabel,
  onOpenUploadQueue,
  onReconnectGoogle,
  onSignOut,
  onOpenStorageSettings,
}: TopHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const displayName = isDemoMode ? 'Demo Workspace' : user?.displayName || 'Google Account';
  const displayEmail = isDemoMode ? 'Local browser preview' : user?.email || '';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 py-2 sm:py-0 sm:h-14 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-4 z-30">
      {/* Zone 1: Brand + Mobile Menu Trigger */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
            <Cloud className="w-4 h-4" />
          </div>
          <span className="font-display font-semibold text-base tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Socializor Cloud
          </span>
        </div>
      </div>

      {/* Zone 2: Full-Width Search Bar */}
      <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:max-w-2xl">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search files by name or type..."
            aria-label="Search files by name or type"
            className="w-full h-9 pl-9 pr-8 rounded-lg bg-slate-100 dark:bg-slate-800 border border-transparent focus:border-blue-500 dark:focus:border-blue-400 focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Zone 3: Live Uploads Badge + Theme + Account Dropdown */}
      <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0" ref={menuRef}>
        {Boolean(remoteActiveCount && remoteActiveCount > 0) && (
          <button
            type="button"
            onClick={onOpenUploadQueue}
            title={remoteActiveLabel || 'Upload in progress from another device'}
            className="h-8 px-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/80 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 shadow-xs hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors animate-pulse"
          >
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
            <span className="hidden sm:inline">{remoteActiveLabel || 'Uploading from PC...'}</span>
            <span className="sm:hidden font-mono font-bold text-[11px]">{remoteActiveCount} Live</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Account menu"
            aria-expanded={menuOpen}
            className="flex items-center gap-2 p-1 pr-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {user?.photoURL && !isDemoMode ? (
              <img
                src={user.photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center">
                {initials || 'SC'}
              </span>
            )}
            <span className="hidden md:inline text-xs font-medium text-slate-700 dark:text-slate-200 max-w-32 truncate">
              {displayName}
            </span>
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-1.5 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg py-2 z-50">
              <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {displayName}
                </p>
                {displayEmail && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {displayEmail}
                  </p>
                )}

                <div className="mt-2.5 flex items-center gap-1.5 text-xs">
                  {syncState === 'synced' && (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-slate-600 dark:text-slate-300">
                        Google Drive index synced
                      </span>
                    </>
                  )}
                  {syncState === 'syncing' && (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                      <span className="text-slate-600 dark:text-slate-300">
                        Syncing to Google Drive...
                      </span>
                    </>
                  )}
                  {syncState === 'expired' && (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="text-amber-700 dark:text-amber-300">
                        Drive token expired
                      </span>
                    </>
                  )}
                  {syncState === 'error' && (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                      <span className="text-red-700 dark:text-red-300">Drive sync error</span>
                    </>
                  )}
                  {syncState === 'demo' && (
                    <>
                      <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="text-slate-600 dark:text-slate-300">
                        Demo mode · Browser storage
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="py-1">
                {(isDemoMode || syncState === 'expired') && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onReconnectGoogle();
                    }}
                    className="w-full px-4 py-2 text-left text-sm text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{isDemoMode ? 'Sign in with Google Drive' : 'Reconnect Google Drive'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenStorageSettings();
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Settings className="w-4 h-4 text-slate-500" />
                  <span>Storage Settings</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleTheme();
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4 text-slate-500" />
                  ) : (
                    <Moon className="w-4 h-4 text-slate-500" />
                  )}
                  <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                </button>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-red-600 dark:text-red-400 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{isDemoMode ? 'Exit Demo Workspace' : 'Sign Out'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
