import type { CloudFile, SocializorIndex } from '../types/cloud';
import { validateAndNormalizeIndex } from '../utils/cloudLogic';

const DEMO_STORAGE_KEY = 'socializor_demo_index_v1';

const DEMO_TEXT_MAP: Record<string, { mimeType: string; content: string }> = {
  'readme-md': {
    mimeType: 'text/markdown',
    content: `# Socializor Cloud Architecture\n\n- Storage Engine: Telegram Channel via Bot API (sendDocument, 18 MB chunking)\n- Directory Index: Per-user JSON index stored in Google Drive appDataFolder\n- Privacy: No server-side user database; your Drive owns your folder tree.\n`,
  },
  'invoice-q4': {
    mimeType: 'text/plain',
    content: `INVOICE #SC-2026-0419\nIssued: Dec 01, 2026\nClient: Northwind Logistics\nService: Cloud Archive & Bandwidth Tier\nTotal: $1,240.00\nStatus: Paid\n`,
  },
  'deploy-yaml': {
    mimeType: 'text/yaml',
    content: `service: socializor-cloud\nruntime: nodejs22\nregion: asia-southeast1\nchunk_size_mb: 18\ncompression: none\n`,
  },
};

function createDemoSvgDataUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0f172a"/>
        <stop offset="100%" stop-color="#1e3a8a"/>
      </linearGradient>
    </defs>
    <rect width="960" height="540" fill="url(#bg)"/>
    <rect x="80" y="70" width="800" height="400" rx="16" fill="#ffffff" fill-opacity="0.06" stroke="#93c5fd" stroke-opacity="0.3"/>
    <circle cx="240" cy="220" r="64" fill="#3b82f6" fill-opacity="0.35"/>
    <path d="M160 360 L300 240 L430 330 L560 200 L760 360 Z" fill="#60a5fa" fill-opacity="0.5"/>
    <text x="120" y="425" fill="#e2e8f0" font-family="system-ui, sans-serif" font-size="22" font-weight="600">Socializor Cloud — Sample Uncompressed Asset</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_RUNTIME_BLOBS = new Map<string, string>();

export function registerDemoRuntimeFile(key: string, file: File): void {
  const url = URL.createObjectURL(file);
  DEMO_RUNTIME_BLOBS.set(key, url);
}

export function getDemoFilePreviewSource(file: CloudFile): {
  url?: string;
  textContent?: string;
} {
  if (file.demoPayloadKey && DEMO_RUNTIME_BLOBS.has(file.demoPayloadKey)) {
    return { url: DEMO_RUNTIME_BLOBS.get(file.demoPayloadKey) };
  }
  if (file.demoPayloadKey && DEMO_TEXT_MAP[file.demoPayloadKey]) {
    const entry = DEMO_TEXT_MAP[file.demoPayloadKey];
    const blob = new Blob([entry.content], { type: entry.mimeType });
    return {
      url: URL.createObjectURL(blob),
      textContent: entry.content,
    };
  }
  if (file.demoPayloadKey === 'hero-diagram') {
    return { url: createDemoSvgDataUrl() };
  }
  // Fallback synthetic sample blob for binary/audio/video demo items
  const fallbackBlob = new Blob(
    [`Sample demo payload for ${file.name} (${file.size} bytes metadata)`],
    { type: file.mimeType || 'application/octet-stream' }
  );
  return { url: URL.createObjectURL(fallbackBlob) };
}

