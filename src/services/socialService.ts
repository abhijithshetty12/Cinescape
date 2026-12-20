import type { User } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  documentId,
  deleteDoc,
  doc,
  endAt,
  getDoc,
  getCountFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  startAfter,
  startAt,
  where,
  Unsubscribe,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../config/firebase.ts';
import { slugify } from '../utils/routes.ts';

export interface PublicProfileRecord {
  ownerUid: string;
  profileVisibility?: 'public' | 'private';
  displayName: string;
  username: string;
  profileSlug?: string;
  avatarUrl: string | null;
  bio?: string;
  location?: string;
  followersCount?: number;
  followingCount?: number;
  tasteSharingEnabled?: boolean;
  showcaseEnabled?: boolean;
  memberSinceYear?: string;
  tasteMatchPercent?: number;
  matchedTitleCount?: number;
  profileBannerUrl?: string;
  profileBannerTitle?: string;
  profileScenePosition?: 'top' | 'center' | 'bottom';
  profileLinks?: Array<{ label: string; url: string }>;
  favouriteMedia?: Array<{ id: string; title: string; posterPath: string; mediaType: SharedMediaType }>;
  favouriteTalents?: Array<{ id: string; name: string; profilePath: string }>;
  topFiveFilms?: Array<{ id: string; title: string; posterPath: string; mediaType: SharedMediaType; year?: string }>;
  topFiveShows?: Array<{ id: string; title: string; posterPath: string; mediaType: SharedMediaType; year?: string }>;
  topFiveActors?: Array<{ id: string; name: string; profilePath: string }>;
  recentlyWatched?: Array<{ id: string; title: string; posterPath: string; mediaType: SharedMediaType; watchedDate: unknown }>;
  highestRated?: Array<{ id: string; title: string; posterPath: string; mediaType: SharedMediaType; rating: number }>;
  seenCount?: number;
  verdictCount?: number;
  queuedCount?: number;
  averageRating?: number;
}

export interface FollowingRecord extends PublicProfileRecord {
  id?: string;
  followedAt?: unknown;
}

export interface SharedWatchlistMeta {
  ownerUid: string;
  enabled: boolean;
  listName: string;
  updatedAt?: unknown;
}

export type SharedMediaType = 'movie' | 'tv';

export interface SharedWatchlistItem {
  id: string;
  movieId: number;
  mediaType: SharedMediaType;
  title: string;
  posterPath: string;
  releaseDate?: string;
  genres: string[];
  addedAt?: unknown;
}

export interface SocialActivity {
  id: string;
  type: 'shared_watchlist_item_added' | 'title_watched' | 'review_written' | 'rating_added' | 'title_favorited' | 'watchlist_added' | 'list_created' | 'list_shared';
  actorUid: string;
  actorName: string;
  title: string;
  movieId: number;
  mediaType: SharedMediaType;
  posterPath?: string;
  listName?: string;
  folderId?: string;
  profileVisibility?: 'public' | 'private';
  visibility?: 'public' | 'private' | 'unlisted';
  rating?: number;
  review?: string;
  talentId?: string;
  createdAt?: unknown;
}

export interface SharedListDirectoryRecord {
  ownerUid: string;
  profileVisibility?: 'public' | 'private';
  folderId: string;
  ownerName: string;
  avatarUrl: string | null;
  listName: string;
  visibility?: 'public' | 'private' | 'unlisted';
  description: string;
  coverImage?: string | null;
  coverBackdrops?: string[];
  coverMode?: string;
  itemCount: number;
  likeCount?: number;
  updatedAt?: unknown;
}

export interface SharedCollectionLikeState {
  liked: boolean;
  count: number;
}

export class SocialServiceError extends Error {
  code: 'user-not-found' | 'self-follow' | 'already-following' | 'sharing-disabled';

  constructor(code: SocialServiceError['code'], message: string) {
    super(message);
    this.name = 'SocialServiceError';
    this.code = code;
  }
}

export type SocialActivityInput = Omit<SocialActivity, 'id' | 'actorUid' | 'actorName' | 'createdAt'>;

const SEARCH_RESULT_LIMIT = 10;
export const SHARED_LIST_ID = 'main';
export const SHARED_LIST_NAME = 'Shared watchlist';

const profileRef = (uid: string) => doc(db, 'users', uid);
const publicProfilesRef = collection(db, 'publicProfiles');
const publicProfileRef = (uid: string) => doc(db, 'publicProfiles', uid);
const followingCollectionRef = (uid: string) => collection(db, 'users', uid, 'following');
const followingRef = (viewerUid: string, ownerUid: string) => doc(db, 'users', viewerUid, 'following', ownerUid);
const followersCollectionRef = (uid: string) => collection(db, 'users', uid, 'followers');
const followerRef = (ownerUid: string, followerUid: string) => doc(db, 'users', ownerUid, 'followers', followerUid);
const sharedMetaRef = (ownerUid: string) => doc(db, 'users', ownerUid, 'sharedWatchlists', SHARED_LIST_ID);
const sharedItemsRef = (ownerUid: string) => collection(db, 'users', ownerUid, 'sharedWatchlists', SHARED_LIST_ID, 'items');
const sharedItemRef = (ownerUid: string, itemId: string) => doc(db, 'users', ownerUid, 'sharedWatchlists', SHARED_LIST_ID, 'items', itemId);
const activityCollectionRef = (ownerUid: string) => collection(db, 'users', ownerUid, 'activity');
const socialFeedRef = (eventId: string) => doc(db, 'socialFeed', eventId);
const sharedListDirectoryRef = (ownerUid: string) => doc(db, 'sharedListDirectory', ownerUid);
const memberDirectoryRef = collection(db, 'memberDirectory');
const memberDirectoryDoc = (uid: string) => doc(db, 'memberDirectory', uid);
const sharedCollectionsRef = collection(db, 'sharedCollections');
const sharedCollectionLikeCollectionRef = (collectionId: string) => collection(db, 'sharedCollectionLikes', collectionId, 'members');
const sharedCollectionLikeRef = (collectionId: string, memberUid: string) => doc(db, 'sharedCollectionLikes', collectionId, 'members', memberUid);

export const recordSocialActivity = async (ownerUid: string, actorName: string, event: SocialActivityInput) => {
  const profileSnapshot = await getDoc(publicProfileRef(ownerUid));
  if (!profileSnapshot.exists() || profileSnapshot.data().profileVisibility === 'private') return;
  const ownerEventRef = doc(activityCollectionRef(ownerUid));
  const feedEventRef = socialFeedRef(ownerEventRef.id);
  const payload = {
    ...event,
    actorUid: ownerUid,
    actorName: actorName || 'Cinescape Member',
    profileVisibility: 'public',
    createdAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.set(ownerEventRef, payload);
  batch.set(feedEventRef, payload);
  await batch.commit();
};

const toTimestamp = (value: unknown): Timestamp | null => {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? Timestamp.fromDate(value) : null;
  if (typeof (value as { toDate?: unknown })?.toDate === 'function') {
    const date = (value as { toDate: () => Date }).toDate();
    return Number.isFinite(date.getTime()) ? Timestamp.fromDate(date) : null;
  }
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime()) ? Timestamp.fromDate(parsed) : null;
  }
  return null;
};

export type LibraryActivityKind = 'watch' | 'rating' | 'review' | 'favourite' | 'favourite-talent';

const LIBRARY_COLLECTIONS: Array<[string, LibraryActivityKind]> = [
  ['history', 'watch'],
  ['ratings', 'rating'],
  ['reviews', 'review'],
  ['favouriteMedia', 'favourite'],
  ['favouriteTalents', 'favourite-talent'],
];

const libraryEventId = (uid: string, kind: LibraryActivityKind, id: string) => `${uid}_${kind}_${id}`.replace(/[\\/\s]/g, '_');

const libraryEventDate = (kind: LibraryActivityKind, data: Record<string, any>) => {
  if (kind === 'watch') return data.watchedDate ?? data.timestamp;
  if (kind === 'rating') return data.timestamp ?? data.ratedAt ?? data.createdAt ?? data.updatedAt;
  if (kind === 'review') return data.timestamp ?? data.createdAt ?? data.updatedAt;
  return data.addedAt ?? data.createdAt ?? data.timestamp;
};

const buildLibraryEvent = (
  uid: string,
  actorName: string,
  kind: LibraryActivityKind,
  id: string,
  data: Record<string, any>,
  useNowWhenUndated: boolean,
): { id: string; payload: Record<string, unknown> } | null => {
  const talentId = String(data.talentId ?? data.id ?? id.replace(/^talent-/, '')).replace(/^talent-/, '');
  const rawMovieId = kind === 'favourite-talent'
    ? talentId
    : data.movieId ?? data.mediaId ?? data.id ?? id.replace(/^(movie|tv|talent)-/, '');
  const movieId = Number(rawMovieId);
  if (!Number.isFinite(movieId) || movieId <= 0) return null;
  const createdAt = toTimestamp(libraryEventDate(kind, data)) ?? (useNowWhenUndated ? Timestamp.now() : null);
  if (!createdAt) return null;
  const posterPath = typeof data.posterPath === 'string' ? data.posterPath : typeof data.poster_path === 'string' ? data.poster_path : '';
  const title = kind === 'favourite-talent'
    ? String(data.name || 'Unknown Talent').slice(0, 160)
    : String(data.title || data.name || 'Untitled').slice(0, 160);
  const payload: Record<string, unknown> = {
    type: kind === 'watch' ? 'title_watched' : kind === 'rating' ? 'rating_added' : kind === 'review' ? 'review_written' : 'title_favorited',
    actorUid: uid,
    actorName: actorName || 'Cinescape Member',
    title,
    movieId: Math.round(movieId),
    mediaType: kind === 'favourite-talent' ? 'movie' : data.mediaType === 'tv' || data.type === 'tv' ? 'tv' : 'movie',
    ...(posterPath ? { posterPath: posterPath.slice(0, 300) } : {}),
    profileVisibility: 'public',
    createdAt,
  };
  if (kind === 'rating') {
    const rating = Number(data.rating ?? data.value);
    if (!Number.isFinite(rating)) return null;
    payload.rating = Math.min(10, Math.max(0, rating));
  }
  if (kind === 'review') {
    const review = String(data.content ?? data.review ?? '').trim().slice(0, 400);
    if (review) payload.review = review;
  }
  if (kind === 'favourite-talent') {
    if (!talentId) return null;
    payload.talentId = talentId.slice(0, 32);
  }
  return { id: libraryEventId(uid, kind, id), payload };
};

