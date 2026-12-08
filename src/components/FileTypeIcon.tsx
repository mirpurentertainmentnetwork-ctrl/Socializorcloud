import {
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  File as FileIcon,
  Folder,
} from 'lucide-react';
import { categorizeMimeType } from '../utils/cloudLogic';

interface FileTypeIconProps {
  isFolder?: boolean;
  mimeType?: string;
  fileName?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function FileTypeIcon({
  isFolder = false,
  mimeType = '',
  fileName = '',
  size = 'md',
}: FileTypeIconProps) {
  const dim = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-10 h-10' : 'w-5 h-5';

  if (isFolder) {
    return <Folder className={`${dim} text-amber-500 fill-amber-400/25 shrink-0`} />;
  }

  const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : '';
  const category = categorizeMimeType(mimeType, fileName);

  if (category === 'images') {
    return <FileImage className={`${dim} text-sky-600 dark:text-sky-400 shrink-0`} />;
  }
  if (category === 'videos') {
    return <FileVideo className={`${dim} text-indigo-600 dark:text-indigo-400 shrink-0`} />;
  }
  if (category === 'audio') {
    return <FileAudio className={`${dim} text-teal-600 dark:text-teal-400 shrink-0`} />;
  }
  if (['csv', 'xls', 'xlsx'].includes(ext) || mimeType.includes('spreadsheet')) {
    return <FileSpreadsheet className={`${dim} text-emerald-600 dark:text-emerald-400 shrink-0`} />;
  }
  if (['ts', 'tsx', 'js', 'jsx', 'json', 'yaml', 'yml', 'py', 'html', 'css', 'sql', 'sh'].includes(ext)) {
    return <FileCode2 className={`${dim} text-slate-600 dark:text-slate-300 shrink-0`} />;
  }
  if (category === 'documents') {
    return <FileText className={`${dim} text-blue-600 dark:text-blue-400 shrink-0`} />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext) || mimeType.includes('zip') || mimeType.includes('archive')) {
    return <FileArchive className={`${dim} text-orange-600 dark:text-orange-400 shrink-0`} />;
  }
  return <FileIcon className={`${dim} text-slate-500 dark:text-slate-400 shrink-0`} />;
}
