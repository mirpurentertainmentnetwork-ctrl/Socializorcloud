import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { User } from 'firebase/auth';
import { AlertTriangle, Cloud, RefreshCw, UploadCloud } from 'lucide-react';
import {
  ConfirmDialog,
  MoveToFolderModal,
  NameInputModal,
  PropertiesModal,
} from './components/ActionModals';
import { ContextMenu } from './components/ContextMenu';
import { ExplorerToolbar } from './components/ExplorerToolbar';
import { FileExplorerView, type SelectedItemRef } from './components/FileExplorerView';
import { FilePreviewModal } from './components/FilePreviewModal';
import { Sidebar } from './components/Sidebar';
import { SignInScreen } from './components/SignInScreen';
import { StorageSettingsModal } from './components/StorageSettingsModal';
import { ToastContainer } from './components/ToastContainer';
import { TopHeader, type DriveSyncState } from './components/TopHeader';
import { UploadQueueDrawer } from './components/UploadQueueDrawer';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/authService';
import {
  getDemoFilePreviewSource,
  loadDemoIndex,
  registerDemoRuntimeFile,
  saveDemoIndex,
} from './services/demoWorkspaceService';
import {
  DriveTokenExpiredError,
  findOrCreateDriveIndex,
  loadLocalIndexBackup,
  migrateLocalIndexToDrive,
  saveDriveIndex,
} from './services/driveIndexService';
import {
  deleteTelegramMessages,
  fetchServerConfigStatus,
  prepareTelegramStreamUrl,
  testTelegramConnection,
  uploadFileInChunksToTelegram,
} from './services/telegramClient';
import {
  publishIndexSyncSignal,
  publishLiveUploadEnd,
  publishLiveUploadProgress,
  publishLiveUploadStart,
  subscribeToCloudIndexSync,
  subscribeToLiveUploads,
} from './services/crossDeviceSyncService';
import {
  loadOrCreateUserPreferences,
  updateUserPreferences,
} from './services/userPreferencesService';
import type {
  CategoryFilter,
  CloudFile,
  CloudFolder,
  NavSection,
  RemoteLiveUploadTask,
  SocializorIndex,
  SortDirection,
  SortField,
  TelegramSettings,
  ToastItem,
  UploadTask,
  ViewMode,
} from './types/cloud';
import {
  CHUNK_SIZE_BYTES,
  calculateTotalBytesUsed,
  collectDescendantFolderIds,
  computeFileChunkPlan,
  createEmptyIndex,
  filterAndSortItems,
  getBreadcrumbPath,
} from './utils/cloudLogic';

const THEME_STORAGE_KEY = 'socializor_theme_v1';
const SETTINGS_PREF_KEY = 'socializor_tg_prefs_v1';

function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