export const publishOwnLibraryActivity = async (user: User): Promise<void> => {
  const profileSnapshot = await getDoc(publicProfileRef(user.uid));
  if (!profileSnapshot.exists() || profileSnapshot.data().profileVisibility === 'private') return;
  const actorName = String(profileSnapshot.data().displayName || user.displayName || 'Cinescape Member').slice(0, 80);
  const readLibrary = (name: string) => getDocs(query(collection(db, 'users', user.uid, name), limit(20))).catch(() => null);
  const snapshots = await Promise.all(LIBRARY_COLLECTIONS.map(([name]) => readLibrary(name)));
  const events = new Map<string, Record<string, unknown>>();
  snapshots.forEach((snapshot, index) => {
    const kind = LIBRARY_COLLECTIONS[index][1];
    snapshot?.docs.forEach((entry) => {
      const event = buildLibraryEvent(user.uid, actorName, kind, entry.id, entry.data(), false);
      if (event) events.set(event.id, event.payload);
    });
  });
  if (!events.size) return;
  const batch = writeBatch(db);
  events.forEach((event, eventId) => batch.set(socialFeedRef(eventId), event));
  await batch.commit();
};

export const startLibraryActivityPublisher = (user: User): Unsubscribe => {
  let active = true;
  const stops: Unsubscribe[] = [];
  LIBRARY_COLLECTIONS.forEach(([name, kind]) => {
    let previous: Map<string, string> | null = null;
    stops.push(onSnapshot(
      collection(db, 'users', user.uid, name),
      (snapshot) => {
        const next = new Map<string, string>();
        snapshot.docs.forEach((entry) => next.set(entry.id, JSON.stringify(entry.data())));
        const firstRun = previous === null;
        const prior = previous ?? new Map<string, string>();
        previous = next;
        if (firstRun || !active) return;
        const changed = snapshot.docs.filter((entry) => prior.get(entry.id) !== next.get(entry.id));
        const removedIds = Array.from(prior.keys()).filter((id) => !next.has(id));
        if (!changed.length && !removedIds.length) return;
        void (async () => {
          const profileSnapshot = await getDoc(publicProfileRef(user.uid)).catch(() => null);
          if (!active || !profileSnapshot?.exists() || profileSnapshot.data().profileVisibility === 'private') return;
          const actorName = String(profileSnapshot.data().displayName || user.displayName || 'Cinescape Member').slice(0, 80);
          const batch = writeBatch(db);
          let writes = 0;
          changed.forEach((entry) => {
            const event = buildLibraryEvent(user.uid, actorName, kind, entry.id, entry.data(), true);
            if (!event) return;
            batch.set(socialFeedRef(event.id), event.payload);
            writes += 1;
          });
          for (const id of removedIds) {
            const mirrorRef = socialFeedRef(libraryEventId(user.uid, kind, id));
            const mirrorSnapshot = await getDoc(mirrorRef).catch(() => null);
            if (mirrorSnapshot?.exists()) {
              batch.delete(mirrorRef);
              writes += 1;
            }
          }
          if (writes) await batch.commit().catch(() => undefined);
        })();
      },
      () => undefined,
    ));
  });
  return () => {
    active = false;
    stops.forEach((stop) => stop());
  };
};

