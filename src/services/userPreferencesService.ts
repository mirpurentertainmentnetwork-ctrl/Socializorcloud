import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { ViewMode } from '../types/cloud';

export interface UserPreferences {
  theme: 'light' | 'dark';
  viewMode: ViewMode;
}

export async function loadOrCreateUserPreferences(
  user: User,
  defaults: UserPreferences
): Promise<UserPreferences> {
  const docPath = `users/${user.uid}`;
  const docRef = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      const theme = data.theme === 'dark' ? 'dark' : 'light';
      const viewMode: ViewMode = data.viewMode === 'grid' ? 'grid' : 'list';
      return { theme, viewMode };
    }

    const email = (user.email || '').trim().slice(0, 320);
    if (!email || !user.emailVerified) {
      return defaults;
    }

    const displayName = (user.displayName || '').trim().slice(0, 120);
    const payload: Record<string, unknown> = {
      uid: user.uid,
      email,
      theme: defaults.theme,
      viewMode: defaults.viewMode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (displayName) {
      payload.displayName = displayName;
    }

    await setDoc(docRef, payload);
    return defaults;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function updateUserPreferences(
  user: User,
  updates: Partial<UserPreferences>
): Promise<void> {
  if (!user.emailVerified) return;
  const docPath = `users/${user.uid}`;
  const docRef = doc(db, 'users', user.uid);

  const safeUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.theme === 'light' || updates.theme === 'dark') {
    safeUpdates.theme = updates.theme;
  }
  if (updates.viewMode === 'list' || updates.viewMode === 'grid') {
    safeUpdates.viewMode = updates.viewMode;
  }

  try {
    await updateDoc(docRef, safeUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}
