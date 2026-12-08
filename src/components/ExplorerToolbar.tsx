import {
  ArrowLeft,
  ArrowUpDown,
  ChevronRight,
  Download,
  FolderInput,
  LayoutGrid,
  List,
  RotateCcw,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CategoryFilter,
  CloudFolder,
  NavSection,
  SortDirection,
  SortField,
  ViewMode,
} from '../types/cloud';

interface ExplorerToolbarProps {
  section: NavSection;
  category: CategoryFilter;
  searchQuery: string;
  breadcrumbs: CloudFolder[];
  onNavigateFolder: (folderId: string | null) => void;
  onGoBack: () => void;
  sortField: SortField;
  sortDirection: SortDirection;
  onSortFieldChange: (field: SortField) => void;
  onToggleSortDirection: () => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  selectedCount: number;
  onClearSelection: () => void;
  onBulkDownload: () => void;
  onBulkMove: () => void;
  onBulkStar: () => void;
  onBulkTrashOrDelete: () => void;
  onBulkRestore: () => void;
  onEmptyTrash: () => void;
  hasTrashItems: boolean;
}

const SECTION_LABELS: Record<NavSection, string> = {
  'my-cloud': 'My Cloud',
  recent: 'Recent',
  starred: 'Starred',
  trash: 'Trash',
};

const CATEGORY_LABELS: Record<Exclude<CategoryFilter, 'all'>, string> = {
  images: 'Images',
  videos: 'Videos',
  audio: 'Audio',
  documents: 'Documents',
  archives: 'Archives & Others',
};

export function ExplorerToolbar({
  section,
  category,
  searchQuery,
  breadcrumbs,
  onNavigateFolder,
  onGoBack,
  sortField,
  sortDirection,
  onSortFieldChange,
  onToggleSortDirection,
  viewMode,
  onViewModeChange,
  selectedCount,
  onClearSelection,
  onBulkDownload,
  onBulkMove,
  onBulkStar,
  onBulkTrashOrDelete,
  onBulkRestore,
  onEmptyTrash,
  hasTrashItems,
}: ExplorerToolbarProps) {
  const canGoBack =
    category === 'all' && section === 'my-cloud' && !searchQuery.trim() && breadcrumbs.length > 0;

  return (
    <div className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        {/* Left: Back Button + Breadcrumbs */}
        <div className="flex items-center gap-1.5 min-w-0 w-full sm:w-auto sm:flex-1">
          {canGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              aria-label="Go up one folder"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          {searchQuery.trim() ? (
            <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Search results for "{searchQuery.trim()}"
            </h1>
          ) : category !== 'all' ? (
            <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              Category: {CATEGORY_LABELS[category]}
            </h1>
          ) : section !== 'my-cloud' ? (
            <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {SECTION_LABELS[section]}
            </h1>
          ) : (
            <nav aria-label="Folder breadcrumb" className="flex items-center gap-1 min-w-0 overflow-x-auto">
              <button
                type="button"
                onClick={() => onNavigateFolder(null)}
                className={`px-2 py-1 rounded-md text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  breadcrumbs.length === 0
                    ? 'text-slate-900 dark:text-slate-100 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                My Cloud
              </button>

              {breadcrumbs.map((folder, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <div key={folder.id} className="flex items-center gap-1 shrink-0">
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                    <button
                      type="button"
                      onClick={() => onNavigateFolder(folder.id)}
                      className={`px-2 py-1 rounded-md text-sm whitespace-nowrap max-w-44 truncate transition-colors ${
                        isLast
                          ? 'text-slate-900 dark:text-slate-100 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {folder.name}
                    </button>
                  </div>
                );
              })}
            </nav>
          )}
        </div>

        {/* Right: Sort & View Controls (plus Empty Trash in Trash view) */}
        <div className="flex items-center gap-2 shrink-0">
          {section === 'trash' && hasTrashItems && (
            <button
              type="button"
              onClick={onEmptyTrash}
              className="h-8 px-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              Empty Trash
            </button>
          )}

          <div className="flex items-center gap-1">
            <label htmlFor="sort-field-select" className="sr-only">
              Sort by
            </label>
            <select
              id="sort-field-select"
              value={sortField}
              onChange={(e) => onSortFieldChange(e.target.value as SortField)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none focus:border-blue-500"
            >
              <option value="name">Name</option>
              <option value="updatedAt">Date Modified</option>
              <option value="size">Size</option>
              <option value="type">Type</option>
            </select>
            <button
              type="button"
              onClick={onToggleSortDirection}
              aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
              title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            role="group"
            aria-label="View mode"
            className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <button
              type="button"
              onClick={() => onViewModeChange('list')}
              aria-label="Details list view"
              aria-pressed={viewMode === 'list'}
              className={`h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">List</span>
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('grid')}
              aria-label="Thumbnail grid view"
              aria-pressed={viewMode === 'grid'}
              className={`h-7 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Grid</span>
            </button>
          </div>
        </div>
      </div>

      {/* Contextual Bulk Action Bar */}
      {selectedCount > 0 && (
        <div
          data-testid="bulk-action-bar"
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900/70"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Clear selection"
              className="p-1 rounded text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-semibold text-blue-900 dark:text-blue-100 tabular-nums">
              {selectedCount} selected
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {section === 'trash' ? (
              <>
                <button
                  type="button"
                  onClick={onBulkRestore}
                  className="h-7 px-2.5 rounded-md text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore
                </button>
                <button
                  type="button"
                  onClick={onBulkTrashOrDelete}
                  className="h-7 px-2.5 rounded-md text-xs font-medium bg-red-600 hover:bg-red-700 text-white flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Permanently
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onBulkDownload}
                  className="h-7 px-2.5 rounded-md text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={onBulkMove}
                  className="h-7 px-2.5 rounded-md text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <FolderInput className="w-3.5 h-3.5" />
                  Move
                </button>
                <button
                  type="button"
                  onClick={onBulkStar}
                  className="h-7 px-2.5 rounded-md text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <Star className="w-3.5 h-3.5" />
                  Star
                </button>
                <button
                  type="button"
                  onClick={onBulkTrashOrDelete}
                  className="h-7 px-2.5 rounded-md text-xs font-medium bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Move to Trash
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