const timestampOf = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  if (typeof (value as { toMillis?: unknown })?.toMillis === 'function') return (value as { toMillis: () => number }).toMillis();
  if (typeof (value as { toDate?: unknown })?.toDate === 'function') return (value as { toDate: () => Date }).toDate().getTime();
  if (typeof value === 'string') {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const normalizeSearchTerm = (value: string) => value.trim().replace(/^@/, '').toLowerCase();

const createProfileSearchTokens = (...values: string[]) => {
  const tokens = new Set<string>();
  values.forEach((value) => {
    const normalized = normalizeSearchTerm(value);
    [normalized, ...(normalized.match(/[a-z0-9]+/g) || [])].forEach((part) => {
      const bounded = part.slice(0, 32);
      for (let length = 2; length <= bounded.length; length += 1) tokens.add(bounded.slice(0, length));
    });
  });
  return Array.from(tokens).slice(0, 250);
};

const readPublicProfile = async (user: User): Promise<PublicProfileRecord> => {
  const snapshot = await getDoc(profileRef(user.uid));
  const data = snapshot.exists() ? snapshot.data() : {};
  const username = typeof data.handle === 'string' ? data.handle.trim().replace(/^@/, '').slice(0, 32) : '';
  const displayName = String(data.username || data.displayName || data.name || user.displayName || 'Cinescape user').trim().slice(0, 100);
  const profileVisibility: 'public' | 'private' = data.profileVisibility === 'private' ? 'private' : 'public';
  return {
    ownerUid: user.uid,
    profileVisibility,
    displayName: displayName || 'Cinescape user',
    username,
    avatarUrl: typeof data.photoDataUrl === 'string' && data.photoDataUrl ? data.photoDataUrl : user.photoURL || null,
    bio: typeof data.bio === 'string' ? data.bio.slice(0, 280) : '',
    location: typeof data.location === 'string' ? data.location.slice(0, 100) : '',
    tasteSharingEnabled: data.profileVisibility !== 'private',
    showcaseEnabled: data.profileVisibility !== 'private',
    profileBannerUrl: typeof data.profileBannerUrl === 'string' ? data.profileBannerUrl : '',
    profileBannerTitle: typeof data.profileBannerTitle === 'string' ? data.profileBannerTitle.slice(0, 100) : '',
    profileScenePosition: ['top', 'center', 'bottom'].includes(data.profileScenePosition) ? data.profileScenePosition : 'center',
    profileLinks: Array.isArray(data.profileLinks) ? data.profileLinks.filter((link: any) => link && typeof link.label === 'string' && typeof link.url === 'string' && /^https?:\/\//i.test(link.url)).slice(0, 10).map((link: any) => ({ label: link.label.slice(0, 40), url: link.url.slice(0, 300) })) : [],
  };
};

export const syncPublicDirectoryProfile = async (user: User): Promise<PublicProfileRecord> => {
  const ownSnapshot = await getDoc(profileRef(user.uid));
  const ownData = ownSnapshot.data() || {};
  const needsVisibilityMigration = !('profileVisibility' in ownData);
  if (needsVisibilityMigration) await setDoc(profileRef(user.uid), { profileVisibility: 'public' }, { merge: true });
  const profile = await readPublicProfile(user);
  const profileVisibility = profile.profileVisibility === 'private' ? 'private' : 'public';
  const profileIsPublic = profileVisibility === 'public';
  const showcaseEnabled = profileIsPublic;
  const [currentDirectory, followingSnapshot, favouriteMediaSnapshot, favouriteTalentSnapshot, recentSnapshot, ratingsSnapshot, userSnapshot, historyCountSnapshot, watchlistCountSnapshot] = await Promise.all([
    getDoc(publicProfileRef(user.uid)),
    getDocs(followingCollectionRef(user.uid)),
    showcaseEnabled ? getDocs(query(collection(db, 'users', user.uid, 'favouriteMedia'), limit(100))) : Promise.resolve(null),
    showcaseEnabled ? getDocs(query(collection(db, 'users', user.uid, 'favouriteTalents'), limit(100))) : Promise.resolve(null),
    showcaseEnabled ? getDocs(query(collection(db, 'users', user.uid, 'history'), orderBy('watchedDate', 'desc'), limit(20))) : Promise.resolve(null),
    showcaseEnabled ? getDocs(collection(db, 'users', user.uid, 'ratings')) : Promise.resolve(null),
    showcaseEnabled ? getDoc(profileRef(user.uid)) : Promise.resolve(null),
    showcaseEnabled ? getCountFromServer(collection(db, 'users', user.uid, 'history')) : Promise.resolve(null),
    showcaseEnabled ? getCountFromServer(collection(db, 'users', user.uid, 'watchlist')) : Promise.resolve(null),
  ]);
  const historySnapshot = profileIsPublic
    ? await getDocs(query(collection(db, 'users', user.uid, 'history'), limit(500)))
    : null;
  const tasteKeys = historySnapshot ? Array.from(new Set(historySnapshot.docs.map((entry) => {
    const data = entry.data();
    const movieId = Number(data.movieId ?? data.mediaId ?? data.id ?? entry.id);
    const mediaType = data.mediaType === 'tv' || data.type === 'tv' ? 'tv' : 'movie';
    return Number.isFinite(movieId) && movieId > 0 ? `${mediaType}-${movieId}` : '';
  }).filter(Boolean))).slice(0, 500) : [];
  const mediaFrom = (entry: { id: string; data: () => Record<string, any> }) => {
    const data = entry.data();
    const rawId = data.movieId ?? data.mediaId ?? data.id ?? entry.id.replace(/^(movie|tv)-/, '');
    const rawType = data.mediaType ?? data.type ?? (entry.id.startsWith('tv-') ? 'tv' : 'movie');
    const id = String(rawId ?? '');
    if (!id || !/^\d+$/.test(id)) return null;
    return { id, title: String(data.title ?? data.name ?? 'Untitled').slice(0, 160), posterPath: String(data.posterPath ?? data.poster_path ?? data.poster ?? '').slice(0, 300), mediaType: rawType === 'tv' ? 'tv' as const : 'movie' as const };
  };
  const favouriteMedia = favouriteMediaSnapshot ? favouriteMediaSnapshot.docs.map(mediaFrom).filter((item): item is NonNullable<typeof item> => item !== null) : [];
  const favouriteTalents = favouriteTalentSnapshot ? favouriteTalentSnapshot.docs.map((entry) => {
    const data = entry.data();
    return { id: String(data.talentId ?? data.id ?? entry.id).slice(0, 32), name: String(data.name ?? 'Talent').slice(0, 120), profilePath: String(data.profilePath ?? data.profile_path ?? '').slice(0, 300) };
  }) : [];
  const userData = userSnapshot?.data() || {};
  const topFiveCatalog = userData.topFiveCatalog && typeof userData.topFiveCatalog === 'object' ? userData.topFiveCatalog : {};
  const topFiveTalentCatalog = userData.topFiveTalentCatalog && typeof userData.topFiveTalentCatalog === 'object' ? userData.topFiveTalentCatalog : {};
  const findTopFive = (ids: unknown, mediaType: 'movie' | 'tv') => Array.isArray(ids) ? ids.slice(0, 5).map((value) => {
    const id = String(value);
    const stored = topFiveCatalog[`${mediaType}-${id}`] || favouriteMedia.find((item) => item.id === id && item.mediaType === mediaType);
    return stored ? { id, title: String(stored.title || 'Untitled').slice(0, 160), posterPath: String(stored.posterPath || '').slice(0, 300), mediaType, year: String(stored.year || '').slice(0, 4) } : null;
  }).filter((item): item is NonNullable<typeof item> => item !== null) : [];
  const topFiveActors = Array.isArray(userData.topFiveActorIds) ? userData.topFiveActorIds.slice(0, 5).map((value: unknown) => {
    const id = String(value);
    const talent = topFiveTalentCatalog[id] || favouriteTalents.find((item) => item.id === id);
    return talent ? { id, name: String(talent.name || 'Talent').slice(0, 120), profilePath: String(talent.profilePath || '').slice(0, 300) } : null;
  }).filter((item: { id: string; name: string; profilePath: string } | null): item is { id: string; name: string; profilePath: string } => item !== null) : [];
  const recentlyWatched = recentSnapshot ? recentSnapshot.docs.map((entry) => {
    const item = mediaFrom(entry);
    return item ? { ...item, watchedDate: entry.data().watchedDate || null } : null;
  }).filter((item): item is NonNullable<typeof item> => item !== null) : [];
  const highestRated = ratingsSnapshot ? ratingsSnapshot.docs.map((entry) => {
    const item = mediaFrom(entry);
    return item ? { ...item, rating: Math.max(0, Math.min(10, Number(entry.data().rating || 0))) } : null;
  }).filter((item): item is NonNullable<typeof item> => item !== null).sort((left, right) => right.rating - left.rating).slice(0, 10) : [];
  const averageRating = ratingsSnapshot?.size ? Number((ratingsSnapshot.docs.reduce((sum, entry) => sum + Number(entry.data().rating || 0), 0) / ratingsSnapshot.size).toFixed(1)) : 0;
  const showcase = showcaseEnabled ? {
    profileBannerUrl: typeof profile.profileBannerUrl === 'string' ? profile.profileBannerUrl.slice(0, 150000) : '',
    profileBannerTitle: typeof profile.profileBannerTitle === 'string' ? profile.profileBannerTitle.slice(0, 100) : '',
    profileScenePosition: profile.profileScenePosition || 'center',
    memberSinceYear: user.metadata.creationTime ? String(new Date(user.metadata.creationTime).getFullYear()) : '',
    profileLinks: profile.profileLinks || [],
    favouriteMedia,
    favouriteTalents,
    topFiveFilms: findTopFive(userData.topFiveFilmIds, 'movie'),
    topFiveShows: findTopFive(userData.topFiveShowIds, 'tv'),
    topFiveActors,
    recentlyWatched,
    highestRated,
    seenCount: historyCountSnapshot?.data().count || 0,
    verdictCount: ratingsSnapshot?.size || 0,
    queuedCount: watchlistCountSnapshot?.data().count || 0,
    averageRating,
  } : {
    profileBannerUrl: '', profileBannerTitle: '', profileScenePosition: 'center', memberSinceYear: '', profileLinks: [], favouriteMedia: [], favouriteTalents: [], topFiveFilms: [], topFiveShows: [], topFiveActors: [], recentlyWatched: [], highestRated: [], seenCount: 0, verdictCount: 0, queuedCount: 0, averageRating: 0,
  };
  const memberSinceYear = user.metadata.creationTime ? String(new Date(user.metadata.creationTime).getFullYear()) : '';
  await Promise.all([
    setDoc(publicProfileRef(user.uid), {
      ...profile,
      profileVisibility,
      displayNameSearch: normalizeSearchTerm(profile.displayName),
      profileSlug: slugify(profile.displayName),
      usernameSearch: normalizeSearchTerm(profile.username),
      searchTokens: createProfileSearchTokens(profile.displayName, profile.username),
      followersCount: Number(currentDirectory.data()?.followersCount || 0),
      followingCount: followingSnapshot.size,
      tasteSharingEnabled: profileIsPublic,
      tasteKeys,
      showcaseEnabled,
      ...showcase,
      updatedAt: serverTimestamp(),
    }),
    setDoc(memberDirectoryDoc(user.uid), {
      ownerUid: user.uid,
      displayName: profile.displayName,
      username: profile.username,
      avatarUrl: profile.avatarUrl,
      memberSinceYear,
      profileVisibility,
      updatedAt: serverTimestamp(),
    }),
  ]);
  if (needsVisibilityMigration) await syncVisibilityDocuments(user.uid, 'public');
  if (profileIsPublic) void publishOwnLibraryActivity(user).catch(() => undefined);
  return profile;
};

const syncVisibilityDocuments = async (uid: string, visibility: 'public' | 'private') => {
  let collectionCursor: QueryDocumentSnapshot | null = null;
  while (true) {
    let listQuery = query(sharedCollectionsRef, where('ownerUid', '==', uid), orderBy(documentId()), limit(100));
    if (collectionCursor) listQuery = query(listQuery, startAfter(collectionCursor));
    const snapshot = await getDocs(listQuery);
    if (snapshot.empty) break;
    const batch = writeBatch(db);
    snapshot.docs.forEach((entry) => batch.update(entry.ref, { profileVisibility: visibility }));
    await batch.commit();
    collectionCursor = snapshot.docs[snapshot.docs.length - 1];
  }
  let activityCursor: QueryDocumentSnapshot | null = null;
  while (true) {
    let feedQuery = query(collection(db, 'socialFeed'), where('actorUid', '==', uid), orderBy(documentId()), limit(50));
    if (activityCursor) feedQuery = query(feedQuery, startAfter(activityCursor));
    const snapshot = await getDocs(feedQuery);
    if (snapshot.empty) break;
    const batch = writeBatch(db);
    snapshot.docs.forEach((entry) => batch.update(entry.ref, { profileVisibility: visibility }));
    await batch.commit();
    activityCursor = snapshot.docs[snapshot.docs.length - 1];
  }
};

export const setMemberProfileVisibility = async (user: User, visibility: 'public' | 'private') => {
  const uid = user.uid;
  await setDoc(profileRef(uid), { profileVisibility: visibility }, { merge: true });
  const directorySnapshot = await getDoc(publicProfileRef(uid));
  if (directorySnapshot.exists()) {
    await setDoc(publicProfileRef(uid), { profileVisibility: visibility }, { merge: true });
  }
  await syncVisibilityDocuments(uid, visibility).catch(() => undefined);
  try {
    await syncPublicDirectoryProfile(user);
  } catch (error) {
    if (!directorySnapshot.exists()) throw error;
  }
  if (visibility === 'public') await republishOwnPublicCollections(uid);
};

export const subscribeMemberVisibility = (
  uid: string,
  onData: (visibility: 'public' | 'private' | 'unknown') => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  let ownVisibility: unknown;
  let directoryVisibility: unknown;
  const publish = () => {
    if (ownVisibility === 'public' || directoryVisibility === 'public') onData('public');
    else if (ownVisibility === 'private' || directoryVisibility === 'private') onData('private');
    else onData('unknown');
  };
  const stopOwn = onSnapshot(profileRef(uid), (snapshot) => {
    ownVisibility = snapshot.exists() ? snapshot.data().profileVisibility : undefined;
    publish();
  }, onError);
  const stopDirectory = onSnapshot(publicProfileRef(uid), (snapshot) => {
    directoryVisibility = snapshot.exists() ? snapshot.data().profileVisibility : undefined;
    publish();
  }, onError);
  return () => { stopOwn(); stopDirectory(); };
};

export const findMemberUidByName = async (segment: string): Promise<string | null> => {
  const raw = decodeURIComponent(String(segment ?? '').trim());
  if (!raw) return null;

  const direct = await getDoc(doc(publicProfilesRef, raw)).catch(() => null);
  if (direct?.exists()) return direct.id;

  const slug = slugify(raw);
  if (!slug) return null;

  const matchesSlug = (data: Record<string, unknown>) => slugify(String(data?.displayName ?? '')) === slug;

  try {
    const bySlug = await getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), where('profileSlug', '==', slug), limit(5)));
    const exact = bySlug.docs.find((entry) => matchesSlug(entry.data()));
    if (exact) return exact.id;
  } catch { /* profiles saved before profileSlug existed */ }

  const spacedName = slug.replace(/-+/g, ' ').trim();
  try {
    const match = await getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), where('displayNameSearch', '==', spacedName), limit(5)));
    const exact = match.docs.find((entry) => matchesSlug(entry.data()));
    if (exact) return exact.id;
  } catch { /* ignore and report no match */ }

  try {
    const match = await getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), where('usernameSearch', '==', spacedName), limit(1)));
    if (!match.empty) return match.docs[0].id;
  } catch { /* ignore and report no match */ }

  return null;
};