function loadSavedTelegramPrefs(): TelegramSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<TelegramSettings>;
      return {
        useCustomConfig: Boolean(parsed.useCustomConfig),
        botToken: '', // Keep bot token in memory only
        channelId: typeof parsed.channelId === 'string' ? parsed.channelId : '',
        apiBaseUrl: typeof parsed.apiBaseUrl === 'string' ? parsed.apiBaseUrl : '',
      };
    }
  } catch {
    // ignore
  }
  return {
    useCustomConfig: false,
    botToken: '',
    channelId: '',
    apiBaseUrl: '',
  };
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [needsReconnectOnly, setNeedsReconnectOnly] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });

  const [driveFileId, setDriveFileId] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<DriveSyncState>('synced');
  const [index, setIndex] = useState<SocializorIndex>(() =>
    new URLSearchParams(window.location.search).get('autostart') === '1'
      ? loadDemoIndex()
      : createEmptyIndex()
  );

  // Navigation & Explorer State
  const [section, setSection] = useState<NavSection>('my-cloud');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Telegram Settings & Status
  const [tgSettings, setTgSettings] = useState<TelegramSettings>(loadSavedTelegramPrefs);
  const [serverDefaultConfigured, setServerDefaultConfigured] = useState(false);
  const [storageSettingsOpen, setStorageSettingsOpen] = useState(false);

  // Upload Queue & Cross-device transfer activity
  const [uploadTasks, setUploadTasks] = useState<UploadTask[]>([]);
  const [remoteUploads, setRemoteUploads] = useState<RemoteLiveUploadTask[]>([]);
  const [uploadDrawerOpen, setUploadDrawerOpen] = useState(false);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());

  const remoteActiveList = useMemo(
    () =>
      remoteUploads.filter(
        (t) => t.isRemote && (t.status === 'uploading' || t.status === 'queued')
      ),
    [remoteUploads]
  );
  const remoteActiveCount = remoteActiveList.length;
  const remoteActiveLabel = useMemo(() => {
    if (remoteActiveList.length === 0) return '';
    const first = remoteActiveList[0];
    const pct =
      first.fileSize > 0 ? Math.round((first.uploadedBytes / first.fileSize) * 100) : 0;
    return `${first.fileName} (${pct}%) · ${first.deviceName}`;
  }, [remoteActiveList]);

  // Context Menu & Modals
  const [contextMenu, setContextMenu] = useState<{
    target: SelectedItemRef;
    position: { x: number; y: number };
  } | null>(null);
  const [previewFile, setPreviewFile] = useState<CloudFile | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<SelectedItemRef | null>(null);
  const [moveTargets, setMoveTargets] = useState<SelectedItemRef[] | null>(null);
  const [propertiesTarget, setPropertiesTarget] = useState<SelectedItemRef | null>(null);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    destructive: boolean;
    onConfirm: () => void;
  } | null>(null);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Hidden File & Folder Inputs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const pushToast = useCallback(
    (type: ToastItem['type'], title: string, description?: string) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Sync per-user theme and viewMode preferences with Firestore
  const loadedPrefsUidRef = useRef<string | null>(null);
  const prefsDefaultsRef = useRef({ theme, viewMode });
  prefsDefaultsRef.current = { theme, viewMode };

  useEffect(() => {
    if (!user || isDemoMode) {
      loadedPrefsUidRef.current = null;
      return;
    }
    if (loadedPrefsUidRef.current === user.uid) return;
    loadedPrefsUidRef.current = user.uid;
    let cancelled = false;
    loadOrCreateUserPreferences(user, prefsDefaultsRef.current)
      .then((prefs) => {
        if (cancelled) return;
        setTheme(prefs.theme);
        setViewMode(prefs.viewMode);
      })
      .catch(() => {
        loadedPrefsUidRef.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [user, isDemoMode]);

  const handleToggleTheme = useCallback(() => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    if (user && !isDemoMode) {
      updateUserPreferences(user, { theme: nextTheme }).catch(() => {});
    }
  }, [theme, user, isDemoMode]);

  const handleViewModeChange = useCallback(
    (nextMode: ViewMode) => {
      setViewMode(nextMode);
      if (user && !isDemoMode) {
        updateUserPreferences(user, { viewMode: nextMode }).catch(() => {});
      }
    },
    [user, isDemoMode]
  );

  // Fetch server Telegram config status
  useEffect(() => {
    fetchServerConfigStatus()
      .then((status) => {
        setServerDefaultConfigured(status.serverDefaultConfigured);
      })
      .catch(() => {});
  }, []);

  // Load Drive index when user authenticates
  const loadUserDriveIndex = useCallback(
    async (accessToken: string, pendingLocalIndex?: SocializorIndex | null) => {
      setSyncState('syncing');
      try {
        const handle = await findOrCreateDriveIndex(accessToken);
        setDriveFileId(handle.driveFileId);
        if (pendingLocalIndex) {
          const saved = await saveDriveIndex(accessToken, handle.driveFileId, pendingLocalIndex);
          setIndex(saved);
          pushToast('success', 'Synced pending changes to Google Drive');
        } else {
          setIndex(handle.index);
        }
        setSyncState('synced');
      } catch (err) {
        if (err instanceof DriveTokenExpiredError) {
          clearAccessToken();
          setSyncState('expired');
          pushToast('warning', 'Google Drive token expired', 'Reconnect to sync your changes.');
        } else {
          setSyncState('error');
          pushToast(
            'error',
            'Failed to load Google Drive index',
            err instanceof Error ? err.message : undefined
          );
        }
      }
    },
    [pushToast]
  );

  // Auth listener
  useEffect(() => {
    const unsub = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setIsDemoMode(false);
        setNeedsAuth(false);
        setNeedsReconnectOnly(false);
        setAuthReady(true);
        loadUserDriveIndex(token);
      },
      (existingUser) => {
        setAuthReady(true);
        if (isDemoMode) {
          setNeedsAuth(false);
          setSyncState('demo');
          return;
        }
        if (existingUser) {
          setUser(existingUser);
          setNeedsReconnectOnly(true);
          setNeedsAuth(true);
        } else {
          setUser(null);
          setNeedsReconnectOnly(false);
          setNeedsAuth(true);
        }
      }
    );
    return () => unsub();
  }, [isDemoMode, loadUserDriveIndex]);

  // Real-time cross-device sync and live uploads
  useEffect(() => {
    if (!user || isDemoMode) {
      setRemoteUploads([]);
      return;
    }

    const unsubUploads = subscribeToLiveUploads(user, (tasks) => {
      setRemoteUploads(tasks);
    });

    const unsubSync = subscribeToCloudIndexSync(user, async (signal) => {
      const token = getAccessToken();
      if (token) {
        pushToast(
          'info',
          `Synced from ${signal.updatedByDevice}`,
          signal.lastAction || 'Updated files in My Cloud'
        );
        await loadUserDriveIndex(token);
      }
    });

    return () => {
      unsubUploads();
      unsubSync();
    };
  }, [user, isDemoMode, loadUserDriveIndex, pushToast]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const hadPendingExpired = syncState === 'expired' && !isDemoMode;
      const result = await googleSignIn();
      setUser(result.user);
      setIsDemoMode(false);
      setNeedsAuth(false);
      setNeedsReconnectOnly(false);
      await loadUserDriveIndex(result.accessToken, hadPendingExpired ? index : null);
      pushToast('success', 'Signed in with Google', result.user.email || undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
      pushToast('error', 'Sign-In Failed', msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleEnterDemo = () => {
    setIsDemoMode(true);
    setNeedsAuth(false);
    setSyncState('demo');
    setIndex(loadDemoIndex());
    setCurrentFolderId(null);
    setSection('my-cloud');
    setCategory('all');
    setSelectedIds(new Set());
  };

  const handleSignOut = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      setNeedsAuth(true);
      setIndex(createEmptyIndex());
      return;
    }
    await logout();
    setUser(null);
    setDriveFileId(null);
    setIndex(createEmptyIndex());
    setNeedsAuth(true);
    setNeedsReconnectOnly(false);
    pushToast('info', 'Signed out of Socializor Cloud');
  };

  // Persist index changes either to Google Drive or Demo localStorage
  const commitIndexChange = useCallback(
    async (updater: (prev: SocializorIndex) => SocializorIndex, toastTitle?: string) => {
      let nextIndex!: SocializorIndex;
      setIndex((prev) => {
        nextIndex = { ...updater(prev), updatedAt: new Date().toISOString() };
        return nextIndex;
      });

      if (isDemoMode) {
        saveDemoIndex(nextIndex);
        setSyncState('demo');
        if (toastTitle) pushToast('success', toastTitle);
        return;
      }

      const token = getAccessToken();
      if (!token || !driveFileId) {
        setSyncState('expired');
        pushToast(
          'warning',
          'Drive session expired',
          'Changes kept locally—reconnect Google Drive to sync.'
        );
        return;
      }

      setSyncState('syncing');
      try {
        await saveDriveIndex(token, driveFileId, nextIndex);
        setSyncState('synced');
        if (toastTitle) pushToast('success', toastTitle);
        if (user && !isDemoMode) {
          publishIndexSyncSignal(user, nextIndex, toastTitle || 'Updated cloud index').catch(() => {});
        }
      } catch (err) {
        if (err instanceof DriveTokenExpiredError) {
          clearAccessToken();
          setSyncState('expired');
          pushToast(
            'warning',
            'Google Drive token expired',
            'Click Reconnect Google Drive to save your latest changes.'
          );
        } else {
          setSyncState('error');
          pushToast(
            'error',
            'Google Drive sync failed',
            err instanceof Error ? err.message : undefined
          );
        }
      }
    },
    [driveFileId, isDemoMode, pushToast, user]
  );

  // Derived items & breadcrumbs
  const breadcrumbs = useMemo(
    () => getBreadcrumbPath(index.folders, currentFolderId),
    [index.folders, currentFolderId]
  );

  const visibleItems = useMemo(
    () =>
      filterAndSortItems(index.folders, index.files, {
        section,
        category,
        currentFolderId,
        searchQuery,
        sortField,
        sortDirection,
      }),
    [index.folders, index.files, section, category, currentFolderId, searchQuery, sortField, sortDirection]
  );

  const totalBytesUsed = useMemo(() => calculateTotalBytesUsed(index.files), [index.files]);
  const hasTrashItems = useMemo(
    () => index.folders.some((f) => f.isTrashed) || index.files.some((f) => f.isTrashed),
    [index.folders, index.files]
  );

  // Folder & File Actions
  const handleCreateFolder = (name: string) => {
    const now = new Date().toISOString();
    const newFolder: CloudFolder = {
      id: `fld_${crypto.randomUUID().slice(0, 8)}`,
      name,
      parentId: section === 'my-cloud' && category === 'all' ? currentFolderId : null,
      createdAt: now,
      updatedAt: now,
      isStarred: false,
      isTrashed: false,
    };
    commitIndexChange(
      (prev) => ({ ...prev, folders: [...prev.folders, newFolder] }),
      `Created folder "${name}"`
    );
  };

  const handleRenameItem = (target: SelectedItemRef, newName: string) => {
    const now = new Date().toISOString();
    if (target.kind === 'folder') {
      commitIndexChange(
        (prev) => ({
          ...prev,
          folders: prev.folders.map((f) =>
            f.id === target.item.id ? { ...f, name: newName, updatedAt: now } : f
          ),
        }),
        `Renamed folder to "${newName}"`
      );
    } else {
      commitIndexChange(
        (prev) => ({
          ...prev,
          files: prev.files.map((f) =>
            f.id === target.item.id ? { ...f, name: newName, updatedAt: now } : f
          ),
        }),
        `Renamed file to "${newName}"`
      );
    }
  };

  const handleMoveItems = (targets: SelectedItemRef[], targetParentId: string | null) => {
    const now = new Date().toISOString();
    const folderIds = new Set(targets.filter((t) => t.kind === 'folder').map((t) => t.item.id));
    const fileIds = new Set(targets.filter((t) => t.kind === 'file').map((t) => t.item.id));

    commitIndexChange(
      (prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          folderIds.has(f.id) ? { ...f, parentId: targetParentId, updatedAt: now } : f
        ),
        files: prev.files.map((f) =>
          fileIds.has(f.id) ? { ...f, parentId: targetParentId, updatedAt: now } : f
        ),
      }),
      `Moved ${targets.length} item${targets.length === 1 ? '' : 's'}`
    );
    setSelectedIds(new Set());
  };

  const handleToggleStar = (targets: SelectedItemRef[]) => {
    const now = new Date().toISOString();
    const allAlreadyStarred = targets.every((t) => t.item.isStarred);
    const nextStarred = !allAlreadyStarred;
    const folderIds = new Set(targets.filter((t) => t.kind === 'folder').map((t) => t.item.id));
    const fileIds = new Set(targets.filter((t) => t.kind === 'file').map((t) => t.item.id));

    commitIndexChange(
      (prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          folderIds.has(f.id) ? { ...f, isStarred: nextStarred, updatedAt: now } : f
        ),
        files: prev.files.map((f) =>
          fileIds.has(f.id) ? { ...f, isStarred: nextStarred, updatedAt: now } : f
        ),
      }),
      nextStarred ? 'Added to Starred' : 'Removed from Starred'
    );
  };

  const requestMoveToTrash = (targets: SelectedItemRef[]) => {
    const label =
      targets.length === 1 ? `"${targets[0].item.name}"` : `${targets.length} selected items`;
    setConfirmState({
      title: 'Move to Trash?',
      description: `Are you sure you want to move ${label} to Trash? You can restore items from Trash later.`,
      confirmLabel: 'Move to Trash',
      destructive: true,
      onConfirm: () => {
        const now = new Date().toISOString();
        const folderIdsToTrash = new Set<string>();
        for (const t of targets) {
          if (t.kind === 'folder') {
            for (const id of collectDescendantFolderIds(index.folders, t.item.id)) {
              folderIdsToTrash.add(id);
            }
          }
        }
        const directFileIds = new Set(
          targets.filter((t) => t.kind === 'file').map((t) => t.item.id)
        );

        commitIndexChange(
          (prev) => ({
            ...prev,
            folders: prev.folders.map((f) =>
              folderIdsToTrash.has(f.id) ? { ...f, isTrashed: true, updatedAt: now } : f
            ),
            files: prev.files.map((f) =>
              directFileIds.has(f.id) || (f.parentId && folderIdsToTrash.has(f.parentId))
                ? { ...f, isTrashed: true, updatedAt: now }
                : f
            ),
          }),
          `Moved ${label} to Trash`
        );
        setSelectedIds(new Set());
      },
    });
  };

  const handleRestoreItems = (targets: SelectedItemRef[]) => {
    const now = new Date().toISOString();
    const folderIdsToRestore = new Set<string>();
    for (const t of targets) {
      if (t.kind === 'folder') {
        for (const id of collectDescendantFolderIds(index.folders, t.item.id)) {
          folderIdsToRestore.add(id);
        }
      }
    }
    const directFileIds = new Set(targets.filter((t) => t.kind === 'file').map((t) => t.item.id));
    const existingFolderIds = new Set(index.folders.map((f) => f.id));

    commitIndexChange(
      (prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          folderIdsToRestore.has(f.id)
            ? {
                ...f,
                isTrashed: false,
                parentId:
                  f.parentId && existingFolderIds.has(f.parentId) ? f.parentId : null,
                updatedAt: now,
              }
            : f
        ),
        files: prev.files.map((f) =>
          directFileIds.has(f.id) || (f.parentId && folderIdsToRestore.has(f.parentId))
            ? {
                ...f,
                isTrashed: false,
                parentId:
                  f.parentId && existingFolderIds.has(f.parentId) ? f.parentId : null,
                updatedAt: now,
              }
            : f
        ),
      }),
      `Restored ${targets.length} item${targets.length === 1 ? '' : 's'}`
    );
    setSelectedIds(new Set());
  };

  const requestPermanentDelete = (targets: SelectedItemRef[]) => {
    const label =
      targets.length === 1 ? `"${targets[0].item.name}"` : `${targets.length} selected items`;
    setConfirmState({
      title: 'Delete Permanently?',
      description: `This will permanently remove ${label} from your Google Drive index and delete the stored message chunks from your Telegram channel. This action cannot be undone.`,
      confirmLabel: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        const folderIdsToDelete = new Set<string>();
        for (const t of targets) {
          if (t.kind === 'folder') {
            for (const id of collectDescendantFolderIds(index.folders, t.item.id)) {
              folderIdsToDelete.add(id);
            }
          }
        }
        const directFileIds = new Set(
          targets.filter((t) => t.kind === 'file').map((t) => t.item.id)
        );

        const filesToDelete = index.files.filter(
          (f) => directFileIds.has(f.id) || (f.parentId && folderIdsToDelete.has(f.parentId))
        );

        if (!isDemoMode && filesToDelete.length > 0) {
          const byChannel = new Map<string, number[]>();
          for (const f of filesToDelete) {
            const ch = f.telegramChannelId || tgSettings.channelId || '';
            const ids = byChannel.get(ch) || [];
            for (const c of f.chunks) {
              if (c.messageId) ids.push(c.messageId);
            }
            byChannel.set(ch, ids);
          }
          for (const [channelId, messageIds] of byChannel.entries()) {
            try {
              await deleteTelegramMessages({ channelId, messageIds, settings: tgSettings });
            } catch (err) {
              pushToast(
                'warning',
                'Telegram cleanup partial',
                err instanceof Error ? err.message : undefined
              );
            }
          }
        }

        const deleteFileIds = new Set(filesToDelete.map((f) => f.id));
        commitIndexChange(
          (prev) => ({
            ...prev,
            folders: prev.folders.filter((f) => !folderIdsToDelete.has(f.id)),
            files: prev.files.filter((f) => !deleteFileIds.has(f.id)),
          }),
          `Permanently deleted ${label}`
        );
        setSelectedIds(new Set());
      },
    });
  };

  const requestEmptyTrash = () => {
    const trashedFolders = index.folders
      .filter((f) => f.isTrashed)
      .map((item) => ({ kind: 'folder' as const, item }));
    const trashedFiles = index.files
      .filter((f) => f.isTrashed)
      .map((item) => ({ kind: 'file' as const, item }));
    const allTrashed = [...trashedFolders, ...trashedFiles];
    if (allTrashed.length === 0) return;

    setConfirmState({
      title: 'Empty Trash?',
      description: `Permanently delete all ${allTrashed.length} item(s) in Trash from your Google Drive index and Telegram channel? This cannot be undone.`,
      confirmLabel: 'Empty Trash',
      destructive: true,
      onConfirm: async () => {
        const trashedFileList = index.files.filter((f) => f.isTrashed);
        if (!isDemoMode && trashedFileList.length > 0) {
          const byChannel = new Map<string, number[]>();
          for (const f of trashedFileList) {
            const ch = f.telegramChannelId || tgSettings.channelId || '';
            const ids = byChannel.get(ch) || [];
            for (const c of f.chunks) {
              if (c.messageId) ids.push(c.messageId);
            }
            byChannel.set(ch, ids);
          }
          for (const [channelId, messageIds] of byChannel.entries()) {
            try {
              await deleteTelegramMessages({ channelId, messageIds, settings: tgSettings });
            } catch {
              // ignore individual telegram delete error during empty trash
            }
          }
        }

        commitIndexChange(
          (prev) => ({
            ...prev,
            folders: prev.folders.filter((f) => !f.isTrashed),
            files: prev.files.filter((f) => !f.isTrashed),
          }),
          'Trash emptied'
        );
        setSelectedIds(new Set());
      },
    });
  };

  // Preview & Download resolution
  const resolvePreviewUrl = useCallback(
    async (file: CloudFile): Promise<{ url?: string; textContent?: string }> => {
      if (isDemoMode || file.demoPayloadKey) {
        return getDemoFilePreviewSource(file);
      }
      const streamUrl = await prepareTelegramStreamUrl({
        name: file.name,
        mimeType: file.mimeType,
        chunks: file.chunks,
        settings: tgSettings,
        asDownload: false,
      });
      return { url: streamUrl };
    },
    [isDemoMode, tgSettings]
  );

  const handleDownloadFile = useCallback(
    async (file: CloudFile) => {
      try {
        if (isDemoMode || file.demoPayloadKey) {
          const demo = getDemoFilePreviewSource(file);
          if (demo.url) {
            const a = document.createElement('a');
            a.href = demo.url;
            a.download = file.name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            pushToast('success', `Downloading "${file.name}"`);
          }
          return;
        }

        const downloadUrl = await prepareTelegramStreamUrl({
          name: file.name,
          mimeType: file.mimeType,
          chunks: file.chunks,
          settings: tgSettings,
          asDownload: true,
        });
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        pushToast('success', `Downloading "${file.name}"`);
      } catch (err) {
        pushToast(
          'error',
          'Download failed',
          err instanceof Error ? err.message : undefined
        );
      }
    },
    [isDemoMode, pushToast, tgSettings]
  );

  // Upload execution (real Telegram chunking or Demo simulation)
  const runUploadTask = useCallback(
    async (taskId: string, file: File, targetParentId: string | null) => {
      const controller = new AbortController();
      abortControllersRef.current.set(taskId, controller);
      const plan = computeFileChunkPlan(file.size, CHUNK_SIZE_BYTES);
      const totalParts = plan.length;

      setUploadTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status: 'uploading', currentPart: 1, totalParts } : t
        )
      );

      const virtualFileId = `fil_${crypto.randomUUID().slice(0, 10)}`;

      if (user && !isDemoMode) {
        publishLiveUploadStart(user, {
          id: taskId,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          totalSize: file.size,
          uploadedBytes: 0,
          currentPart: 1,
          totalParts,
          speedBps: 0,
          status: 'uploading',
          parentId: targetParentId,
        }).catch(() => {});
      }

      try {
        if (isDemoMode) {
          let uploaded = 0;
          for (const part of plan) {
            if (controller.signal.aborted) {
              throw new DOMException('Cancelled', 'AbortError');
            }
            await new Promise((r) => setTimeout(r, 260));
            uploaded += part.size;
            setUploadTasks((prev) =>
              prev.map((t) =>
                t.id === taskId
                  ? {
                      ...t,
                      uploadedBytes: uploaded,
                      currentPart: part.partIndex + 1,
                      speedBps: Math.max(part.size * 3.5, 4_500_000),
                    }
                  : t
              )
            );
          }

          const demoKey = `runtime_${virtualFileId}`;
          registerDemoRuntimeFile(demoKey, file);
          const now = new Date().toISOString();
          const newFile: CloudFile = {
            id: virtualFileId,
            name: file.name,
            mimeType: file.type || 'application/octet-stream',
            size: file.size,
            parentId: targetParentId,
            createdAt: now,
            updatedAt: now,
            isStarred: false,
            isTrashed: false,
            telegramChannelId: '-1002948102931',
            isChunked: totalParts > 1,
            chunks: plan.map((p) => ({
              partIndex: p.partIndex,
              messageId: Math.floor(2000 + Math.random() * 7000),
              fileId: `BQACDemo_${virtualFileId}_${p.partIndex}`,
              size: p.size,
            })),
            demoPayloadKey: demoKey,
          };

          setUploadTasks((prev) =>
            prev.map((t) => (t.id === taskId ? { ...t, status: 'syncing' } : t))
          );
          await commitIndexChange((prev) => ({ ...prev, files: [newFile, ...prev.files] }));
          setUploadTasks((prev) =>
            prev.map((t) =>
              t.id === taskId ? { ...t, status: 'completed', uploadedBytes: file.size } : t
            )
          );
          pushToast('success', `Uploaded "${file.name}"`);
          return;
        }

        const tgResult = await uploadFileInChunksToTelegram({
          file,
          virtualFileId,
          settings: tgSettings,
          signal: controller.signal,
          onProgress: (p) => {
            setUploadTasks((prev) =>
              prev.map((t) =>
                t.id === taskId
                  ? {
                      ...t,
                      uploadedBytes: p.uploadedBytes,
                      currentPart: p.currentPart,
                      totalParts: p.totalParts,
                      speedBps: p.speedBps,
                    }
                  : t
              )
            );
            if (user && !isDemoMode) {
              publishLiveUploadProgress(user, {
                id: taskId,
                fileName: file.name,
                mimeType: file.type || 'application/octet-stream',
                totalSize: file.size,
                uploadedBytes: p.uploadedBytes,
                currentPart: p.currentPart,
                totalParts: p.totalParts,
                speedBps: p.speedBps,
                status: 'uploading',
                parentId: targetParentId,
              }).catch(() => {});
            }
          },
        });

        setUploadTasks((prev) =>
          prev.map((t) => (t.id === taskId ? { ...t, status: 'syncing' } : t))
        );

        const now = new Date().toISOString();
        const newFile: CloudFile = {
          id: virtualFileId,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          parentId: targetParentId,
          createdAt: now,
          updatedAt: now,
          isStarred: false,
          isTrashed: false,
          telegramChannelId: tgResult.channelId,
          chunks: tgResult.chunks,
          isChunked: tgResult.isChunked,
        };

        await commitIndexChange((prev) => ({
          ...prev,
          files: [newFile, ...prev.files],
        }));

        setUploadTasks((prev) =>
          prev.map((t) =>
            t.id === taskId ? { ...t, status: 'completed', uploadedBytes: file.size } : t
          )
        );
        if (user && !isDemoMode) {
          publishLiveUploadEnd(user, taskId, 'completed', file.size).catch(() => {});
        }
        pushToast('success', `Uploaded "${file.name}" to Telegram & synced to Drive`);
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        if (user && !isDemoMode) {
          publishLiveUploadEnd(user, taskId, isAbort ? 'cancelled' : 'failed').catch(() => {});
        }
        setUploadTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: isAbort ? 'cancelled' : 'failed',
                  error: isAbort
                    ? 'Cancelled by user'
                    : err instanceof Error
                    ? err.message
                    : 'Upload failed',
                }
              : t
          )
        );
        if (!isAbort) {
          pushToast(
            'error',
            `Failed to upload "${file.name}"`,
            err instanceof Error ? err.message : undefined
          );
        }
      } finally {
        abortControllersRef.current.delete(taskId);
      }
    },
    [commitIndexChange, isDemoMode, pushToast, tgSettings, user]
  );

  const enqueueFilesForUpload = useCallback(
    async (files: File[], preserveRelativeFolders = false) => {
      if (files.length === 0) return;

      const baseParentId = section === 'my-cloud' && category === 'all' ? currentFolderId : null;
      const folderPathToId = new Map<string, string>();
      const newFoldersToCreate: CloudFolder[] = [];
      const fileEntries: Array<{ file: File; parentId: string | null }> = [];

      if (preserveRelativeFolders) {
        const now = new Date().toISOString();
        for (const f of files) {
          const relPath = (f as File & { webkitRelativePath?: string }).webkitRelativePath || '';
          const parts = relPath.split('/').filter(Boolean);
          if (parts.length <= 1) {
            fileEntries.push({ file: f, parentId: baseParentId });
            continue;
          }
          const dirParts = parts.slice(0, -1);
          let parentCursor = baseParentId;
          let pathAccum = '';
          for (const segment of dirParts) {
            pathAccum = pathAccum ? `${pathAccum}/${segment}` : segment;
            if (folderPathToId.has(pathAccum)) {
              parentCursor = folderPathToId.get(pathAccum)!;
            } else {
              const existing = index.folders.find(
                (fld) => !fld.isTrashed && fld.parentId === parentCursor && fld.name === segment
              );
              if (existing) {
                folderPathToId.set(pathAccum, existing.id);
                parentCursor = existing.id;
              } else {
                const newId = `fld_${crypto.randomUUID().slice(0, 8)}`;
                newFoldersToCreate.push({
                  id: newId,
                  name: segment,
                  parentId: parentCursor,
                  createdAt: now,
                  updatedAt: now,
                  isStarred: false,
                  isTrashed: false,
                });
                folderPathToId.set(pathAccum, newId);
                parentCursor = newId;
              }
            }
          }
          fileEntries.push({ file: f, parentId: parentCursor });
        }

        if (newFoldersToCreate.length > 0) {
          await commitIndexChange((prev) => ({
            ...prev,
            folders: [...prev.folders, ...newFoldersToCreate],
          }));
        }
      } else {
        for (const f of files) {
          fileEntries.push({ file: f, parentId: baseParentId });
        }
      }

      const queuedTasks: Array<{ task: UploadTask; parentId: string | null }> = fileEntries.map(
        ({ file, parentId }) => {
          const totalParts = computeFileChunkPlan(file.size, CHUNK_SIZE_BYTES).length;
          return {
            parentId,
            task: {
              id: `upl_${crypto.randomUUID().slice(0, 8)}`,
              fileName: file.name,
              mimeType: file.type || 'application/octet-stream',
              totalSize: file.size,
              uploadedBytes: 0,
              currentPart: 0,
              totalParts,
              speedBps: 0,
              status: 'queued',
              parentId,
              fileRef: file,
            },
          };
        }
      );

      setUploadTasks((prev) => [...prev, ...queuedTasks.map((q) => q.task)]);

      for (const item of queuedTasks) {
        if (item.task.fileRef) {
          await runUploadTask(item.task.id, item.task.fileRef, item.parentId);
        }
      }
    },
    [category, commitIndexChange, currentFolderId, index.folders, runUploadTask, section]
  );

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>, isFolder = false) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length > 0) {
      enqueueFilesForUpload(selected, isFolder);
    }
  };

  const handleSaveStorageSettings = (next: TelegramSettings) => {
    setTgSettings(next);
    try {
      localStorage.setItem(
        SETTINGS_PREF_KEY,
        JSON.stringify({
          useCustomConfig: next.useCustomConfig,
          channelId: next.channelId,
          apiBaseUrl: next.apiBaseUrl,
        })
      );
    } catch {
      // ignore
    }
    pushToast('success', 'Storage settings updated');
  };

  const hasLocalBackup = useMemo(() => {
    const backup = loadLocalIndexBackup();
    return Boolean(backup && (backup.files.length > 0 || backup.folders.length > 0));
  }, []);

  const handleMigrateToDrive = async () => {
    const token = getAccessToken();
    if (!token) {
      pushToast('error', 'Sign in required', 'Please sign in with Google to migrate your index to Drive.');
      return;
    }
    setSyncState('syncing');
    try {
      const handle = await migrateLocalIndexToDrive(token, driveFileId);
      setDriveFileId(handle.driveFileId);
      setIndex(handle.index);
      setSyncState('synced');
      pushToast('success', 'Successfully migrated local index to Google Drive!');
    } catch (err) {
      setSyncState('error');
      pushToast('error', 'Migration failed', err instanceof Error ? err.message : undefined);
      throw err;
    }
  };

  // Selection helpers
  const selectedTargets: SelectedItemRef[] = useMemo(() => {
    const out: SelectedItemRef[] = [];
    for (const f of visibleItems.folders) {
      if (selectedIds.has(f.id)) out.push({ kind: 'folder', item: f });
    }
    for (const f of visibleItems.files) {
      if (selectedIds.has(f.id)) out.push({ kind: 'file', item: f });
    }
    return out;
  }, [selectedIds, visibleItems]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllVisible = (checked: boolean) => {
    if (!checked) {
      setSelectedIds(new Set());
      return;
    }
    const all = new Set<string>();
    for (const f of visibleItems.folders) all.add(f.id);
    for (const f of visibleItems.files) all.add(f.id);
    setSelectedIds(all);
  };

  const telegramConnected =
    isDemoMode ||
    serverDefaultConfigured ||
    (tgSettings.useCustomConfig && Boolean(tgSettings.botToken && tgSettings.channelId));

  const telegramStatusLabel = isDemoMode
    ? 'Demo storage · Ready'
    : tgSettings.useCustomConfig && tgSettings.botToken && tgSettings.channelId
    ? `Custom bot · ${tgSettings.channelId}`
    : serverDefaultConfigured
    ? 'Server Bot · Ready'
    : 'Telegram Bot · Setup needed';

  if (!authReady && !isDemoMode) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading Socializor Cloud...</p>
      </div>
    );
  }

  if (needsAuth && !isDemoMode) {
    return (
      <SignInScreen
        onGoogleSignIn={handleGoogleSignIn}
        onEnterDemo={handleEnterDemo}
        isSigningIn={isSigningIn}
        errorMessage={authError}
        needsReconnectOnly={needsReconnectOnly}
        userEmail={user?.email}
      />
    );
  }

  return (
    <div className="h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Hidden File & Folder Upload Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={(e) => handleFileInputChange(e, false)}
        className="hidden"
        aria-hidden="true"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        onChange={(e) => handleFileInputChange(e, true)}
        className="hidden"
        aria-hidden="true"
      />

      <TopHeader
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        user={user}
        isDemoMode={isDemoMode}
        syncState={syncState}
        remoteActiveCount={remoteActiveCount}
        remoteActiveLabel={remoteActiveLabel}
        onOpenUploadQueue={() => setUploadDrawerOpen((prev) => !prev)}
        onReconnectGoogle={handleGoogleSignIn}
        onSignOut={handleSignOut}
        onOpenStorageSettings={() => setStorageSettingsOpen(true)}
      />

      {/* Remote Upload in Progress Live Banner (Phone sees what PC is currently uploading!) */}
      {remoteActiveCount > 0 && !isDemoMode && (
        <div className="shrink-0 px-4 py-2.5 bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-blue-500/10 border-b border-blue-300 dark:border-blue-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200 min-w-0">
            <RefreshCw className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
            <span className="truncate">
              <strong>Live Upload from another device:</strong> {remoteActiveLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setUploadDrawerOpen(true)}
            className="h-6 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1 shadow-xs transition-colors shrink-0"
          >
            <span>View Live Progress</span>
          </button>
        </div>
      )}

      {/* Migrate Local Index to Google Drive Banner */}
      {hasLocalBackup && !isDemoMode && syncState !== 'synced' && (
        <div className="shrink-0 px-4 py-2.5 bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-900/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200">
            <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              Local file index detected in your browser. Migrate your index to Google Drive to sync across all your devices!
            </span>
          </div>
          <button
            type="button"
            onClick={handleMigrateToDrive}
            className="h-7 px-3 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Migrate to Google Drive</span>
          </button>
        </div>
      )}

      {/* Graceful Token Expiration Banner */}
      {syncState === 'expired' && !isDemoMode && (
        <div className="shrink-0 px-4 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              Your Google Drive token expired. Changes are preserved locally—reconnect to sync.
            </span>
          </div>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            className="h-7 px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reconnect Google Drive</span>
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          isOpenMobile={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          activeSection={section}
          activeCategory={category}
          onSelectSection={(nextSec) => {
            setSection(nextSec);
            setCategory('all');
            setSelectedIds(new Set());
            if (nextSec !== 'my-cloud') {
              setCurrentFolderId(null);
            }
          }}
          onSelectCategory={(nextCat) => {
            setCategory(nextCat);
            if (nextCat !== 'all') setSection('my-cloud');
            setSelectedIds(new Set());
          }}
          onUploadFilesClick={() => fileInputRef.current?.click()}
          onUploadFolderClick={() => folderInputRef.current?.click()}
          onNewFolderClick={() => setNewFolderOpen(true)}
          onOpenStorageSettings={() => setStorageSettingsOpen(true)}
          totalBytesUsed={totalBytesUsed}
          telegramStatusLabel={telegramStatusLabel}
          telegramConnected={telegramConnected}
        />

        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <ExplorerToolbar
            section={section}
            category={category}
            searchQuery={searchQuery}
            breadcrumbs={breadcrumbs}
            onNavigateFolder={(folderId) => {
              setSection('my-cloud');
              setCategory('all');
              setCurrentFolderId(folderId);
              setSelectedIds(new Set());
            }}
            onGoBack={() => {
              const parent = breadcrumbs.length >= 2 ? breadcrumbs[breadcrumbs.length - 2].id : null;
              setCurrentFolderId(parent);
              setSelectedIds(new Set());
            }}
            sortField={sortField}
            sortDirection={sortDirection}
            onSortFieldChange={setSortField}
            onToggleSortDirection={() =>
              setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
            }
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            selectedCount={selectedTargets.length}
            onClearSelection={() => setSelectedIds(new Set())}
            onBulkDownload={() => {
              const files = selectedTargets
                .filter((t): t is { kind: 'file'; item: CloudFile } => t.kind === 'file')
                .map((t) => t.item);
              if (files.length === 0) {
                pushToast('info', 'Select one or more files to download');
                return;
              }
              files.forEach((f) => handleDownloadFile(f));
            }}
            onBulkMove={() => setMoveTargets(selectedTargets)}
            onBulkStar={() => handleToggleStar(selectedTargets)}
            onBulkTrashOrDelete={() =>
              section === 'trash'
                ? requestPermanentDelete(selectedTargets)
                : requestMoveToTrash(selectedTargets)
            }
            onBulkRestore={() => handleRestoreItems(selectedTargets)}
            onEmptyTrash={requestEmptyTrash}
            hasTrashItems={hasTrashItems}
          />

          <FileExplorerView
            folders={visibleItems.folders}
            files={visibleItems.files}
            viewMode={viewMode}
            section={section}
            searchQuery={searchQuery}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelectId}
            onSelectAll={selectAllVisible}
            onOpenFolder={(folder) => {
              if (folder.isTrashed) return;
              setSection('my-cloud');
              setCategory('all');
              setSearchQuery('');
              setCurrentFolderId(folder.id);
              setSelectedIds(new Set());
            }}
            onPreviewFile={(file) => setPreviewFile(file)}
            onOpenContextMenu={(target, position) => setContextMenu({ target, position })}
            onDropFiles={(dropped) => enqueueFilesForUpload(dropped, false)}
            onUploadClick={() => fileInputRef.current?.click()}
          />
        </main>
      </div>

      {/* Floating Overlays */}
      <ContextMenu
        target={contextMenu?.target || null}
        position={contextMenu?.position || null}
        onClose={() => setContextMenu(null)}
        onOpen={(target) => {
          if (target.kind === 'folder') {
            setSection('my-cloud');
            setCategory('all');
            setSearchQuery('');
            setCurrentFolderId(target.item.id);
            setSelectedIds(new Set());
          } else {
            setPreviewFile(target.item);
          }
        }}
        onDownload={(target) => {
          if (target.kind === 'file') handleDownloadFile(target.item);
        }}
        onRename={(target) => setRenameTarget(target)}
        onMove={(target) => setMoveTargets([target])}
        onToggleStar={(target) => handleToggleStar([target])}
        onProperties={(target) => setPropertiesTarget(target)}
        onTrash={(target) => requestMoveToTrash([target])}
        onRestore={(target) => handleRestoreItems([target])}
        onDeletePermanent={(target) => requestPermanentDelete([target])}
      />

      <UploadQueueDrawer
        tasks={uploadTasks}
        remoteTasks={remoteUploads}
        isOpen={uploadDrawerOpen}
        onClose={() => setUploadDrawerOpen(false)}
        onCancelTask={(taskId) => {
          abortControllersRef.current.get(taskId)?.abort();
        }}
        onRetryTask={(taskId) => {
          const found = uploadTasks.find((t) => t.id === taskId);
          if (found?.fileRef) {
            runUploadTask(found.id, found.fileRef, found.parentId);
          }
        }}
        onClearCompleted={() =>
          setUploadTasks((prev) =>
            prev.filter((t) => t.status === 'uploading' || t.status === 'queued' || t.status === 'syncing')
          )
        }
      />

      <FilePreviewModal
        file={previewFile}
        resolvePreviewUrl={resolvePreviewUrl}
        onDownload={handleDownloadFile}
        onClose={() => setPreviewFile(null)}
      />

      <StorageSettingsModal
        isOpen={storageSettingsOpen}
        settings={tgSettings}
        serverDefaultConfigured={serverDefaultConfigured}
        isDemoMode={isDemoMode}
        hasLocalBackup={hasLocalBackup}
        onSave={handleSaveStorageSettings}
        onTestConnection={testTelegramConnection}
        onMigrateToDrive={handleMigrateToDrive}
        onClose={() => setStorageSettingsOpen(false)}
      />

      <NameInputModal
        isOpen={newFolderOpen}
        title="New Folder"
        label="Folder name"
        initialValue="Untitled Folder"
        submitLabel="Create Folder"
        onSubmit={handleCreateFolder}
        onClose={() => setNewFolderOpen(false)}
      />

      <NameInputModal
        isOpen={Boolean(renameTarget)}
        title={renameTarget?.kind === 'folder' ? 'Rename Folder' : 'Rename File'}
        label="New name"
        initialValue={renameTarget?.item.name || ''}
        submitLabel="Rename"
        onSubmit={(newName) => {
          if (renameTarget) handleRenameItem(renameTarget, newName);
        }}
        onClose={() => setRenameTarget(null)}
      />

      <MoveToFolderModal
        isOpen={Boolean(moveTargets)}
        allFolders={index.folders}
        movingFolderIds={
          moveTargets?.filter((t) => t.kind === 'folder').map((t) => t.item.id) || []
        }
        itemCount={moveTargets?.length || 0}
        onMove={(targetParentId) => {
          if (moveTargets) handleMoveItems(moveTargets, targetParentId);
        }}
        onClose={() => setMoveTargets(null)}
      />

      <PropertiesModal
        target={propertiesTarget}
        syncLabel={
          isDemoMode
            ? 'Demo Browser Storage'
            : syncState === 'synced'
            ? 'Synced (socializor_cloud_index.json)'
            : syncState === 'expired'
            ? 'Pending Reconnect'
            : 'Syncing...'
        }
        onClose={() => setPropertiesTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        destructive={confirmState?.destructive}
        onConfirm={() => confirmState?.onConfirm()}
        onClose={() => setConfirmState(null)}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
