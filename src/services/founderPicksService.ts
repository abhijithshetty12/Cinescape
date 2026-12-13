import { collection, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase.ts';
import {
  CINESCAPE_RELEASE,
  FOUNDER_INTRO,
  FOUNDER_PICKS,
  FOUNDER_UID,
  FounderPickTitle,
} from '../config/founder.ts';

export type FounderPickTitles = Record<string, FounderPickTitle[]>;

export type FounderPickMeta = {
  title?: string;
  tagline?: string;
  description?: string;
};

export type FounderPicksState = {
  meta: Record<string, FounderPickMeta>;
  titles: FounderPickTitles;
};

export type FounderContent = {
  note: string[];
  releaseVersion: string;
  releaseTitle: string;
  releaseItems: string[];
};

export const defaultFounderPickTitles = (): FounderPickTitles =>
  Object.fromEntries(FOUNDER_PICKS.map((item) => [item.id, item.titles]));

export const defaultFounderContent = (): FounderContent => ({
  note: [...FOUNDER_INTRO],
  releaseVersion: CINESCAPE_RELEASE.version,
  releaseTitle: CINESCAPE_RELEASE.title,
  releaseItems: [...CINESCAPE_RELEASE.items],
});

const cleanText = (raw: unknown, max: number): string | undefined => {
  if (typeof raw !== 'string') return undefined;
  const value = raw.trim().slice(0, max);
  return value || undefined;
};

const cleanList = (raw: unknown, max: number, maxItems: number): string[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, max) : ''))
    .filter(Boolean)
    .slice(0, maxItems);
};

const normalizeTitle = (raw: any): FounderPickTitle | null => {
  const mediaType = raw?.mediaType === 'tv' ? 'tv' : raw?.mediaType === 'movie' ? 'movie' : null;
  const id = String(raw?.id ?? '').trim();
  const name = String(raw?.name ?? '').trim();
  if (!mediaType || !id || !name) return null;
  return {
    id,
    mediaType,
    name,
    posterPath: typeof raw?.posterPath === 'string' ? raw.posterPath : undefined,
    year: typeof raw?.year === 'string' ? raw.year : undefined,
  };
};

export const subscribeFounderPicks = (
  onData: (state: FounderPicksState) => void,
  onError?: (error: Error) => void,
) =>
  onSnapshot(
    collection(db, 'founderPicks'),
    (snapshot) => {
      const titles = defaultFounderPickTitles();
      const meta: Record<string, FounderPickMeta> = {};
      snapshot.forEach((document) => {
        const data = document.data();
        const nextMeta: FounderPickMeta = {
          title: cleanText(data?.title, 60),
          tagline: cleanText(data?.tagline, 120),
          description: cleanText(data?.description, 240),
        };
        if (nextMeta.title || nextMeta.tagline || nextMeta.description) meta[document.id] = nextMeta;
        if (!Array.isArray(data?.titles)) return;
        titles[document.id] = data.titles
          .map(normalizeTitle)
          .filter((item: FounderPickTitle | null): item is FounderPickTitle => item !== null);
      });
      onData({ meta, titles });
    },
    (error) => onError?.(error as Error),
  );

export const saveFounderPickTitles = async (
  collectionId: string,
  titles: FounderPickTitle[],
): Promise<void> => {
  await setDoc(doc(db, 'founderPicks', collectionId), {
    ownerUid: FOUNDER_UID,
    updatedAt: serverTimestamp(),
    titles: titles.map((item) => ({
      id: item.id,
      mediaType: item.mediaType,
      name: item.name,
      posterPath: item.posterPath ?? '',
      year: item.year ?? '',
    })),
  }, { merge: true });
};

export const saveFounderPickMeta = async (
  collectionId: string,
  meta: FounderPickMeta,
): Promise<void> => {
  await setDoc(doc(db, 'founderPicks', collectionId), {
    ownerUid: FOUNDER_UID,
    updatedAt: serverTimestamp(),
    title: String(meta.title ?? '').trim().slice(0, 60),
    tagline: String(meta.tagline ?? '').trim().slice(0, 120),
    description: String(meta.description ?? '').trim().slice(0, 240),
  }, { merge: true });
};

export const subscribeFounderContent = (
  onData: (content: FounderContent) => void,
  onError?: (error: Error) => void,
) =>
  onSnapshot(
    doc(db, 'founderContent', 'profile'),
    (snapshot) => {
      const base = defaultFounderContent();
      if (!snapshot.exists()) {
        onData(base);
        return;
      }
      const data = snapshot.data();
      const note = cleanList(data?.note, 280, 8);
      const releaseItems = cleanList(data?.releaseItems, 160, 8);
      onData({
        note: note.length ? note : base.note,
        releaseVersion: cleanText(data?.releaseVersion, 16) ?? base.releaseVersion,
        releaseTitle: cleanText(data?.releaseTitle, 60) ?? base.releaseTitle,
        releaseItems: releaseItems.length ? releaseItems : base.releaseItems,
      });
    },
    (error) => onError?.(error as Error),
  );

export const saveFounderContent = async (content: FounderContent): Promise<void> => {
  await setDoc(doc(db, 'founderContent', 'profile'), {
    ownerUid: FOUNDER_UID,
    updatedAt: serverTimestamp(),
    note: cleanList(content.note, 280, 8),
    releaseVersion: String(content.releaseVersion ?? '').trim().slice(0, 16),
    releaseTitle: String(content.releaseTitle ?? '').trim().slice(0, 60),
    releaseItems: cleanList(content.releaseItems, 160, 8),
  });
};
