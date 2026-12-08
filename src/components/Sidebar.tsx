import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Clock,
  FileText,
  FolderPlus,
  FolderUp,
  HardDrive,
  Image as ImageIcon,
  Music,
  Plus,
  Settings,
  Star,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { CategoryFilter, NavSection } from '../types/cloud';
import { formatBytes } from '../utils/cloudLogic';

interface SidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  activeSection: NavSection;
  activeCategory: CategoryFilter;
  onSelectSection: (section: NavSection) => void;
  onSelectCategory: (category: CategoryFilter) => void;
  onUploadFilesClick: () => void;
  onUploadFolderClick: () => void;
  onNewFolderClick: () => void;
  onOpenStorageSettings: () => void;
  totalBytesUsed: number;
  telegramStatusLabel: string;
  telegramConnected: boolean;
}

export function Sidebar({
  isOpenMobile,
  onCloseMobile,
  activeSection,
  activeCategory,
  onSelectSection,
  onSelectCategory,
  onUploadFilesClick,
  onUploadFolderClick,
  onNewFolderClick,
  onOpenStorageSettings,
  totalBytesUsed,
  telegramStatusLabel,
  telegramConnected,
}: SidebarProps) {
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const navItems: Array<{ id: NavSection; label: string; icon: typeof HardDrive }> = [
    { id: 'my-cloud', label: 'My Cloud', icon: HardDrive },
    { id: 'recent', label: 'Recent', icon: Clock },
    { id: 'starred', label: 'Starred', icon: Star },
    { id: 'trash', label: 'Trash', icon: Trash2 },
  ];

  const categories: Array<{
    id: Exclude<CategoryFilter, 'all'>;
    label: string;
    icon: typeof ImageIcon;
  }> = [
    { id: 'images', label: 'Images', icon: ImageIcon },
    { id: 'videos', label: 'Videos', icon: Video },
    { id: 'audio', label: 'Audio', icon: Music },
    { id: 'documents', label: 'Documents', icon: FileText },
    { id: 'archives', label: 'Archives & Others', icon: Archive },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800 w-64 select-none">
      {/* Mobile Drawer Header */}
      <div className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
        <span className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
          Navigation
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary + New Action */}
      <div className="p-3.5" ref={newMenuRef}>
        <div className="relative">
          <button
            type="button"
            onClick={() => setNewMenuOpen((prev) => !prev)}
            aria-expanded={newMenuOpen}
            className="w-full h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>New</span>
          </button>

          {newMenuOpen && (
            <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg py-1.5 z-40">
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onUploadFilesClick();
                }}
                className="w-full px-3.5 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
              >
                <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Upload Files</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onUploadFolderClick();
                }}
                className="w-full px-3.5 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
              >
                <FolderUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Upload Folder</span>
              </button>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onNewFolderClick();
                }}
                className="w-full px-3.5 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
              >
                <FolderPlus className="w-4 h-4 text-amber-500" />
                <span>New Folder</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Scrollable Navigation + Categories */}
      <nav aria-label="Primary cloud navigation" className="flex-1 overflow-y-auto px-2.5 space-y-5">
        <div className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeCategory === 'all' && activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                className={`w-full h-9 px-3 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors ${
                  isActive
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div>
          <p className="px-3 mb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            Categories
          </p>
          <div className="space-y-0.5">
            {categories.map((cat) => {
              const Icon = cat.icon;
              const isActive = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(isActive ? 'all' : cat.id);
                    onCloseMobile();
                  }}
                  className={`w-full h-9 px-3 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors ${
                    isActive
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Bottom Storage Settings & Usage */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <button
          type="button"
          onClick={() => {
            onOpenStorageSettings();
            onCloseMobile();
          }}
          className="w-full px-3 py-2 rounded-lg text-left border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5 text-slate-500" />
              Storage Settings
            </span>
          </div>
          <p
            className={`mt-1 text-xs truncate ${
              telegramConnected
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {telegramStatusLabel}
          </p>
        </button>

        <div className="px-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          <p className="font-medium text-slate-800 dark:text-slate-200">
            Unlimited Telegram Storage
          </p>
          <p className="mt-0.5">{formatBytes(totalBytesUsed)} used</p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Rail */}
      <aside className="hidden lg:block shrink-0 h-full">{sidebarContent}</aside>

      {/* Mobile Collapsible Drawer */}
      {isOpenMobile && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full shadow-xl">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
}