export const findSharedListByName = async (
  ownerSegment: string,
  listSegment: string
): Promise<{ ownerUid: string; folderId: string } | null> => {
  const ownerUid = await findMemberUidByName(ownerSegment);
  if (!ownerUid) return null;

  const directFolderId = decodeURIComponent(String(listSegment ?? '')).trim();
  if (directFolderId) {
    const direct = await getDoc(doc(sharedCollectionsRef, `${ownerUid}_${directFolderId}`)).catch(() => null);
    if (direct?.exists()) return { ownerUid, folderId: String(direct.data().folderId || directFolderId) };
  }

  const wanted = slugify(listSegment);
  try {
    const snapshot = await getDocs(query(
      sharedCollectionsRef,
      where('ownerUid', '==', ownerUid),
      where('visibility', '==', 'public'),
      where('profileVisibility', '==', 'public'),
      limit(100),
    ));
    const match = snapshot.docs.find((entry) => slugify(entry.data().listName) === wanted);
    if (match) {
      const data = match.data();
      const folderId = String(data.folderId || '').trim();
      if (folderId) return { ownerUid, folderId };
    }
  } catch { /* fall back to treating the segment as a legacy list id */ }

  return wanted ? { ownerUid, folderId: decodeURIComponent(String(listSegment ?? '').trim()) } : null;
};

const toSearchProfileRecord = (
  entry: { id: string; data: () => Record<string, any> },
  excludedUid: string,
): PublicProfileRecord | null => {
  const data = entry.data();
  if (entry.id === excludedUid || typeof data.displayName !== 'string') return null;
  return {
    ownerUid: entry.id,
    profileVisibility: 'public',
    displayName: data.displayName,
    username: typeof data.username === 'string' ? data.username : '',
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
    followersCount: Number.isFinite(Number(data.followersCount)) ? Number(data.followersCount) : 0,
    followingCount: Number.isFinite(Number(data.followingCount)) ? Number(data.followingCount) : 0,
    memberSinceYear: typeof data.memberSinceYear === 'string' ? data.memberSinceYear : '',
  };
};

const matchesTermLocally = (record: PublicProfileRecord, data: Record<string, any>, term: string) => {
  const name = normalizeSearchTerm(record.displayName);
  const username = normalizeSearchTerm(record.username);
  if (name.startsWith(term) || username.startsWith(term) || name.includes(term) || username.includes(term)) return true;
  const tokens: unknown[] = Array.isArray(data.searchTokens) ? data.searchTokens : [];
  return tokens.some((token) => typeof token === 'string' && token.startsWith(term));
};

export const searchPublicProfiles = async (rawTerm: string, excludedUid: string): Promise<PublicProfileRecord[]> => {
  const term = normalizeSearchTerm(rawTerm);
  if (term.length < 2) return [];
  const prefixEnd = `${term}\uf8ff`;
  const searchTerms = Array.from(new Set((term.match(/[a-z0-9]+/g) || []).filter((part) => part.length >= 2)));

  const profiles = new Map<string, PublicProfileRecord>();

  try {
    const [nameSnapshot, usernameSnapshot, ...tokenSnapshots] = await Promise.all([
      getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), orderBy('displayNameSearch'), startAt(term), endAt(prefixEnd), limit(SEARCH_RESULT_LIMIT))),
      getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), orderBy('usernameSearch'), startAt(term), endAt(prefixEnd), limit(SEARCH_RESULT_LIMIT))),
      ...searchTerms.map((searchTerm) => getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), where('searchTokens', 'array-contains', searchTerm), limit(50))).catch((error) => {
        if ((error as { code?: string }).code === 'failed-precondition') return { docs: [] };
        throw error;
      })),
    ]);

    const tokenMatches = tokenSnapshots.length
      ? tokenSnapshots.reduce((matches, snapshot) => new Set(snapshot.docs.map((entry) => entry.id).filter((id) => matches.has(id))), new Set(tokenSnapshots[0].docs.map((entry) => entry.id)))
      : new Set<string>();
    [...nameSnapshot.docs, ...usernameSnapshot.docs, ...tokenSnapshots.flatMap((snapshot) => snapshot.docs.filter((entry) => tokenMatches.has(entry.id)))].forEach((entry) => {
      const record = toSearchProfileRecord(entry, excludedUid);
      if (record) profiles.set(entry.id, record);
    });
  } catch {
  }

  if (profiles.size === 0) {
    try {
      const fallbackSnapshot = await getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), limit(50)));
      fallbackSnapshot.docs.forEach((entry) => {
        const record = toSearchProfileRecord(entry, excludedUid);
        if (record && matchesTermLocally(record, entry.data(), term)) profiles.set(entry.id, record);
      });
    } catch {
    }
  }

  return Array.from(profiles.values())
    .sort((left, right) => left.displayName.localeCompare(right.displayName))
    .slice(0, SEARCH_RESULT_LIMIT);
};

export const getPublicProfile = async (ownerUid: string): Promise<PublicProfileRecord | null> => {
  const snapshot = await getDoc(publicProfileRef(ownerUid));
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  const profileVisibility: 'public' | 'private' = data.profileVisibility === 'private' ? 'private' : 'public';
  return {
    ownerUid,
    profileVisibility,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Cinescape Member',
    username: typeof data.username === 'string' ? data.username : '',
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
    bio: typeof data.bio === 'string' ? data.bio : '',
    location: typeof data.location === 'string' ? data.location : '',
    followersCount: Number(data.followersCount || 0),
    followingCount: Number(data.followingCount || 0),
    tasteSharingEnabled: data.tasteSharingEnabled === true,
    showcaseEnabled: data.showcaseEnabled === true,
    profileBannerUrl: typeof data.profileBannerUrl === 'string' ? data.profileBannerUrl : '',
    profileBannerTitle: typeof data.profileBannerTitle === 'string' ? data.profileBannerTitle : '',
    profileScenePosition: ['top', 'center', 'bottom'].includes(data.profileScenePosition) ? data.profileScenePosition : 'center',
    memberSinceYear: typeof data.memberSinceYear === 'string' ? data.memberSinceYear : '',
    profileLinks: Array.isArray(data.profileLinks) ? data.profileLinks : [],
    favouriteMedia: Array.isArray(data.favouriteMedia) ? data.favouriteMedia : [],
    favouriteTalents: Array.isArray(data.favouriteTalents) ? data.favouriteTalents : [],
    topFiveFilms: Array.isArray(data.topFiveFilms) ? data.topFiveFilms : [],
    topFiveShows: Array.isArray(data.topFiveShows) ? data.topFiveShows : [],
    topFiveActors: Array.isArray(data.topFiveActors) ? data.topFiveActors : [],
    recentlyWatched: Array.isArray(data.recentlyWatched) ? data.recentlyWatched : [],
    highestRated: Array.isArray(data.highestRated) ? data.highestRated : [],
    seenCount: Number(data.seenCount || 0),
    verdictCount: Number(data.verdictCount || 0),
    queuedCount: Number(data.queuedCount || 0),
    averageRating: Number(data.averageRating || 0),
  };
};

export const followUser = async (viewerUid: string, ownerUid: string): Promise<FollowingRecord> => {
  if (viewerUid === ownerUid) throw new SocialServiceError('self-follow', 'You cannot follow your own account.');
  const edgeRef = followingRef(viewerUid, ownerUid);
  const reverseEdgeRef = followerRef(ownerUid, viewerUid);

  return runTransaction(db, async (transaction) => {
    const [existing, reverseExisting, profileSnapshot, viewerProfileSnapshot] = await Promise.all([
      transaction.get(edgeRef),
      transaction.get(reverseEdgeRef),
      transaction.get(publicProfileRef(ownerUid)),
      transaction.get(publicProfileRef(viewerUid)),
    ]);
    if (existing.exists() || reverseExisting.exists()) throw new SocialServiceError('already-following', 'You already follow this person.');
    if (!profileSnapshot.exists()) throw new SocialServiceError('user-not-found', 'That profile could not be found.');
    const data = profileSnapshot.data();
    const viewerData = viewerProfileSnapshot.data();
    if (typeof data.displayName !== 'string') throw new SocialServiceError('user-not-found', 'That profile could not be found.');
    if (!viewerProfileSnapshot.exists() || typeof viewerData?.displayName !== 'string') throw new SocialServiceError('user-not-found', 'Your profile could not be found.');

    const record: FollowingRecord = {
      ownerUid,
      displayName: data.displayName,
      username: typeof data.username === 'string' ? data.username : '',
      avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
      followedAt: serverTimestamp(),
    };
    transaction.set(edgeRef, record);
    transaction.set(reverseEdgeRef, {
      ownerUid: viewerUid,
      displayName: viewerData.displayName,
      username: typeof viewerData.username === 'string' ? viewerData.username : '',
      avatarUrl: typeof viewerData.avatarUrl === 'string' ? viewerData.avatarUrl : null,
      followedAt: serverTimestamp(),
    });
    transaction.update(publicProfileRef(ownerUid), { followersCount: Number(data.followersCount || 0) + 1 });
    transaction.update(publicProfileRef(viewerUid), { followingCount: Number(viewerData.followingCount || 0) + 1, updatedAt: serverTimestamp() });
    return record;
  });
};

