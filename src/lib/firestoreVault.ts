import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { ArchiveItem, MediaKind, ProceduralPreset, ScrapeSource } from '../types/archive';
import { db, handleFirestoreError, OperationType } from './firebase';

function sanitizeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `plate-${Date.now()}`;
}

function clampStr(val: string | undefined, max: number, fallback = ''): string {
  const cleaned = (val ?? '').trim().slice(0, max);
  return cleaned || fallback;
}

function clampScore(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function canSyncToFirestore(item: ArchiveItem): boolean {
  if (item.imageUrl && item.imageUrl.startsWith('data:') && item.imageUrl.length > 1900) {
    return false;
  }
  return true;
}

export function canStoreUrlInStreamCatalog(item: ArchiveItem): boolean {
  return Boolean(
    item.imageUrl &&
      /^https?:\/\//i.test(item.imageUrl) &&
      item.imageUrl.length >= 8 &&
      item.imageUrl.length <= 2000
  );
}

function docToArchiveItem(id: string, data: Record<string, unknown>, savedOverride?: boolean): ArchiveItem {
  return {
    id: String(data.id ?? id),
    indexNumber: Number(data.indexNumber ?? 1),
    title: String(data.title ?? 'Untitled Plate'),
    creator: String(data.creator ?? 'Archive'),
    kind: (data.kind as MediaKind) || 'still',
    source: (data.source as ScrapeSource) || 'curated',
    sourceLabel: String(data.sourceLabel ?? 'Archive'),
    sourceUrl: data.sourceUrl ? String(data.sourceUrl) : undefined,
    creditUrl: data.creditUrl ? String(data.creditUrl) : undefined,
    imageUrl: data.imageUrl ? String(data.imageUrl) : undefined,
    proceduralPreset: data.proceduralPreset
      ? (String(data.proceduralPreset) as ProceduralPreset)
      : undefined,
    aspectRatio: String(data.aspectRatio ?? '4/3'),
    palette: Array.isArray(data.palette)
      ? data.palette.slice(0, 5).map(String)
      : ['#09090B', '#27272A', '#71717A', '#D4D4D8', '#FAFAFA'],
    metrics: {
      score: Number(data.score ?? 80),
      contrast: Number(data.contrast ?? 80),
      complexity: Number(data.complexity ?? 80),
      chroma: Number(data.chroma ?? 60),
      symmetry: Number(data.symmetry ?? 75),
      method: 'pixel-canvas',
    },
    tags: Array.isArray(data.tags) ? data.tags.slice(0, 8).map(String) : [],
    curatedAt: String(data.curatedAt ?? new Date().toISOString()),
    saved: savedOverride !== undefined ? savedOverride : Boolean(data.saved),
  };
}

export function subscribeStreamPlates(
  onData: (items: ArchiveItem[]) => void,
  onFatalError: (err: Error) => void
): Unsubscribe {
  const path = 'streamPlates';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    limit(400)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const plates: ArchiveItem[] = snapshot.docs.map((d) =>
        docToArchiveItem(d.id, d.data() as Record<string, unknown>, false)
      );
      onData(plates);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createStreamPlateInFirestore(
  uid: string,
  item: ArchiveItem
): Promise<void> {
  if (!canStoreUrlInStreamCatalog(item)) return;
  const safeId = sanitizeId(item.id);
  const path = `streamPlates/${safeId}`;

  const payload: Record<string, unknown> = {
    id: safeId,
    ownerUid: uid,
    isPublic: true,
    indexNumber: Math.max(0, Math.round(item.indexNumber)),
    title: clampStr(item.title, 120, 'Untitled Plate'),
    creator: clampStr(item.creator, 100, 'Archive'),
    kind: item.kind,
    source: item.source,
    sourceLabel: clampStr(item.sourceLabel, 60, 'Archive'),
    imageUrl: item.imageUrl,
    aspectRatio: clampStr(item.aspectRatio, 16, '4/3'),
    palette: item.palette.slice(0, 5).map((hex) => clampStr(hex, 16, '#18181B')),
    score: clampScore(item.metrics.score),
    contrast: clampScore(item.metrics.contrast),
    complexity: clampScore(item.metrics.complexity),
    chroma: clampScore(item.metrics.chroma),
    symmetry: clampScore(item.metrics.symmetry),
    tags: item.tags.slice(0, 8).map((t) => clampStr(t, 40)).filter(Boolean),
    curatedAt: clampStr(item.curatedAt, 40, new Date().toISOString()),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (item.sourceUrl && item.sourceUrl.length <= 1000) {
    payload.sourceUrl = item.sourceUrl;
  }
  if (item.creditUrl && item.creditUrl.length <= 1000) {
    payload.creditUrl = item.creditUrl;
  }

  try {
    await setDoc(doc(db, 'streamPlates', safeId), payload);
  } catch {
    // Doc may already exist (streamPlates is immutable once created by another curator)
  }
}

export async function deleteStreamPlateFromFirestore(plateId: string): Promise<void> {
  const safeId = sanitizeId(plateId);
  const path = `streamPlates/${safeId}`;
  try {
    await deleteDoc(doc(db, 'streamPlates', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserPlates(
  uid: string,
  onData: (items: ArchiveItem[]) => void,
  onFatalError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/plates`;
  const q = query(
    collection(db, 'users', uid, 'plates'),
    where('ownerUid', '==', uid)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const plates: ArchiveItem[] = snapshot.docs.map((d) =>
        docToArchiveItem(d.id, d.data() as Record<string, unknown>)
      );
      onData(plates);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createPlateInFirestore(uid: string, item: ArchiveItem): Promise<void> {
  if (!canSyncToFirestore(item)) return;
  const safeId = sanitizeId(item.id);
  const path = `users/${uid}/plates/${safeId}`;

  const payload: Record<string, unknown> = {
    id: safeId,
    ownerUid: uid,
    indexNumber: Math.max(0, Math.round(item.indexNumber)),
    title: clampStr(item.title, 120, 'Untitled Plate'),
    creator: clampStr(item.creator, 100, 'Archive'),
    kind: item.kind,
    source: item.source,
    sourceLabel: clampStr(item.sourceLabel, 60, 'Archive'),
    aspectRatio: clampStr(item.aspectRatio, 16, '4/3'),
    palette: item.palette.slice(0, 5).map((hex) => clampStr(hex, 16, '#18181B')),
    score: clampScore(item.metrics.score),
    contrast: clampScore(item.metrics.contrast),
    complexity: clampScore(item.metrics.complexity),
    chroma: clampScore(item.metrics.chroma),
    symmetry: clampScore(item.metrics.symmetry),
    tags: item.tags.slice(0, 8).map((t) => clampStr(t, 40)).filter(Boolean),
    saved: Boolean(item.saved),
    curatedAt: clampStr(item.curatedAt, 40, new Date().toISOString()),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (item.sourceUrl && item.sourceUrl.length <= 1000) {
    payload.sourceUrl = item.sourceUrl;
  }
  if (item.creditUrl && item.creditUrl.length <= 1000) {
    payload.creditUrl = item.creditUrl;
  }
  if (item.imageUrl && item.imageUrl.length <= 2000) {
    payload.imageUrl = item.imageUrl;
  }
  if (item.proceduralPreset && item.proceduralPreset.length <= 64) {
    payload.proceduralPreset = item.proceduralPreset;
  }

  try {
    await setDoc(doc(db, 'users', uid, 'plates', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePlateSavedInFirestore(
  uid: string,
  plateId: string,
  saved: boolean
): Promise<void> {
  const safeId = sanitizeId(plateId);
  const path = `users/${uid}/plates/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'plates', safeId), {
      saved,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePlateFromFirestore(
  uid: string,
  plateId: string
): Promise<void> {
  const safeId = sanitizeId(plateId);
  const path = `users/${uid}/plates/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'plates', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