export function createSeedDemoIndex(): SocializorIndex {
  const now = Date.now();
  const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

  return {
    version: 1,
    updatedAt: iso(1),
    folders: [
      {
        id: 'fld_work',
        name: 'Work',
        parentId: null,
        createdAt: iso(4200),
        updatedAt: iso(120),
        isStarred: true,
        isTrashed: false,
      },
      {
        id: 'fld_invoices',
        name: 'Invoices',
        parentId: 'fld_work',
        createdAt: iso(3000),
        updatedAt: iso(60),
        isStarred: false,
        isTrashed: false,
      },
      {
        id: 'fld_media',
        name: 'Media Vault',
        parentId: null,
        createdAt: iso(2800),
        updatedAt: iso(300),
        isStarred: false,
        isTrashed: false,
      },
      {
        id: 'fld_backups',
        name: 'Server Backups',
        parentId: null,
        createdAt: iso(1500),
        updatedAt: iso(900),
        isStarred: false,
        isTrashed: false,
      },
    ],
    files: [
      {
        id: 'fil_arch_md',
        name: 'Architecture_Notes.md',
        mimeType: 'text/markdown',
        size: 1842,
        parentId: null,
        createdAt: iso(600),
        updatedAt: iso(25),
        isStarred: true,
        isTrashed: false,
        telegramChannelId: '-1002948102931',
        isChunked: false,
        chunks: [{ partIndex: 0, messageId: 1042, fileId: 'BQACAgQAAxkBAAIBDemo01', size: 1842 }],
        demoPayloadKey: 'readme-md',
      },
      {
        id: 'fil_diagram_svg',
        name: 'Cloud_Topology_Diagram.svg',
        mimeType: 'image/svg+xml',
        size: 48290,
        parentId: null,
        createdAt: iso(480),
        updatedAt: iso(40),
        isStarred: false,
        isTrashed: false,
        telegramChannelId: '-1002948102931',
        isChunked: false,
        chunks: [{ partIndex: 0, messageId: 1043, fileId: 'BQACAgQAAxkBAAIBDemo02', size: 48290 }],
        demoPayloadKey: 'hero-diagram',
      },
      {
        id: 'fil_cloudrun_yml',
        name: 'cloudrun-service.yaml',
        mimeType: 'text/yaml',
        size: 940,
        parentId: 'fld_work',
        createdAt: iso(320),
        updatedAt: iso(90),
        isStarred: false,
        isTrashed: false,
        telegramChannelId: '-1002948102931',
        isChunked: false,
        chunks: [{ partIndex: 0, messageId: 1044, fileId: 'BQACAgQAAxkBAAIBDemo03', size: 940 }],
        demoPayloadKey: 'deploy-yaml',
      },
      {
        id: 'fil_invoice_txt',
        name: 'Invoice_SC_2026_0419.txt',
        mimeType: 'text/plain',
        size: 2150,
        parentId: 'fld_invoices',
        createdAt: iso(240),
        updatedAt: iso(60),
        isStarred: true,
        isTrashed: false,
        telegramChannelId: '-1002948102931',
        isChunked: false,
        chunks: [{ partIndex: 0, messageId: 1045, fileId: 'BQACAgQAAxkBAAIBDemo04', size: 2150 }],
        demoPayloadKey: 'invoice-q4',
      },
      {
        id: 'fil_raw_video',
        name: 'Product_Keynote_4K_Master.mkv',
        mimeType: 'video/x-matroska',
        size: 58_720_256, // 56 MB -> demonstrates 4 automatic 18MB chunks!
        parentId: 'fld_media',
        createdAt: iso(2000),
        updatedAt: iso(310),
        isStarred: false,
        isTrashed: false,
        telegramChannelId: '-1002948102931',
        isChunked: true,
        chunks: [
          { partIndex: 0, messageId: 1050, fileId: 'BQACAgQAAxkBAAIBDemo05a', size: 18_874_368 },
          { partIndex: 1, messageId: 1051, fileId: 'BQACAgQAAxkBAAIBDemo05b', size: 18_874_368 },
          { partIndex: 2, messageId: 1052, fileId: 'BQACAgQAAxkBAAIBDemo05c', size: 18_874_368 },
          { partIndex: 3, messageId: 1053, fileId: 'BQACAgQAAxkBAAIBDemo05d', size: 2_097_152 },
        ],
      },
      {
        id: 'fil_podcast_mp3',
        name: 'Engineering_Sync_Recording.mp3',
        mimeType: 'audio/mpeg',
        size: 14_250_000,
        parentId: 'fld_media',
        createdAt: iso(1900),
        updatedAt: iso(510),
        isStarred: false,
        isTrashed: false,
        telegramChannelId: '-1002948102931',
        isChunked: false,
        chunks: [{ partIndex: 0, messageId: 1054, fileId: 'BQACAgQAAxkBAAIBDemo06', size: 14_250_000 }],
      },
      {
        id: 'fil_backup_zip',
        name: 'Postgres_Snapshot_2026_12.zip',
        mimeType: 'application/zip',
        size: 42_991_616,
        parentId: 'fld_backups',
        createdAt: iso(1400),
        updatedAt: iso(900),
        isStarred: false,
        isTrashed: false,
        telegramChannelId: '-1002948102931',
        isChunked: true,
        chunks: [
          { partIndex: 0, messageId: 1060, fileId: 'BQACAgQAAxkBAAIBDemo07a', size: 18_874_368 },
          { partIndex: 1, messageId: 1061, fileId: 'BQACAgQAAxkBAAIBDemo07b', size: 18_874_368 },
          { partIndex: 2, messageId: 1062, fileId: 'BQACAgQAAxkBAAIBDemo07c', size: 5_242_880 },
        ],
      },
      {
        id: 'fil_old_draft',
        name: 'Deprecated_Draft_v1.pdf',
        mimeType: 'application/pdf',
        size: 1_240_000,
        parentId: null,
        createdAt: iso(5000),
        updatedAt: iso(1800),
        isStarred: false,
        isTrashed: true,
        telegramChannelId: '-1002948102931',
        isChunked: false,
        chunks: [{ partIndex: 0, messageId: 1011, fileId: 'BQACAgQAAxkBAAIBDemo08', size: 1_240_000 }],
      },
    ],
  };
}

export function loadDemoIndex(): SocializorIndex {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      return validateAndNormalizeIndex(JSON.parse(raw));
    }
  } catch {
    // ignore corrupted local storage
  }
  const seed = createSeedDemoIndex();
  saveDemoIndex(seed);
  return seed;
}

export function saveDemoIndex(index: SocializorIndex): SocializorIndex {
  const payload = { ...index, updatedAt: new Date().toISOString() };
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
  return payload;
}