export const unfollowUser = (viewerUid: string, ownerUid: string) => runTransaction(db, async (transaction) => {
  const edgeRef = followingRef(viewerUid, ownerUid);
  const reverseEdgeRef = followerRef(ownerUid, viewerUid);
  const profileReference = publicProfileRef(ownerUid);
  const viewerProfileRef = publicProfileRef(viewerUid);
  const [existing, reverseExisting, profileSnapshot, viewerProfileSnapshot] = await Promise.all([transaction.get(edgeRef), transaction.get(reverseEdgeRef), transaction.get(profileReference), transaction.get(viewerProfileRef)]);
  if (existing.exists()) {
    transaction.delete(edgeRef);
    if (viewerProfileSnapshot.exists()) transaction.update(viewerProfileRef, { followingCount: Math.max(0, Number(viewerProfileSnapshot.data().followingCount || 0) - 1), updatedAt: serverTimestamp() });
  }
  if (reverseExisting.exists()) {
    transaction.delete(reverseEdgeRef);
    if (profileSnapshot.exists()) transaction.update(profileReference, { followersCount: Math.max(0, Number(profileSnapshot.data().followersCount || 0) - 1) });
  }
});

export const backfillFollowerEdges = async (viewerUid: string) => {
  const [followingSnapshot, profileSnapshot] = await Promise.all([
    getDocs(followingCollectionRef(viewerUid)),
    getDoc(publicProfileRef(viewerUid)),
  ]);
  if (!profileSnapshot.exists()) return;
  const profile = profileSnapshot.data();
  await Promise.all(followingSnapshot.docs.map(async (entry) => {
    const reference = followerRef(entry.id, viewerUid);
    const profileReference = publicProfileRef(entry.id);
    await runTransaction(db, async (transaction) => {
      const [existing, ownerProfile] = await Promise.all([transaction.get(reference), transaction.get(profileReference)]);
      if (existing.exists() || !ownerProfile.exists()) return;
      const ownerData = ownerProfile.data();
      transaction.set(reference, {
        ownerUid: viewerUid,
        displayName: typeof profile.displayName === 'string' ? profile.displayName : 'Cinescape Member',
        username: typeof profile.username === 'string' ? profile.username : '',
        avatarUrl: typeof profile.avatarUrl === 'string' ? profile.avatarUrl : null,
        followedAt: serverTimestamp(),
      });
      transaction.update(profileReference, { followersCount: Number(ownerData.followersCount || 0) + 1 });
    });
  }));
};

export const subscribeFollowing = (
  viewerUid: string,
  onData: (records: FollowingRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => onSnapshot(
  followingCollectionRef(viewerUid),
  (snapshot) => {
    const records = snapshot.docs.map((entry) => {
      const data = entry.data();
      return {
        ...data,
        id: entry.id,
        ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : entry.id,
        displayName: typeof data.displayName === 'string' ? data.displayName : 'Cinescape user',
        username: typeof data.username === 'string' ? data.username : '',
        avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
      followersCount: Number.isFinite(Number(data.followersCount)) ? Number(data.followersCount) : 0,
      } as FollowingRecord;
    });
    records.sort((a, b) => String(a.displayName || '').localeCompare(String(b.displayName || '')));
    onData(records);
  },
  (error) => onError(error),
);

export const searchPopularMembers = async (): Promise<PublicProfileRecord[]> => {
  const snapshot = await getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), orderBy('followersCount', 'desc'), limit(10)));
  return snapshot.docs.map((entry) => {
    const data = entry.data();
    return {
      ownerUid: entry.id,
      profileVisibility: 'public',
      displayName: typeof data.displayName === 'string' ? data.displayName : 'Cinescape Member',
      username: typeof data.username === 'string' ? data.username : '',
      avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
      followersCount: Number(data.followersCount || 0),
      followingCount: Number(data.followingCount || 0),
      memberSinceYear: typeof data.memberSinceYear === 'string' ? data.memberSinceYear : '',
    };
  });
};

const toMemberRecord = (entry: { id: string; data: () => Record<string, any> }): PublicProfileRecord => {
  const data = entry.data();
  return {
    ownerUid: entry.id,
    profileVisibility: data.profileVisibility === 'private' ? 'private' : 'public',
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Cinescape Member',
    username: typeof data.username === 'string' ? data.username : '',
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
    followersCount: Number.isFinite(Number(data.followersCount)) ? Number(data.followersCount) : 0,
    followingCount: Number.isFinite(Number(data.followingCount)) ? Number(data.followingCount) : 0,
    memberSinceYear: typeof data.memberSinceYear === 'string' ? data.memberSinceYear : '',
  };
};

const byDisplayName = (left: PublicProfileRecord, right: PublicProfileRecord) => left.displayName.localeCompare(right.displayName);

export const listAllMembers = async (excludedUid: string): Promise<PublicProfileRecord[]> => {
  const snapshot = await getDocs(query(memberDirectoryRef, limit(100)));
  return snapshot.docs
    .filter((entry) => entry.id !== excludedUid)
    .map((entry) => toMemberRecord(entry))
    .sort(byDisplayName);
};

