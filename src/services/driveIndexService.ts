import type { SocializorIndex } from '../types/cloud';
import { createEmptyIndex, validateAndNormalizeIndex } from '../utils/cloudLogic';
import { parseJsonResponse } from '../utils/httpJson';

const INDEX_FILE_NAME = 'socializor_cloud_index.json';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';

export class DriveTokenExpiredError extends Error {
  constructor(message = 'Google Drive session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'DriveTokenExpiredError';
  }
}

export interface DriveIndexHandle {
  driveFileId: string;
  index: SocializorIndex;
}

async function driveFetch(url: string, accessToken: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new DriveTokenExpiredError();
  }
  return res;
}

export async function findOrCreateDriveIndex(accessToken: string): Promise<DriveIndexHandle> {
  const query = encodeURIComponent(`name = '${INDEX_FILE_NAME}' and trashed = false`);
  const listRes = await driveFetch(
    `${DRIVE_FILES_URL}?spaces=appDataFolder&fields=files(id,name,modifiedTime)&q=${query}`,
    accessToken
  );

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Failed to query Google Drive appDataFolder: ${errText}`);
  }

  const listJson = await parseJsonResponse<{ files?: Array<{ id: string; name: string }> }>(
    listRes,
    'Google Drive index lookup'
  );
  const existing = listJson.files?.[0];

  if (existing?.id) {
    const mediaRes = await driveFetch(
      `${DRIVE_FILES_URL}/${encodeURIComponent(existing.id)}?alt=media`,
      accessToken
    );
    if (!mediaRes.ok) {
      throw new Error('Failed to read socializor_cloud_index.json from Google Drive.');
    }
    const raw = await parseJsonResponse<unknown>(mediaRes, 'Google Drive index read');
    return {
      driveFileId: existing.id,
      index: validateAndNormalizeIndex(raw),
    };
  }

  // Create initial index file inside appDataFolder
  const initialIndex = createEmptyIndex();
  const metadata = {
    name: INDEX_FILE_NAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  };

  const boundary = 'socializor_boundary_' + Math.random().toString(36).slice(2);
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(initialIndex)}\r\n` +
    `--${boundary}--`;

  const createRes = await driveFetch(`${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id`, accessToken, {
    method: 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Failed to create Drive index file: ${errText}`);
  }

  const created = await parseJsonResponse<{ id: string }>(
    createRes,
    'Google Drive index creation'
  );
  return {
    driveFileId: created.id,
    index: initialIndex,
  };
}

export async function saveDriveIndex(
  accessToken: string,
  driveFileId: string,
  index: SocializorIndex
): Promise<SocializorIndex> {
  const payload: SocializorIndex = {
    ...index,
    updatedAt: new Date().toISOString(),
  };

  const updateRes = await driveFetch(
    `${DRIVE_UPLOAD_URL}/${encodeURIComponent(driveFileId)}?uploadType=media`,
    accessToken,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text();
    throw new Error(`Failed to sync index to Google Drive: ${errText}`);
  }

  return payload;
}
