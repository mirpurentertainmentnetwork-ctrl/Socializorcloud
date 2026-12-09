import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CloudIndexSyncSignal,
  RemoteLiveUploadTask,
  SocializorIndex,
  UploadTask,
} from '../types/cloud';
import { calculateTotalBytesUsed } from '../utils/cloudLogic';

const DEVICE_ID_KEY = 'socializor_device_id_v1';

export function getLocalDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const nextId = 'dev_' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(DEVICE_ID_KEY, nextId);
    return nextId;
  } catch {
    return 'dev_unknown';
  }
}

export function getLocalDeviceName(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';
  let os = 'PC';
  if (/android/i.test(ua)) os = 'Android Phone';
  else if (/iphone/i.test(ua)) os = 'iPhone';
  else if (/ipad/i.test(ua)) os = 'iPad';
  else if (/macintosh|mac os x/i.test(ua)) os = 'Mac';
  else if (/windows/i.test(ua)) os = 'Windows PC';
  else if (/linux/i.test(ua)) os = 'Linux PC';

  let browser = '';
  if (/edg/i.test(ua)) browser = 'Edge';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';

  return browser ? `${os} (${browser})` : os;
}

const progressThrottleMap = new Map<string, { lastSentMs: number; lastPart: number }>();

export async function publishLiveUploadStart(
  user: User,
  task: UploadTask
): Promise<void> {
  if (!user.emailVerified) return;
  const docPath = `users/${user.uid}/liveUploads/${task.id}`;
  const docRef = doc(db, 'users', user.uid, 'liveUploads', task.id);

  try {
    const payload = {
      id: task.id,
      userId: user.uid,
      fileName: task.fileName.slice(0, 255),
      fileSize: Math.max(0, task.totalSize),
      uploadedBytes: 0,
      currentPart: Math.max(0, task.currentPart),
      totalParts: Math.max(1, task.totalParts),
      speedBps: 0,
      status: 'uploading' as const,
      deviceName: getLocalDeviceName(),
      deviceId: getLocalDeviceId(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(docRef, payload);
    progressThrottleMap.set(task.id, { lastSentMs: Date.now(), lastPart: task.currentPart });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function publishLiveUploadProgress(
  user: User,
  task: UploadTask
): Promise<void> {
  if (!user.emailVerified) return;
  const now = Date.now();
  const tracker = progressThrottleMap.get(task.id);
  const partChanged = tracker ? tracker.lastPart !== task.currentPart : true;
  const timeElapsed = tracker ? now - tracker.lastSentMs : 9999;

  // Send update at most once every 1.5s unless part index transitioned
  if (!partChanged && timeElapsed < 1500) {
    return;
  }

  const docPath = `users/${user.uid}/liveUploads/${task.id}`;
  const docRef = doc(db, 'users', user.uid, 'liveUploads', task.id);

  try {
    await updateDoc(docRef, {
      uploadedBytes: Math.min(task.totalSize, Math.max(0, task.uploadedBytes)),
      currentPart: Math.max(0, task.currentPart),
      totalParts: Math.max(1, task.totalParts),
      speedBps: Math.round(Math.max(0, task.speedBps)),
      status: task.status === 'completed' ? 'completed' : 'uploading',
      updatedAt: serverTimestamp(),
    });
    progressThrottleMap.set(task.id, { lastSentMs: now, lastPart: task.currentPart });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function publishLiveUploadEnd(
  user: User,
  taskId: string,
  status: 'completed' | 'failed' | 'cancelled',
  totalSize?: number
): Promise<void> {
  if (!user.emailVerified) return;
  progressThrottleMap.delete(taskId);
  const docPath = `users/${user.uid}/liveUploads/${taskId}`;
  const docRef = doc(db, 'users', user.uid, 'liveUploads', taskId);

  try {
    const safeUpdates: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (status === 'completed' && typeof totalSize === 'number') {
      safeUpdates.uploadedBytes = totalSize;
    }
    await updateDoc(docRef, safeUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function publishIndexSyncSignal(
  user: User,
  index: SocializorIndex,
  lastAction: string
): Promise<void> {
  if (!user.emailVerified) return;
  const docPath = `users/${user.uid}/cloudIndex/current`;
  const docRef = doc(db, 'users', user.uid, 'cloudIndex', 'current');

  try {
    const activeFiles = index.files.filter((f) => !f.isTrashed);
    const payload = {
      userId: user.uid,
      version: (index.version || 1) + 1,
      filesCount: activeFiles.length,
      totalBytes: calculateTotalBytesUsed(activeFiles),
      lastAction: lastAction.slice(0, 200),
      updatedByDevice: getLocalDeviceName(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export function subscribeToLiveUploads(
  user: User,
  onTasksUpdate: (tasks: RemoteLiveUploadTask[]) => void
): Unsubscribe {
  const collectionRef = collection(db, 'users', user.uid, 'liveUploads');
  const q = query(collectionRef, orderBy('updatedAt', 'desc'), limit(30));
  const myDeviceId = getLocalDeviceId();

  return onSnapshot(
    q,
    (snapshot) => {
      const tasks: RemoteLiveUploadTask[] = [];
      snapshot.forEach((d) => {
        const raw = d.data();
        const updatedAtTimestamp = raw.updatedAt as Timestamp | undefined;
        const createdAtTimestamp = raw.createdAt as Timestamp | undefined;
        const updatedIso = updatedAtTimestamp?.toDate?.()
          ? updatedAtTimestamp.toDate().toISOString()
          : new Date().toISOString();
        const createdIso = createdAtTimestamp?.toDate?.()
          ? createdAtTimestamp.toDate().toISOString()
          : updatedIso;

        tasks.push({
          id: d.id,
          userId: raw.userId || user.uid,
          fileName: raw.fileName || 'Untitled',
          fileSize: Number(raw.fileSize) || 0,
          uploadedBytes: Number(raw.uploadedBytes) || 0,
          currentPart: Number(raw.currentPart) || 0,
          totalParts: Number(raw.totalParts) || 1,
          speedBps: Number(raw.speedBps) || 0,
          status: raw.status || 'uploading',
          deviceName: raw.deviceName || 'Remote Device',
          deviceId: raw.deviceId || '',
          createdAt: createdIso,
          updatedAt: updatedIso,
          isRemote: raw.deviceId !== myDeviceId,
        });
      });
      onTasksUpdate(tasks);
    },
    (err) => {
      console.warn('Failed to subscribe to live uploads:', err);
    }
  );
}

export function subscribeToCloudIndexSync(
  user: User,
  onRemoteSignal: (signal: CloudIndexSyncSignal) => void
): Unsubscribe {
  const docRef = doc(db, 'users', user.uid, 'cloudIndex', 'current');
  const myDeviceName = getLocalDeviceName();

  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      const updatedTimestamp = data.updatedAt as Timestamp | undefined;
      const updatedIso = updatedTimestamp?.toDate?.()
        ? updatedTimestamp.toDate().toISOString()
        : new Date().toISOString();

      const signal: CloudIndexSyncSignal = {
        userId: data.userId || user.uid,
        version: Number(data.version) || 1,
        filesCount: Number(data.filesCount) || 0,
        totalBytes: Number(data.totalBytes) || 0,
        lastAction: data.lastAction || '',
        updatedByDevice: data.updatedByDevice || '',
        updatedAt: updatedIso,
      };

      // Only trigger if updated by another device
      if (signal.updatedByDevice && signal.updatedByDevice !== myDeviceName) {
        onRemoteSignal(signal);
      }
    },
    (err) => {
      console.warn('Failed to subscribe to cloud index sync signals:', err);
    }
  );
}