export const subscribeMemberDirectory = (
  excludedUid: string,
  onData: (records: PublicProfileRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => onSnapshot(
  query(memberDirectoryRef, limit(100)),
  (snapshot) => onData(snapshot.docs.filter((entry) => entry.id !== excludedUid).map((entry) => toMemberRecord(entry)).sort(byDisplayName)),
  onError,
);

export const subscribePopularMembers = (
  onData: (records: PublicProfileRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => onSnapshot(
  query(publicProfilesRef, where('profileVisibility', '==', 'public'), orderBy('followersCount', 'desc'), limit(10)),
  (snapshot) => onData(snapshot.docs.map((entry) => toMemberRecord(entry))),
  onError,
);

export const searchMembersForYou = async (viewerUid: string): Promise<PublicProfileRecord[]> => {
  const [viewerSnapshot, candidateSnapshot] = await Promise.all([
    getDoc(publicProfileRef(viewerUid)).catch(() => null),
    getDocs(query(publicProfilesRef, where('profileVisibility', '==', 'public'), orderBy('updatedAt', 'desc'), limit(50))).catch(() => null),
  ]);
  if (!candidateSnapshot) return [];
  const viewerKeys = new Set<string>(Array.isArray(viewerSnapshot?.data()?.tasteKeys) ? viewerSnapshot?.data()?.tasteKeys : []);
  if (!viewerKeys.size) return [];
  return candidateSnapshot.docs
    .filter((entry) => entry.id !== viewerUid)
    .map((entry) => {
      const data = entry.data();
      const keys = Array.isArray(data.tasteKeys) ? data.tasteKeys.filter((key: unknown): key is string => typeof key === 'string') : [];
      const matchedTitleCount = keys.filter((key: string) => viewerKeys.has(key)).length;
      const unionCount = new Set([...viewerKeys, ...keys]).size;
      return {
        ownerUid: entry.id,
        profileVisibility: 'public' as const,
        displayName: typeof data.displayName === 'string' ? data.displayName : 'Cinescape Member',
        username: typeof data.username === 'string' ? data.username : '',
        avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
        followersCount: Number(data.followersCount || 0),
        followingCount: Number(data.followingCount || 0),
        memberSinceYear: typeof data.memberSinceYear === 'string' ? data.memberSinceYear : '',
        tasteMatchPercent: unionCount ? Math.round((matchedTitleCount / unionCount) * 100) : 0,
        matchedTitleCount,
      };
    })
    .filter((profile) => (profile.matchedTitleCount || 0) > 0)
    .sort((left, right) => (right.tasteMatchPercent || 0) - (left.tasteMatchPercent || 0) || (right.matchedTitleCount || 0) - (left.matchedTitleCount || 0));
};

export const subscribeTasteMatches = (
  viewerUid: string,
  onData: (records: PublicProfileRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  let active = true;
  let viewerKeys = new Set<string>();
  let candidates: Array<{ record: PublicProfileRecord; keys: string[] }> = [];
  const publish = () => {
    if (!active) return;
    if (!viewerKeys.size) {
      onData([]);
      return;
    }
    onData(candidates
      .filter((entry) => entry.record.ownerUid !== viewerUid)
      .map((entry) => {
        const matchedTitleCount = entry.keys.filter((key) => viewerKeys.has(key)).length;
        const unionCount = new Set([...viewerKeys, ...entry.keys]).size;
        return {
          ...entry.record,
          matchedTitleCount,
          tasteMatchPercent: unionCount ? Math.round((matchedTitleCount / unionCount) * 100) : 0,
        };
      })
      .filter((entry) => (entry.matchedTitleCount || 0) > 0)
      .sort((left, right) => (right.tasteMatchPercent || 0) - (left.tasteMatchPercent || 0) || (right.matchedTitleCount || 0) - (left.matchedTitleCount || 0)));
  };
  const stopViewer = onSnapshot(publicProfileRef(viewerUid), (snapshot) => {
    const keys = snapshot.exists() && Array.isArray(snapshot.data().tasteKeys) ? snapshot.data().tasteKeys : [];
    viewerKeys = new Set<string>(keys.filter((key: unknown): key is string => typeof key === 'string'));
    publish();
  }, onError);
  const stopCandidates = onSnapshot(
    query(publicProfilesRef, where('profileVisibility', '==', 'public'), orderBy('updatedAt', 'desc'), limit(50)),
    (snapshot) => {
      candidates = snapshot.docs.map((entry) => ({
        record: toMemberRecord(entry),
        keys: Array.isArray(entry.data().tasteKeys) ? entry.data().tasteKeys.filter((key: unknown): key is string => typeof key === 'string') : [],
      }));
      publish();
    },
    onError,
  );
  return () => { active = false; stopViewer(); stopCandidates(); };
};

export const getMemberVisibility = async (uid: string): Promise<'public' | 'private' | 'unknown'> => {
  const [ownSnapshot, directorySnapshot] = await Promise.all([
    getDoc(profileRef(uid)).catch(() => null),
    getDoc(publicProfileRef(uid)).catch(() => null),
  ]);
  const ownVisibility = ownSnapshot?.exists() ? ownSnapshot.data().profileVisibility : undefined;
  const directoryVisibility = directorySnapshot?.exists() ? directorySnapshot.data().profileVisibility : undefined;
  if (ownVisibility === 'public' || directoryVisibility === 'public') return 'public';
  if (ownVisibility === 'private' || directoryVisibility === 'private') return 'private';
  return 'unknown';
};

export const subscribeFollowers = (
  ownerUid: string,
  onData: (records: FollowingRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => onSnapshot(
  followersCollectionRef(ownerUid),
  (snapshot) => {
    const records = snapshot.docs.map((entry) => {
      const data = entry.data();
      return {
        ...data,
        id: entry.id,
        ownerUid: entry.id,
        displayName: typeof data.displayName === 'string' ? data.displayName : 'Cinescape Member',
        username: typeof data.username === 'string' ? data.username : '',
        avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : null,
      } as FollowingRecord;
    });
    records.sort((a, b) => String(a.displayName || '').localeCompare(String(b.displayName || '')));
    onData(records);
  },
  (error) => onError(error),
);

export const setSharedWatchlistEnabled = async (ownerUid: string, enabled: boolean, listName = SHARED_LIST_NAME) => {
  const normalizedName = listName.trim().slice(0, 40) || SHARED_LIST_NAME;
  const directoryRef = sharedListDirectoryRef(ownerUid);
  const [directorySnapshot, profileSnapshot] = await Promise.all([getDoc(directoryRef), getDoc(publicProfileRef(ownerUid))]);
  const profile = profileSnapshot.data();
  const metaWrite = setDoc(sharedMetaRef(ownerUid), {
    ownerUid,
    enabled,
    listName: normalizedName,
    updatedAt: serverTimestamp(),
  }, { merge: true });
  const directoryWrite = enabled
    ? setDoc(directoryRef, {
      ownerUid,
      ownerName: typeof profile?.displayName === 'string' ? profile.displayName : 'Cinescape Member',
      avatarUrl: typeof profile?.avatarUrl === 'string' ? profile.avatarUrl : null,
      listName: normalizedName,
      itemCount: Number(directorySnapshot.data()?.itemCount || 0),
      updatedAt: serverTimestamp(),
    })
    : deleteDoc(directoryRef);
  await Promise.all([metaWrite, directoryWrite]);
};

export const subscribeSharedWatchlistMeta = (
  ownerUid: string,
  onData: (meta: SharedWatchlistMeta | null) => void,
  onError: (error: Error) => void,
): Unsubscribe => onSnapshot(
  sharedMetaRef(ownerUid),
  (snapshot) => onData(snapshot.exists() ? ({ ownerUid, ...snapshot.data() } as SharedWatchlistMeta) : null),
  (error) => onError(error),
);

const toSharedItem = (data: Record<string, any>): SharedWatchlistItem | null => {
  const movieId = Number(data.movieId ?? data.mediaId ?? data.id);
  if (!Number.isFinite(movieId) || movieId <= 0) return null;
  const mediaType: SharedMediaType = data.mediaType === 'tv' || data.type === 'tv' ? 'tv' : 'movie';
  const id = `${mediaType}-${movieId}`;
  return {
    id,
    movieId,
    mediaType,
    title: String(data.title || data.name || 'Untitled'),
    posterPath: typeof data.posterPath === 'string' ? data.posterPath : typeof data.poster_path === 'string' ? data.poster_path : '',
    releaseDate: String(data.releaseDate || data.first_air_date || data.release_date || ''),
    genres: Array.isArray(data.genres) ? data.genres.filter((genre: unknown): genre is string => typeof genre === 'string') : [],
    addedAt: data.addedAt,
  };
};

export const subscribeOwnerWatchlist = (
  ownerUid: string,
  onData: (items: SharedWatchlistItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => onSnapshot(
  collection(db, 'users', ownerUid, 'watchlist'),
  (snapshot) => {
    const items = snapshot.docs
      .map((entry) => toSharedItem(entry.data()))
      .filter((item): item is SharedWatchlistItem => item !== null);
    items.sort((a, b) => a.title.localeCompare(b.title));
    onData(items);
  },
  (error) => onError(error),
);

export const subscribeSharedWatchlist = (
  ownerUid: string,
  onData: (items: SharedWatchlistItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => onSnapshot(
  query(sharedItemsRef(ownerUid), orderBy('addedAt', 'desc')),
  (snapshot) => {
    const items = snapshot.docs
      .map((entry) => toSharedItem(entry.data()))
      .filter((item): item is SharedWatchlistItem => item !== null);
    onData(items);
  },
  (error) => onError(error),
);

export const addSharedWatchlistItem = async (
  ownerUid: string,
  actorName: string,
  source: SharedWatchlistItem,
  listName = SHARED_LIST_NAME,
): Promise<boolean> => {
  const itemId = `${source.mediaType}-${source.movieId}`;
  const itemRef = sharedItemRef(ownerUid, itemId);
  const metaRef = sharedMetaRef(ownerUid);
  const activityRef = doc(activityCollectionRef(ownerUid));

  return runTransaction(db, async (transaction) => {
    const [metaSnapshot, profileSnapshot] = await Promise.all([transaction.get(metaRef), transaction.get(publicProfileRef(ownerUid))]);
    if (!metaSnapshot.exists() || metaSnapshot.data().enabled !== true) {
      throw new SocialServiceError('sharing-disabled', 'Turn on sharing before adding titles.');
    }
    if (!profileSnapshot.exists() || profileSnapshot.data().profileVisibility === 'private') {
      throw new SocialServiceError('sharing-disabled', 'Your profile must be public to share list activity.');
    }
    const itemSnapshot = await transaction.get(itemRef);
    if (itemSnapshot.exists()) return false;
    const directoryRef = sharedListDirectoryRef(ownerUid);
    const directorySnapshot = await transaction.get(directoryRef);

    const item: SharedWatchlistItem = {
      id: itemId,
      movieId: source.movieId,
      mediaType: source.mediaType,
      title: source.title,
      posterPath: source.posterPath || '',
      releaseDate: source.releaseDate || '',
      genres: source.genres || [],
      addedAt: serverTimestamp(),
    };
    transaction.set(itemRef, item);
    transaction.set(activityRef, {
      type: 'shared_watchlist_item_added',
      actorUid: ownerUid,
      actorName: actorName || 'Cinescape user',
      profileVisibility: 'public',
      title: item.title,
      movieId: item.movieId,
      mediaType: item.mediaType,
      ...(item.posterPath ? { posterPath: item.posterPath } : {}),
      listName,
      createdAt: serverTimestamp(),
    });
    transaction.set(socialFeedRef(activityRef.id), {
      type: 'shared_watchlist_item_added',
      actorUid: ownerUid,
      actorName: actorName || 'Cinescape Member',
      profileVisibility: 'public',
      title: item.title,
      movieId: item.movieId,
      mediaType: item.mediaType,
      ...(item.posterPath ? { posterPath: item.posterPath } : {}),
      listName,
      createdAt: serverTimestamp(),
    });
    transaction.set(directoryRef, {
      ownerUid,
      ownerName: typeof directorySnapshot.data()?.ownerName === 'string' ? directorySnapshot.data()?.ownerName : actorName || 'Cinescape Member',
      avatarUrl: typeof directorySnapshot.data()?.avatarUrl === 'string' ? directorySnapshot.data()?.avatarUrl : null,
      listName,
      itemCount: Number(directorySnapshot.data()?.itemCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
    return true;
  });
};

export const removeSharedWatchlistItem = (ownerUid: string, itemId: string) => runTransaction(db, async (transaction) => {
  const itemReference = sharedItemRef(ownerUid, itemId);
  const directoryReference = sharedListDirectoryRef(ownerUid);
  const [itemSnapshot, directorySnapshot] = await Promise.all([transaction.get(itemReference), transaction.get(directoryReference)]);
  if (!itemSnapshot.exists()) return;
  transaction.delete(itemReference);
  if (directorySnapshot.exists()) {
    const data = directorySnapshot.data();
    transaction.update(directoryReference, { itemCount: Math.max(0, Number(data.itemCount || 0) - 1), updatedAt: serverTimestamp() });
  }
});

export const subscribeSocialActivity = (
  ownerUid: string,
  onData: (events: SocialActivity[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  let active = true;
  let feedStop: Unsubscribe | null = null;
  const ownEvents = new Map<string, SocialActivity>();
  let feedEvents = new Map<string, SocialActivity>();
  const library = new Map<string, Map<string, SocialActivity>>();

  const emit = () => {
    if (!active) return;
    const stored = Array.from(library.values()).flatMap((events) => Array.from(events.values()));
    const merged = new Map([...ownEvents, ...feedEvents, ...stored.map((event) => [event.id, event] as [string, SocialActivity])]);
    onData(Array.from(merged.values())
      .sort((left, right) => timestampOf(right.createdAt) - timestampOf(left.createdAt))
      .slice(0, 20));
  };

  const ownStop = onSnapshot(
    query(activityCollectionRef(ownerUid), orderBy('createdAt', 'desc'), limit(20)),
    (snapshot) => {
      ownEvents.clear();
      snapshot.docs.forEach((entry) => {
        ownEvents.set(entry.id, { id: entry.id, ...entry.data() } as SocialActivity);
      });
      emit();
    },
    (error) => onError(error),
  );

  const libraryStops: Unsubscribe[] = [];
  const watchLibrary = (
    name: 'history' | 'ratings' | 'reviews' | 'favouriteMedia' | 'favouriteTalents',
    toEvent: (id: string, data: Record<string, any>) => SocialActivity | null,
  ) => {
    libraryStops.push(onSnapshot(
      query(collection(db, 'users', ownerUid, name), limit(40)),
      (snapshot) => {
        const events = new Map<string, SocialActivity>();
        snapshot.docs.forEach((entry) => {
          const event = toEvent(entry.id, entry.data());
          if (event) events.set(event.id, event);
        });
        library.set(name, events);
        emit();
      },
      () => undefined,
    ));
  };

  watchLibrary('history', (id, data) => {
    const movieId = Number(data.movieId ?? data.mediaId ?? id.replace(/^(movie|tv)-/, ''));
    if (!Number.isFinite(movieId) || movieId <= 0) return null;
    const posterPath = data.posterPath ?? data.poster_path;
    return {
      id: `${ownerUid}_watch_${id}`.replace(/[\\/\s]/g, '_'),
      type: 'title_watched',
      actorUid: ownerUid,
      actorName: '',
      title: String(data.title || data.name || 'Untitled'),
      movieId,
      mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
      ...(typeof posterPath === 'string' ? { posterPath } : {}),
      createdAt: data.watchedDate ?? data.timestamp,
    };
  });

  watchLibrary('ratings', (id, data) => {
    const movieId = Number(data.movieId ?? data.mediaId ?? id.replace(/^(movie|tv)-/, ''));
    const rating = Number(data.rating ?? data.value);
    if (!Number.isFinite(movieId) || movieId <= 0 || !Number.isFinite(rating)) return null;
    const posterPath = data.posterPath ?? data.poster_path;
    return {
      id: `${ownerUid}_rating_${id}`.replace(/[\\/\s]/g, '_'),
      type: 'rating_added',
      actorUid: ownerUid,
      actorName: '',
      title: String(data.title || data.name || 'Untitled'),
      movieId,
      mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
      ...(typeof posterPath === 'string' ? { posterPath } : {}),
      rating,
      createdAt: data.timestamp ?? data.ratedAt ?? data.createdAt,
    };
  });

  watchLibrary('reviews', (id, data) => {
    const movieId = Number(data.movieId ?? data.mediaId ?? id.replace(/^(movie|tv)-/, ''));
    if (!Number.isFinite(movieId) || movieId <= 0) return null;
    const posterPath = data.posterPath ?? data.poster_path;
    const review = String(data.content ?? data.review ?? '').trim().slice(0, 280);
    return {
      id: `${ownerUid}_review_${id}`.replace(/[\\/\s]/g, '_'),
      type: 'review_written',
      actorUid: ownerUid,
      actorName: '',
      title: String(data.title || data.name || 'Untitled'),
      movieId,
      mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
      ...(typeof posterPath === 'string' ? { posterPath } : {}),
      ...(review ? { review } : {}),
      createdAt: data.timestamp ?? data.createdAt,
    };
  });

  watchLibrary('favouriteMedia', (id, data) => {
    const movieId = Number(data.movieId ?? data.mediaId ?? data.id ?? id.replace(/^(movie|tv)-/, ''));
    if (!Number.isFinite(movieId) || movieId <= 0) return null;
    const posterPath = data.posterPath ?? data.poster_path;
    return {
      id: `${ownerUid}_favourite_${id}`.replace(/[\\/\s]/g, '_'),
      type: 'title_favorited',
      actorUid: ownerUid,
      actorName: '',
      title: String(data.title || data.name || 'Untitled'),
      movieId,
      mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
      ...(typeof posterPath === 'string' ? { posterPath } : {}),
      createdAt: data.addedAt ?? data.createdAt ?? data.timestamp,
    };
  });

  watchLibrary('favouriteTalents', (id, data) => {
    const talentId = String(data.talentId ?? data.id ?? id.replace(/^talent-/, ''));
    if (!talentId) return null;
    const numericId = Number(talentId);
    return {
      id: `${ownerUid}_favourite-talent_${id}`.replace(/[\\/\s]/g, '_'),
      type: 'title_favorited',
      actorUid: ownerUid,
      actorName: '',
      title: String(data.name || 'Unknown Talent'),
      movieId: Number.isFinite(numericId) ? numericId : 0,
      mediaType: 'movie',
      talentId,
      createdAt: data.addedAt ?? data.createdAt ?? data.timestamp,
    };
  });

  const startFeed = (ordered: boolean) => {
    feedStop?.();
    feedStop = onSnapshot(
      ordered
        ? query(collection(db, 'socialFeed'), where('actorUid', '==', ownerUid), orderBy('createdAt', 'desc'), limit(20))
        : query(collection(db, 'socialFeed'), where('actorUid', '==', ownerUid), limit(20)),
      (snapshot) => {
        feedEvents = new Map(snapshot.docs.map((entry) => [entry.id, { id: entry.id, ...entry.data() } as SocialActivity]));
        emit();
      },
      (error) => {
        if (!active) return;
        if (ordered) {
          startFeed(false);
          return;
        }
        onError(error);
      },
    );
  };
  startFeed(true);

  return () => {
    active = false;
    ownStop();
    libraryStops.forEach((stop) => stop());
    feedStop?.();
  };
};

export const subscribeMemberFeed = (
  ownerUid: string,
  onData: (events: SocialActivity[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  let active = true;
  let stop: Unsubscribe | null = null;
  const start = (ordered: boolean) => {
    const target = ordered
      ? query(collection(db, 'socialFeed'), where('actorUid', '==', ownerUid), where('profileVisibility', '==', 'public'), orderBy('createdAt', 'desc'), limit(16))
      : query(collection(db, 'socialFeed'), where('actorUid', '==', ownerUid), where('profileVisibility', '==', 'public'), limit(16));
    stop = onSnapshot(target, (snapshot) => {
      if (!active) return;
      onData(snapshot.docs
        .map((entry) => ({ id: entry.id, ...entry.data() } as SocialActivity))
        .sort((left, right) => timestampOf(right.createdAt) - timestampOf(left.createdAt)));
    }, (error) => {
      if (!active) return;
      if (ordered) {
        stop?.();
        start(false);
        return;
      }
      onError(error);
    });
  };
  start(true);
  return () => { active = false; stop?.(); };
};

export const subscribeGlobalSocialFeed = (
  onData: (events: SocialActivity[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  let active = true;
  let stop: Unsubscribe | null = null;
  const start = (ordered: boolean) => {
    const target = ordered
      ? query(collection(db, 'socialFeed'), where('profileVisibility', '==', 'public'), orderBy('createdAt', 'desc'), limit(50))
      : query(collection(db, 'socialFeed'), where('profileVisibility', '==', 'public'), limit(50));
    stop = onSnapshot(target, (snapshot) => {
      if (!active) return;
      onData(snapshot.docs
        .map((entry) => ({ id: entry.id, ...entry.data() } as SocialActivity))
        .filter((event) => event.profileVisibility !== 'private')
        .sort((left, right) => timestampOf(right.createdAt) - timestampOf(left.createdAt)));
    }, (error) => {
      if (!active) return;
      if (ordered) {
        stop?.();
        start(false);
        return;
      }
      onError(error);
    });
  };
  start(true);
  return () => { active = false; stop?.(); };
};

export const subscribeSharedListsDirectory = (
  onData: (records: SharedListDirectoryRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  let active = true;
  let stop: Unsubscribe | null = null;
  const publish = (snapshot: QuerySnapshot) => {
    if (!active) return;
    onData(snapshot.docs
      .map((entry) => ({ ...entry.data() } as SharedListDirectoryRecord))
      .filter((record) => record.visibility === 'public' && record.profileVisibility !== 'private')
      .sort((left, right) => timestampOf(right.updatedAt) - timestampOf(left.updatedAt)));
  };
  const start = (ordered: boolean) => {
    const target = ordered
      ? query(sharedCollectionsRef, where('visibility', '==', 'public'), where('profileVisibility', '==', 'public'), orderBy('updatedAt', 'desc'), limit(50))
      : query(sharedCollectionsRef, where('visibility', '==', 'public'), where('profileVisibility', '==', 'public'), limit(50));
    stop = onSnapshot(target, (snapshot) => publish(snapshot), (error) => {
      if (!active) return;
      if (ordered) {
        stop?.();
        start(false);
        return;
      }
      onError(error);
    });
  };
  start(true);
  return () => { active = false; stop?.(); };
};

export const subscribeMemberPublicCollections = (
  ownerUid: string,
  onData: (records: SharedListDirectoryRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => onSnapshot(
  query(sharedCollectionsRef, where('ownerUid', '==', ownerUid), where('visibility', '==', 'public'), where('profileVisibility', '==', 'public'), limit(100)),
  (snapshot) => onData(snapshot.docs.map((entry) => ({ ...entry.data() } as SharedListDirectoryRecord))),
  onError,
);

export const subscribeLikedPublicCollections = (
  viewerUid: string,
  onData: (records: SharedListDirectoryRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  let active = true;
  let revision = 0;
  const stop = onSnapshot(
    query(collectionGroup(db, 'members'), where('uid', '==', viewerUid), limit(100)),
    async (snapshot) => {
      const currentRevision = ++revision;
      try {
        const records = await Promise.all(snapshot.docs.map(async (like) => {
          const collectionId = like.ref.parent.parent?.id;
          if (!collectionId) return null;
          const shared = await getDoc(doc(sharedCollectionsRef, collectionId)).catch(() => null);
          if (!shared) return null;
          if (!shared.exists() || (shared.data().visibility && shared.data().visibility !== 'public')) return null;
          return { ...shared.data() } as SharedListDirectoryRecord;
        }));
        if (active && currentRevision === revision) onData(records.filter((record): record is SharedListDirectoryRecord => record !== null));
      } catch (error) {
        if (active && currentRevision === revision) onError(error as Error);
      }
    },
    (error) => { if (active) onError(error); },
  );
  return () => { active = false; stop(); };
};

const republishOwnPublicCollections = async (ownerUid: string) => {
  const snapshot = await getDocs(collection(db, 'users', ownerUid, 'customWatchlists')).catch(() => null);
  if (!snapshot) return;
  await Promise.all(snapshot.docs.map(async (entry) => {
    const data = entry.data();
    if (data.visibility !== 'public' || data.archived === true) return;
    const name = typeof data.name === 'string' && data.name.trim() ? data.name : 'My List';
    const itemCount = await getCountFromServer(collection(db, 'users', ownerUid, 'customWatchlists', entry.id, 'items'))
      .then((result) => result.data().count)
      .catch(() => 0);
    await syncPublicCollection(ownerUid, {
      id: entry.id,
      name,
      description: typeof data.description === 'string' ? data.description : '',
      itemCount,
      visibility: 'public',
      coverImage: typeof data.coverImage === 'string' ? data.coverImage : null,
      coverBackdrops: Array.isArray(data.coverBackdrops) ? data.coverBackdrops : [],
      coverMode: typeof data.coverMode === 'string' ? data.coverMode : 'auto',
      accent: typeof data.accent === 'string' ? data.accent : 'auto',
    }).catch(() => undefined);
    await publishCollectionActivity(ownerUid, { id: entry.id, name, visibility: 'public' }).catch(() => undefined);
  }));
};

export const syncPublicCollection = async (ownerUid: string, folder: { id: string; name: string; description?: string; items?: unknown[]; itemCount?: number; visibility?: string; archived?: boolean; coverImage?: string | null; coverBackdrops?: string[]; coverMode?: string; accent?: string }): Promise<'shared' | 'hidden'> => {
  const collectionRef = doc(db, 'sharedCollections', `${ownerUid}_${folder.id}`);
  const profileSnapshot = await getDoc(publicProfileRef(ownerUid));
  const collectionVisibility = folder.archived ? 'private' : folder.visibility || 'private';
  if (profileSnapshot.data()?.profileVisibility === 'private') {
    if ((await getDoc(collectionRef)).exists()) await setDoc(collectionRef, { profileVisibility: 'private', visibility: collectionVisibility }, { merge: true });
    return 'hidden';
  }
  if (folder.visibility !== 'public' || folder.archived) {
    if ((await getDoc(collectionRef)).exists()) await setDoc(collectionRef, { profileVisibility: 'public', visibility: collectionVisibility }, { merge: true });
    return 'hidden';
  }
  const profile = profileSnapshot.data();
  await setDoc(collectionRef, {
    ownerUid,
    profileVisibility: 'public',
    folderId: folder.id,
    ownerName: typeof profile?.displayName === 'string' ? profile.displayName : 'Cinescape Member',
    avatarUrl: typeof profile?.avatarUrl === 'string' ? profile.avatarUrl : null,
    listName: String(folder.name || 'My List').slice(0, 80),
    visibility: 'public',
    description: String(folder.description || '').slice(0, 280),
    itemCount: Number.isFinite(Number(folder.itemCount))
      ? Math.max(0, Number(folder.itemCount))
      : Array.isArray(folder.items) ? folder.items.length : 0,
    coverImage: typeof folder.coverImage === 'string' ? folder.coverImage.slice(0, 1000) : null,
    coverBackdrops: Array.isArray(folder.coverBackdrops) ? folder.coverBackdrops.slice(0, 10).map((path) => path.slice(0, 1000)) : [],
    coverMode: String(folder.coverMode || 'auto').slice(0, 20),
    accent: String(folder.accent || 'auto').slice(0, 20),
    updatedAt: serverTimestamp(),
  });
  return 'shared';
};

export const publishCollectionActivity = async (ownerUid: string, folder: { id: string; name: string; visibility?: string; archived?: boolean }) => {
  if (folder.visibility !== 'public' || folder.archived) return;
  const profileSnapshot = await getDoc(publicProfileRef(ownerUid));
  if (!profileSnapshot.exists() || profileSnapshot.data().profileVisibility === 'private') return;
  const profile = profileSnapshot.data();
  const eventId = `${ownerUid}_list_${folder.id}`;
  await setDoc(socialFeedRef(eventId), {
    type: 'list_shared',
    actorUid: ownerUid,
    actorName: typeof profile?.displayName === 'string' ? profile.displayName : 'Cinescape Member',
    title: String(folder.name || 'My List').slice(0, 80),
    folderId: folder.id,
    listName: String(folder.name || 'My List').slice(0, 80),
    visibility: 'public',
    profileVisibility: 'public',
    createdAt: serverTimestamp(),
  });
};

export const removeCollectionActivity = (ownerUid: string, folderId: string) => deleteDoc(socialFeedRef(`${ownerUid}_list_${folderId}`));

export const subscribeSharedCollectionLikes = (
  ownerUid: string,
  folderId: string,
  viewerUid: string,
  onData: (state: SharedCollectionLikeState) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  const collectionId = `${ownerUid}_${folderId}`;
  return onSnapshot(query(sharedCollectionLikeCollectionRef(collectionId), limit(500)), (snapshot) => {
    onData({ count: snapshot.size, liked: snapshot.docs.some((entry) => entry.id === viewerUid) });
  }, onError);
};

export interface SharedCollectionComment {
  id: string;
  authorUid: string;
  authorName: string;
  avatarUrl: string | null;
  body: string;
  createdAt?: unknown;
}

const sharedCollectionCommentCollectionRef = (collectionId: string) =>
  collection(db, 'sharedCollectionComments', collectionId, 'entries');

export const subscribeSharedCollectionComments = (
  ownerUid: string,
  folderId: string,
  onData: (comments: SharedCollectionComment[]) => void,
  onError: (error: Error) => void,
): Unsubscribe => {
  const collectionId = `${ownerUid}_${folderId}`;
  return onSnapshot(
    query(sharedCollectionCommentCollectionRef(collectionId), orderBy('createdAt', 'desc'), limit(100)),
    (snapshot) => {
      const comments = snapshot.docs.map((entry) => {
        const data = entry.data();
        return {
          id: entry.id,
          authorUid: String(data.authorUid || ''),
          authorName: String(data.authorName || 'Cinescape Member'),
          avatarUrl: typeof data.avatarUrl === 'string' && data.avatarUrl ? data.avatarUrl : null,
          body: String(data.body || ''),
          createdAt: data.createdAt,
        };
      }).filter((comment) => comment.body.length > 0);
      onData(comments);
    },
    onError,
  );
};

export const addSharedCollectionComment = async (
  ownerUid: string,
  folderId: string,
  author: { uid: string; displayName: string; avatarUrl: string | null },
  body: string,
) => {
  const text = body.trim().slice(0, 500);
  if (!text) throw new Error('Comment is empty.');
  const collectionId = `${ownerUid}_${folderId}`;
  const commentRef = doc(sharedCollectionCommentCollectionRef(collectionId));
  await setDoc(commentRef, {
    authorUid: author.uid,
    authorName: (author.displayName || 'Cinescape Member').slice(0, 80),
    avatarUrl: author.avatarUrl || null,
    body: text,
    createdAt: serverTimestamp(),
  });
};

export const toggleSharedCollectionLike = async (ownerUid: string, folderId: string, viewerUid: string) => {
  if (ownerUid === viewerUid) return;
  const collectionId = `${ownerUid}_${folderId}`;
  const likeRef = sharedCollectionLikeRef(collectionId, viewerUid);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(likeRef);
    if (snapshot.exists()) transaction.delete(likeRef);
    else transaction.set(likeRef, { uid: viewerUid, createdAt: serverTimestamp() });
  });
};
