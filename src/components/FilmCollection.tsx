import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  RectangleHorizontal, Play, Star, ImageOff, CheckCircle2,
  ChevronRight, Clock, Sparkles, Calendar, Heart, Check, ListChecks,
  Bookmark, BookmarkMinus, MoreHorizontal, X, CalendarDays, ChevronLeft,
  ChevronDown, GitCommitVertical
} from 'lucide-react';
import { BooksIcon } from '@phosphor-icons/react';
import { collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { useAuth } from "../context/AuthContext.tsx";
import { db } from "../config/firebase.ts";
import { WatchOrderMode, orderFranchiseParts } from "../services/franchises.ts";
import { franchisePath } from "../utils/routes.ts";

export interface MoviePart {
  id: number;
  title?: string;
  name?: string;
  poster_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average?: number;
  runtime?: number;
  overview?: string;
  media_type?: 'movie' | 'tv';
}

export interface FilmCollectionProps {
  movieParts: MoviePart[];
  collectionName?: string | null;
  collectionId?: number | null;
  watchedMovieIds?: number[];
  SpatialCard?: React.ComponentType<{
    children: React.ReactNode;
    containerRef: React.RefObject<any>;
    index: number;
  }>;
}

interface MyListFolder {
  id: string;
  name: string;
}

const dateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const keyToDate = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
};

const formatWatchDate = (date: Date) => {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const buildCalendarDays = (month: Date) => {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
};

const StatusCluster = ({
  favorite,
  inMyList,
  inWatchlist,
  watched,
}: {
  favorite: boolean;
  inMyList: boolean;
  inWatchlist: boolean;
  watched: boolean;
}) => {
  const badges = [
    favorite && { key: "favorite", label: "Favourite", className: "bg-gradient-to-b from-rose-400 to-rose-700 shadow-[0_2px_8px_rgba(244,63,94,0.4)]", icon: <Heart className="h-2.5 w-2.5 fill-current stroke-[2.8]" /> },
    inMyList && { key: "mylist", label: "In My List", className: "bg-gradient-to-b from-fuchsia-500 to-purple-700 shadow-[0_2px_8px_rgba(168,85,247,0.35)]", icon: <ListChecks className="h-2.5 w-2.5 stroke-[2.8]" /> },
    inWatchlist && { key: "watchlist", label: "In Watchlist", className: "bg-gradient-to-b from-blue-500 to-blue-700 shadow-[0_2px_8px_rgba(59,130,246,0.35)]", icon: <Bookmark className="h-2.5 w-2.5 fill-current stroke-[2.6]" /> },
    watched && { key: "watched", label: "Watched", className: "bg-gradient-to-b from-emerald-400 to-emerald-700 shadow-[0_2px_8px_rgba(16,185,129,0.35)]", icon: <Check className="h-2.5 w-2.5 stroke-[3.5]" /> },
  ].filter(Boolean) as { key: string; label: string; className: string; icon: React.ReactNode }[];

  if (!badges.length) return null;

  return (
    <div className="flex items-center -space-x-1.5 pointer-events-none">
      {badges.map((badge) => (
        <span key={badge.key} title={badge.label} aria-label={badge.label} className={`flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-[2.5px] border-neutral-950 text-white sm:h-5 sm:min-w-5 sm:border-2 ${badge.className}`}>
          {badge.icon}
        </span>
      ))}
    </div>
  );
};

const FranchiseProgress = ({ segments, countLabel }: { segments: { key: string; title: string; watched: boolean }[]; countLabel?: string }) => {
  if (!segments.length) return null;
  const watched = segments.filter((segment) => segment.watched).length;
  const remaining = segments.length - watched;
  const firstUnwatched = segments.findIndex((segment) => !segment.watched);
  const marker = firstUnwatched > 0 && firstUnwatched < segments.length ? (firstUnwatched / segments.length) * 100 : null;
  const dense = segments.length > 14;
  return (
    <div className="flex w-full min-w-0 items-center gap-2 rounded-full border border-white/[0.06] bg-white/[0.05] p-1 sm:gap-2.5">
      <div className={`relative flex h-2 min-w-0 flex-1 items-stretch overflow-hidden rounded-full sm:h-2.5 ${dense ? 'gap-[1px]' : 'gap-[2px]'}`}>
        {segments.map((segment) => (
          <span
            key={segment.key}
            title={`${segment.title} · ${segment.watched ? 'Watched' : 'Unwatched'}`}
            className={`min-w-0 flex-1 transition-colors duration-500 ${segment.watched ? 'bg-white' : 'bg-white/[0.15]'}`}
          />
        ))}
        {marker !== null && (
          <span aria-hidden="true" className="pointer-events-none absolute -inset-y-[2px] w-[2px] -translate-x-1/2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)]" style={{ left: `${marker}%` }} />
        )}
      </div>
      <span className="shrink-0 whitespace-nowrap pr-1.5 text-[10px] font-semibold tabular-nums text-zinc-300">
        {remaining === 0 ? 'Complete' : `${remaining} left`}
        {countLabel ? <span className="hidden text-zinc-500 sm:inline"> · {countLabel}</span> : null}
      </span>
    </div>
  );
};

export const FilmCollection: React.FC<FilmCollectionProps> = ({
  movieParts = [],
  collectionName,
  collectionId = null,
  watchedMovieIds = [],
  SpatialCard = ({ children }) => <div>{children}</div>,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'timeline'>('grid');
  const [orderMode, setOrderMode] = useState<WatchOrderMode>('release');
  const moviePartsContainerRef = useRef<HTMLDivElement | null>(null);
  const { user } = useAuth();

  const [actionItem, setActionItem] = useState<MoviePart | null>(null);
  const [folderPickerItem, setFolderPickerItem] = useState<MoviePart | null>(null);
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [watchDateItem, setWatchDateItem] = useState<MoviePart | null>(null);
  const [watchDateStep, setWatchDateStep] = useState<"root" | "calendar">("root");
  const [watchDateMonth, setWatchDateMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [watchDateSelectedKey, setWatchDateSelectedKey] = useState(dateKey(new Date()));
  const [showPicker, setShowPicker] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [watchlistKeys, setWatchlistKeys] = useState<Set<string>>(new Set());
  const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(new Set());
  const [historyKeys, setHistoryKeys] = useState<Set<string>>(new Set());
  const [myListKeys, setMyListKeys] = useState<Set<string>>(new Set());
  const [folderItemsMap, setFolderItemsMap] = useState<Record<string, string[]>>({});
  const [myListFolders, setMyListFolders] = useState<MyListFolder[]>([]);

  const getMediaKey = (item: MoviePart) => `${item.media_type || 'movie'}-${item.id}`;

  useEffect(() => {
    if (!user?.uid) {
      setWatchlistKeys(new Set());
      setFavoriteKeys(new Set());
      setHistoryKeys(new Set());
      setMyListKeys(new Set());
      setFolderItemsMap({});
      setMyListFolders([]);
      return;
    }

    const uid = user.uid;
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(collection(db, `users/${uid}/watchlist`), (snapshot) => {
        const keys = new Set<string>();
        snapshot.docs.forEach((entry) => {
          const data = entry.data();
          const id = Number(data.movieId ?? data.mediaId ?? data.id ?? entry.id.split("-").pop());
          const type = data.mediaType === "tv" || data.type === "tv" || entry.id.startsWith("tv-") ? "tv" : "movie";
          if (id > 0) keys.add(`${type}-${id}`);
        });
        setWatchlistKeys(keys);
      }, () => setWatchlistKeys(new Set())),
    );

    unsubs.push(
      onSnapshot(collection(db, `users/${uid}/favouriteMedia`), (snapshot) => {
        const keys = new Set<string>();
        snapshot.docs.forEach((entry) => {
          const data = entry.data();
          const id = Number(data.movieId ?? data.mediaId ?? data.id ?? entry.id.split("-").pop());
          const type = data.mediaType === "tv" || data.type === "tv" || entry.id.startsWith("tv-") ? "tv" : "movie";
          if (id > 0) keys.add(`${type}-${id}`);
        });
        setFavoriteKeys(keys);
      }, () => setFavoriteKeys(new Set())),
    );

    unsubs.push(
      onSnapshot(collection(db, `users/${uid}/history`), (snapshot) => {
        const keys = new Set<string>();
        snapshot.docs.forEach((entry) => {
          const data = entry.data();
          const id = Number(data.movieId ?? data.mediaId ?? data.id ?? entry.id.split("-").pop());
          const type = data.mediaType === "tv" || data.type === "tv" || entry.id.startsWith("tv-") ? "tv" : "movie";
          if (id > 0) keys.add(`${type}-${id}`);
        });
        setHistoryKeys(keys);
      }, () => setHistoryKeys(new Set())),
    );

    const folderUnsubscribers = new Map<string, () => void>();
    const folderItemKeys = new Map<string, Set<string>>();

    const emitMyList = () => {
      const next = new Set<string>();
      const map: Record<string, string[]> = {};
      folderItemKeys.forEach((keys, folderId) => {
        keys.forEach((key) => next.add(key));
        map[folderId] = Array.from(keys);
      });
      setMyListKeys(next);
      setFolderItemsMap(map);
    };

    unsubs.push(
      onSnapshot(collection(db, `users/${uid}/customWatchlists`), (snapshot) => {
        const folders = snapshot.docs.map((entry) => ({
          id: entry.id,
          name: entry.data().name || entry.data().title || entry.data().listName || "Untitled List",
        }));
        setMyListFolders(folders);

        const liveIds = new Set(folders.map((folder) => folder.id));
        folders.forEach((folder) => {
          if (!folderUnsubscribers.has(folder.id)) {
            const unsubscribe = onSnapshot(
              collection(db, `users/${uid}/customWatchlists/${folder.id}/items`),
              (itemsSnapshot) => {
                const keys = new Set<string>();
                itemsSnapshot.docs.forEach((entry) => {
                  const data = entry.data();
                  const rawId = Number(data.movieId ?? data.mediaId ?? data.id ?? entry.id.split("-").pop());
                  const type = data.mediaType === "tv" || data.type === "tv" || entry.id.startsWith("tv-") ? "tv" : "movie";
                  if (rawId > 0) keys.add(`${type}-${rawId}`);
                });
                folderItemKeys.set(folder.id, keys);
                emitMyList();
              },
              () => {
                folderItemKeys.set(folder.id, new Set());
                emitMyList();
              },
            );
            folderUnsubscribers.set(folder.id, unsubscribe);
          }
        });

        [...folderUnsubscribers.entries()].forEach(([folderId, unsubscribe]) => {
          if (!liveIds.has(folderId)) {
            unsubscribe();
            folderUnsubscribers.delete(folderId);
            folderItemKeys.delete(folderId);
          }
        });
        emitMyList();
      }, () => {
        setMyListFolders([]);
        setMyListKeys(new Set());
        setFolderItemsMap({});
      }),
    );

    return () => {
      unsubs.forEach((unsubscribe) => unsubscribe());
      folderUnsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [user?.uid]);

  const requireAuth = () => {
    if (user?.uid) return true;
    setActionItem(null);
    return false;
  };

  const toggleFavorite = async (item: MoviePart) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item);
    setIsSaving(true);
    try {
      const reference = doc(db, `users/${user!.uid}/favouriteMedia/${key}`);
      if (favoriteKeys.has(key)) await deleteDoc(reference);
      else {
        await setDoc(reference, {
          movieId: item.id, mediaId: item.id, mediaType: item.media_type || 'movie', title: item.title || item.name || '', posterPath: item.poster_path || "", addedAt: serverTimestamp(),
        }, { merge: true });
      }
    } finally { setIsSaving(false); }
  };

  const toggleWatchlist = async (item: MoviePart) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item);
    setIsSaving(true);
    try {
      const existing = watchlistKeys.has(key);
      const reference = doc(db, `users/${user!.uid}/watchlist/${key}`);
      if (existing) await deleteDoc(reference);
      else {
        await setDoc(reference, {
          movieId: item.id, mediaId: item.id, mediaType: item.media_type || 'movie', title: item.title || item.name || "",
          posterPath: item.poster_path || "", releaseDate: item.release_date || item.first_air_date || "",
          vote_average: item.vote_average || 0, addedAt: serverTimestamp(),
        }, { merge: true });
      }
    } finally { setIsSaving(false); }
  };

  const toggleWatched = async (item: MoviePart) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item);
    setIsSaving(true);
    try {
      const reference = doc(db, `users/${user!.uid}/history/${key}`);
      if (historyKeys.has(key) || watchedMovieIds.includes(item.id)) await deleteDoc(reference);
      else {
        await setDoc(reference, {
          movieId: item.id, mediaId: item.id, mediaType: item.media_type || 'movie', title: item.title || item.name || '',
          posterPath: item.poster_path || "", watchedDate: new Date().toISOString(), timestamp: serverTimestamp(),
        }, { merge: true });
      }
    } finally { setIsSaving(false); }
  };

  const handleSaveWatchDate = async (item: MoviePart, date: Date) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item);
    setIsSaving(true);
    try {
      await setDoc(doc(db, `users/${user!.uid}/history/${key}`), {
        movieId: item.id, mediaId: item.id, mediaType: item.media_type || 'movie', title: item.title || item.name || '',
        posterPath: item.poster_path || "", watchedDate: date.toISOString(), timestamp: serverTimestamp(),
      }, { merge: true });
      setWatchDateItem(null);
    } finally { setIsSaving(false); }
  };

  const addToMyList = async (item: MoviePart, folderId: string) => {
    if (!requireAuth() || isSaving || !folderId) return;
    const key = getMediaKey(item);
    setIsSaving(true);
    try {
      await setDoc(doc(db, `users/${user!.uid}/customWatchlists/${folderId}/items/${key}`), {
        id: item.id, movieId: item.id, mediaId: item.id, type: item.media_type || 'movie', mediaType: item.media_type || 'movie', title: item.title || item.name || '',
        poster: item.poster_path || "", posterPath: item.poster_path || "", addedAt: serverTimestamp(),
      }, { merge: true });
    } finally { setIsSaving(false); }
  };

  const removeFromSpecificFolder = async (item: MoviePart, folderId: string) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item);
    setIsSaving(true);
    try {
      await deleteDoc(doc(db, `users/${user!.uid}/customWatchlists/${folderId}/items/${key}`));
      const folderRef = doc(db, `users/${user!.uid}/customWatchlists/${folderId}`);
      const folderSnap = await getDoc(folderRef);
      if (folderSnap.exists()) {
        const data = folderSnap.data();
        if (Array.isArray(data.items)) {
          const filtered = data.items.filter((entry: any) => {
            const id = Number(entry.movieId ?? entry.mediaId ?? entry.id);
            const type = entry.mediaType === "tv" || entry.type === "tv" ? "tv" : "movie";
            return !(id === item.id && type === (item.media_type || 'movie'));
          });
          if (filtered.length !== data.items.length) {
            await updateDoc(folderRef, { items: filtered });
          }
        }
      }
    } finally { setIsSaving(false); }
  };

  if (!movieParts || movieParts.length === 0) return null;

  const getItemTitle = (item: MoviePart) => item.title || item.name || 'Untitled';
  const getItemDate = (item: MoviePart) => item.release_date || item.first_air_date || '';
  const getItemRoute = (item: MoviePart) => item.media_type === 'tv' ? `/series/${item.id}` : `/film/${item.id}`;

  const sortedParts = orderFranchiseParts(movieParts, collectionName || '', orderMode);

  const isItemWatched = (item: MoviePart) => watchedMovieIds.includes(item.id) || historyKeys.has(getMediaKey(item));

  const watchedCount = sortedParts.filter((part) => isItemWatched(part)).length;

  const nextUnwatchedMovie = sortedParts.find((part) => !isItemWatched(part)) || sortedParts[0];
  const nextChapterNumber = sortedParts.findIndex((p) => p.id === nextUnwatchedMovie?.id) + 1;

  const handleMovieClick = () => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if ('vibrate' in navigator) {
        try { navigator.vibrate(10); } catch { }
      }
    }
  };

  const triggerHapticOnly = () => {
    if (typeof window !== 'undefined' && 'vibrate' in navigator) {
      try { navigator.vibrate(10); } catch { }
    }
  };

  const actionButtonClass = "flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-xl text-white/80 transition hover:bg-white/10 hover:text-white active:scale-90";

  return (
    <>
      <motion.section
        id="franchise"
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.8, delay: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="relative lg:col-span-2 w-full scroll-mt-24 bg-zinc-950/40 backdrop-blur-3xl rounded-3xl p-4 sm:p-6 md:p-8 border border-white/[0.04] shadow-[inset_0_1px_2px_rgba(255,255,255,0.05),0_16px_48px_rgba(0,0,0,0.6)] overflow-hidden group flex flex-col justify-between gap-4 sm:gap-6"
      >
        <div className="absolute top-0 inset-x-12 h-[1px] bg-gradient-to-r from-transparent via-white/25 to-transparent blur-sm pointer-events-none" />
        <div className="absolute -bottom-20 -right-20 w-80 h-80 bg-gradient-to-br from-red-600/10 via-orange-600/10 to-transparent rounded-full blur-3xl opacity-60 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none" />

        <div className="relative z-20 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between shrink-0">
          <div className="flex min-w-0 items-center gap-3 sm:gap-3.5">
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl relative overflow-hidden">
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-[#ff4b1f]/[0.25] via-white/[0.05] to-[#ff9068]/[0.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.25),inset_0_-1px_0_rgba(0,0,0,0.3),0_6px_16px_rgba(255,75,31,0.25)]" />
              <div className="absolute inset-[1px] rounded-[15px] bg-gradient-to-br from-[#ff4b1f]/[0.12] via-transparent to-black/[0.3]" />
              <div className="absolute inset-x-0 top-0 h-[45%] rounded-t-2xl bg-gradient-to-b from-white/[0.22] via-[#ff9068]/[0.1] to-transparent" />
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-transparent via-[#ff4b1f]/[0.12] to-transparent rotate-12 scale-150" />
              <div className="absolute inset-x-0 bottom-0 h-[35%] rounded-b-2xl bg-gradient-to-t from-[#ff9068]/[0.1] to-transparent" />
              <div className="relative z-10">
                <BooksIcon weight="fill" color="#ffffff" className="w-5 h-5 sm:w-6 sm:h-6 text-white fill-white drop-shadow-[0_1px_4px_rgba(255,75,31,0.6)]" />
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base sm:text-xl md:text-2xl font-semibold text-zinc-100 tracking-tight leading-tight">
                {collectionName || 'Franchise Universe'}
              </h2>
              <p className="mt-0.5 truncate text-[12px] sm:text-[13px] text-zinc-400 font-medium tracking-wide">
                Franchise / Universe · {sortedParts.length} {sortedParts.length === 1 ? 'Title' : 'Titles'} · {orderMode === 'story' ? 'Story order' : 'Release order'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center lg:justify-end">
            {(collectionId || nextUnwatchedMovie) && (
              <div className={`grid gap-2.5 sm:flex sm:items-center ${collectionId && nextUnwatchedMovie ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {collectionId && (
                  <Link
                    to={franchisePath(collectionName) || `/franchise/${collectionId}`}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-[14px] border border-white/[0.1] bg-white/[0.05] px-3.5 text-[12px] font-semibold text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition hover:border-white/[0.18] hover:bg-white/[0.1] hover:text-white active:scale-[0.97] sm:w-auto sm:rounded-full sm:px-4"
                  >
                    Franchise page
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  </Link>
                )}
                {nextUnwatchedMovie && (
                  <Link
                    to={getItemRoute(nextUnwatchedMovie)}
                    onClick={handleMovieClick}
                    className="group/next relative inline-flex h-10 w-full rounded-[14px] bg-[#0e0e10] p-[2px] border border-white/[0.06] shadow-[0_6px_18px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.04)] transition-all duration-300 active:scale-95 sm:w-auto sm:rounded-[15px] sm:p-[3px]"
                  >
                    <span
                      style={{
                        background:
                          'conic-gradient(from 215deg at 50% 50%, #2a2318 0deg, #8c7348 42deg, #bfa36f 56deg, #695432 84deg, #211c14 130deg, #7a633d 182deg, #a68b5b 204deg, #4a3b23 246deg, #241e15 290deg, #856d43 332deg, #2a2318 360deg)',
                      }}
                      className="relative flex w-full rounded-[12px] p-[1px] opacity-85 transition-opacity duration-300 group-hover/next:opacity-100"
                    >
                      <span className="relative flex w-full items-center justify-center gap-1.5 overflow-hidden rounded-[11px] bg-gradient-to-b from-[#18181b] to-[#101012] px-3 text-[12px] font-medium tracking-tight text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),inset_0_-1px_1px_rgba(0,0,0,0.7)] transition-colors duration-300 group-hover/next:from-[#1f1f23] group-hover/next:to-[#131316] group-hover/next:text-white whitespace-nowrap sm:gap-2 sm:px-3.5 sm:text-[13px]">
                        <span className="pointer-events-none absolute inset-x-3 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                        <Play className="relative z-10 h-3.5 w-3.5 shrink-0 fill-[#c7a86d]/90 text-[#c7a86d]/90 transition-colors duration-300 group-hover/next:fill-[#dfc084] group-hover/next:text-[#dfc084]" />
                        <span className="relative z-10">
                          {watchedCount === sortedParts.length
                            ? 'Rewatch'
                            : `Next: Ch. ${nextChapterNumber}`}
                        </span>
                        <ChevronRight className="relative z-10 h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform duration-300 group-hover/next:translate-x-0.5 group-hover/next:text-zinc-300" />
                      </span>
                    </span>
                  </Link>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-2.5">
              <div className="flex items-center rounded-full bg-[#0b0b0c] p-1 border border-white/[0.08] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.06)]">
                <button
                  type="button"
                  onClick={() => { triggerHapticOnly(); setOrderMode('release'); }}
                  aria-pressed={orderMode === 'release'}
                  className={`relative flex h-8 items-center justify-center rounded-full px-3.5 text-[11px] font-bold transition-colors duration-300 sm:px-3 sm:text-[10px] ${orderMode === 'release' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
                >
                  {orderMode === 'release' && (
                    <motion.div
                      layoutId="order-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-gradient-to-b from-[#3a3a3f] via-[#232326] to-[#161618] border border-white/[0.14] shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),inset_0_-1px_2px_rgba(0,0,0,0.6),0_4px_12px_rgba(0,0,0,0.65)]"
                    />
                  )}
                  <span className="relative z-10">Release</span>
                </button>
                <button
                  type="button"
                  onClick={() => { triggerHapticOnly(); setOrderMode('story'); }}
                  aria-pressed={orderMode === 'story'}
                  className={`relative flex h-8 items-center justify-center rounded-full px-3.5 text-[11px] font-bold transition-colors duration-300 sm:px-3 sm:text-[10px] ${orderMode === 'story' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
                >
                  {orderMode === 'story' && (
                    <motion.div
                      layoutId="order-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-gradient-to-b from-[#3a3a3f] via-[#232326] to-[#161618] border border-white/[0.14] shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),inset_0_-1px_2px_rgba(0,0,0,0.6),0_4px_12px_rgba(0,0,0,0.65)]"
                    />
                  )}
                  <span className="relative z-10">Story</span>
                </button>
              </div>
              <div className="flex items-center rounded-full bg-[#0b0b0c] p-1 border border-white/[0.08] shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.06)]">
                <button
                  type="button"
                  onClick={() => {
                    triggerHapticOnly();
                    setViewMode('grid');
                  }}
                  aria-label="Cards view"
                  title="Cards"
                  className={`relative flex h-8 w-11 items-center justify-center rounded-full transition-colors duration-300 ${viewMode === 'grid' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                >
                  {viewMode === 'grid' && (
                    <motion.div
                      layoutId="active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-gradient-to-b from-[#3a3a3f] via-[#232326] to-[#161618] border border-white/[0.14] shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),inset_0_-1px_2px_rgba(0,0,0,0.6),0_4px_12px_rgba(0,0,0,0.65)] overflow-hidden"
                    >
                      <div className="absolute inset-x-1.5 top-0 h-[45%] rounded-full bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                    </motion.div>
                  )}
                  <RectangleHorizontal className="relative z-10 w-4 h-4 stroke-[2.2]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHapticOnly();
                    setViewMode('timeline');
                  }}
                  aria-label="Timeline view"
                  title="Timeline"
                  className={`relative flex h-8 w-11 items-center justify-center rounded-full transition-colors duration-300 ${viewMode === 'timeline' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                >
                  {viewMode === 'timeline' && (
                    <motion.div
                      layoutId="active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-gradient-to-b from-[#3a3a3f] via-[#232326] to-[#161618] border border-white/[0.14] shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),inset_0_-1px_2px_rgba(0,0,0,0.6),0_4px_12px_rgba(0,0,0,0.65)] overflow-hidden"
                    >
                      <div className="absolute inset-x-1.5 top-0 h-[45%] rounded-full bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                    </motion.div>
                  )}
                  <GitCommitVertical className="relative z-10 w-4 h-4 stroke-[2.4]" />
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-20 shrink-0">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex items-center justify-between gap-2 sm:shrink-0">
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#ff9068]" />
                <span className="truncate">Franchise Completion · {orderMode === 'story' ? 'Story order' : 'Release order'}</span>
              </span>
              <span className="shrink-0 text-[11px] font-semibold tabular-nums text-zinc-300 sm:hidden">
                {watchedCount}/{sortedParts.length}
              </span>
            </div>
            <div className="w-full min-w-0 sm:max-w-[380px] sm:flex-1">
              <FranchiseProgress
                segments={sortedParts.map((part) => ({ key: getMediaKey(part), title: getItemTitle(part), watched: isItemWatched(part) }))}
                countLabel={`${watchedCount}/${sortedParts.length}`}
              />
            </div>
          </div>
        </div>

        <div className={`relative z-20 ${viewMode === 'timeline' ? 'max-h-[380px] overflow-y-auto no-scrollbar pr-1' : ''}`}>
          {viewMode === 'grid' && (
            <AnimatePresence mode="wait">
              <motion.div
                key="grid-view"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                ref={moviePartsContainerRef}
                className="relative flex gap-3 sm:gap-4 pb-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden scroll-smooth -mx-4 px-4 scroll-px-4 sm:mx-0 sm:px-0 sm:scroll-px-0 no-scrollbar"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                {sortedParts.map((part, index) => {
                  const isWatched = isItemWatched(part);
                  const title = getItemTitle(part);
                  const releaseYear = getItemDate(part)?.slice(0, 4) || 'TBA';
                  const key = getMediaKey(part);

                  return (
                    <div key={part.id} className="flex-shrink-0 snap-start group/card">
                      <SpatialCard containerRef={moviePartsContainerRef} index={index}>
                        <div className="relative w-[144px] sm:w-[155px] md:w-[170px]">
                          <Link
                            to={getItemRoute(part)}
                            onClick={handleMovieClick}
                            className="block focus:outline-none"
                            aria-label={`View ${title}`}
                          >
                            <div className="relative overflow-hidden rounded-xl border border-white/10 bg-[#111] transition-all duration-500 group-hover/card:border-white/20 group-hover/card:shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
                              <div className="relative aspect-[2/3] overflow-hidden bg-black">
                                {part.poster_path ? (
                                  <img
                                    src={`https://image.tmdb.org/t/p/w500${part.poster_path}`}
                                    alt={title}
                                    loading="lazy"
                                    className={`w-full h-full object-cover transition-transform duration-700 ease-out group-hover/card:scale-105 ${isWatched ? 'opacity-60' : 'opacity-100'}`}
                                  />
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-[#1b1d22] text-zinc-600">
                                    <ImageOff className="w-5 h-5 stroke-[1.5]" />
                                    <span className="text-[10px] font-medium uppercase tracking-wider">No Poster</span>
                                  </div>
                                )}

                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent opacity-75 transition-opacity duration-300 group-hover/card:opacity-35" />

                                <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-300 group-hover/card:opacity-100 bg-black/15 backdrop-blur-[1px]">
                                  <div className="flex h-10 w-10 scale-90 items-center justify-center rounded-full bg-gradient-to-br from-[#ff4b1f] to-[#ff9068] text-white shadow-[0_0_15px_rgba(255,75,31,0.5)] transition-transform duration-300 group-hover/card:scale-100">
                                    <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                                  </div>
                                </div>

                                <div className="absolute top-2 left-2">
                                  <span className="rounded-md border border-white/10 bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300 backdrop-blur-md">
                                    {releaseYear}
                                  </span>
                                </div>

                                {(part.vote_average ?? 0) > 0 && (
                                  <div className="absolute top-2 right-2">
                                    <span className="flex items-center gap-0.5 rounded-md border border-white/10 bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-500 backdrop-blur-md">
                                      <Star className="w-2.5 h-2.5 fill-amber-500 stroke-none" />
                                      {(part.vote_average ?? 0).toFixed(1)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="mt-2.5 px-0.5 text-left relative">
                              <h3 className="text-[13px] font-medium leading-snug text-zinc-200 line-clamp-1 transition-colors group-hover/card:text-white pr-4">
                                {title}
                              </h3>
                              {isWatched && (
                                <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-green-500">
                                  <CheckCircle2 className="w-3 h-3" /> Watched
                                </p>
                              )}

                              <div className="absolute bottom-0 right-0 z-30">
                                <StatusCluster
                                  favorite={favoriteKeys.has(key)}
                                  inMyList={myListKeys.has(key)}
                                  inWatchlist={watchlistKeys.has(key)}
                                  watched={isWatched}
                                />
                              </div>
                            </div>
                          </Link>

                          <div className={`absolute inset-x-1.5 ${isWatched ? 'bottom-[52px] sm:bottom-[62px]' : 'bottom-[32px] sm:bottom-[42px]'} z-40 flex items-center justify-between sm:justify-center gap-0.5 sm:gap-1 rounded-2xl border border-white/10 bg-black/65 p-1 sm:p-1.5 shadow-xl backdrop-blur-xl transition-all duration-200 sm:translate-y-3 sm:opacity-0 sm:group-hover/card:translate-y-0 sm:group-hover/card:opacity-100 sm:group-focus-within/card:translate-y-0 sm:group-focus-within/card:opacity-100`}>
                            <button type="button" onClick={(e) => { e.preventDefault(); triggerHapticOnly(); toggleFavorite(part); }} className={`${actionButtonClass} ${favoriteKeys.has(key) ? "text-rose-400 hover:text-rose-300" : "hover:text-rose-300"}`} title="Favourite">
                              <Heart className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${favoriteKeys.has(key) ? "fill-current" : ""}`} />
                            </button>
                            <button type="button" onClick={(e) => {
                              e.preventDefault();
                              triggerHapticOnly();
                              if (isWatched) toggleWatched(part);
                              else { setWatchDateItem(part); setWatchDateStep("root"); setShowPicker(false); setWatchDateMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1)); setWatchDateSelectedKey(dateKey(new Date())); }
                            }} className={`${actionButtonClass} ${isWatched ? "text-emerald-400 hover:text-emerald-300" : "hover:text-emerald-300"}`} title="Mark Watched">
                              <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            </button>
                            <button type="button" onClick={(e) => { e.preventDefault(); triggerHapticOnly(); setFolderPickerItem(part); setShowFolderPicker(true); }} className={`${actionButtonClass} ${myListKeys.has(key) ? "text-fuchsia-400 hover:text-fuchsia-300" : "hover:text-fuchsia-300"}`} title="Manage List">
                              <ListChecks className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            </button>
                            <button type="button" onClick={(e) => { e.preventDefault(); triggerHapticOnly(); toggleWatchlist(part); }} className={`${actionButtonClass} ${watchlistKeys.has(key) ? "text-blue-400 hover:text-blue-300" : "hover:text-blue-300"}`} title="Watchlist">
                              {watchlistKeys.has(key) ? <BookmarkMinus className="h-3 w-3 sm:h-3.5 sm:w-3.5" /> : <Bookmark className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
                            </button>
                            <button type="button" onClick={(e) => { e.preventDefault(); triggerHapticOnly(); setActionItem(part); }} className={actionButtonClass} title="More Actions">
                              <MoreHorizontal className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                            </button>
                          </div>
                        </div>
                      </SpatialCard>
                    </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>
          )}

          {viewMode === 'timeline' && (
            <AnimatePresence mode="wait">
              <motion.div
                key="timeline-view"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="relative py-2"
              >
                <div className="absolute left-[18px] sm:left-[20px] top-4 bottom-4 w-px bg-gradient-to-b from-[#ff4b1f]/50 via-white/10 to-transparent" />

                <div className="space-y-2.5 sm:space-y-3">
                  {sortedParts.map((part, index) => {
                    const isWatched = isItemWatched(part);
                    const title = getItemTitle(part);
                    const releaseYear = getItemDate(part) || 'TBA';
                    const key = getMediaKey(part);

                    return (
                      <div
                        key={part.id}
                        className="relative flex items-center gap-2.5 sm:gap-4 group/timeline"
                      >
                        <div
                          className={`relative z-10 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border shrink-0 transition-colors shadow-sm ${isWatched
                            ? 'bg-[#0a1f11] border-green-800/50 text-green-500'
                            : 'bg-[#1a1a1a] border-white/10 text-zinc-500'
                            }`}
                        >
                          {isWatched ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <span className="text-[12px] font-semibold">{index + 1}</span>
                          )}
                        </div>

                        <Link
                          to={getItemRoute(part)}
                          onClick={handleMovieClick}
                          className="flex-1 focus:outline-none min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#151515] hover:bg-[#1a1a1a] p-2.5 sm:p-3 transition-all duration-300 group-hover/timeline:border-white/15">
                            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                              <div className="relative h-14 w-10 rounded-lg overflow-hidden bg-black border border-white/5 shrink-0">
                                {part.poster_path ? (
                                  <img
                                    src={`https://image.tmdb.org/t/p/w185${part.poster_path}`}
                                    alt={title}
                                    className={`h-full w-full object-cover ${isWatched ? 'opacity-50' : 'opacity-90'}`}
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-zinc-600">
                                    <ImageOff className="w-3.5 h-3.5" />
                                  </div>
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <h3 className="text-[14px] font-semibold text-zinc-200 group-hover/timeline:text-white transition-colors truncate">
                                  {title}
                                </h3>
                                <div className="flex items-center gap-3 mt-1.5 text-[12px] text-zinc-400 font-medium">
                                  <span className="flex items-center gap-1.5">
                                    <Calendar className="w-3.5 h-3.5 text-green-500" />
                                    {releaseYear}
                                  </span>
                                  {part.runtime && (
                                    <span className="flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-zinc-500" />
                                      {part.runtime}m
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 sm:gap-3 shrink-0">
                              {(part.vote_average ?? 0) > 0 && (
                                <div className="hidden sm:flex items-center gap-1 rounded-md border border-white/10 bg-[#111] px-1.5 py-0.5 text-[11px] font-bold text-amber-500">
                                  <Star className="w-3 h-3 fill-amber-500 stroke-none" />
                                  {(part.vote_average ?? 0).toFixed(1)}
                                </div>
                              )}

                              <div className="hidden sm:block">
                                <StatusCluster
                                  favorite={favoriteKeys.has(key)}
                                  inMyList={myListKeys.has(key)}
                                  inWatchlist={watchlistKeys.has(key)}
                                  watched={isWatched}
                                />
                              </div>

                              <button
                                type="button"
                                onClick={(e) => { e.preventDefault(); e.stopPropagation(); triggerHapticOnly(); setActionItem(part); }}
                                className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/55 text-white/80 shadow-[0_4px_14px_rgba(0,0,0,0.35)] backdrop-blur-xl transition hover:bg-black/75 hover:text-white active:scale-90"
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </button>

                              <div className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition-all duration-300 group-hover/timeline:bg-white/10 group-hover/timeline:text-white">
                                <ChevronRight className="w-4 h-4" />
                              </div>
                            </div>
                          </div>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </div>

        {viewMode === 'grid' && (
          <div className="relative z-20 flex items-center justify-center gap-1.5 text-[10px] font-medium text-zinc-500 sm:hidden uppercase tracking-widest shrink-0">
            <span>Swipe to explore</span>
            <div className="w-1.5 h-1.5 rounded-full bg-[#ff4b1f] animate-pulse" />
          </div>
        )}
      </motion.section>

      {createPortal(
        <>
          <AnimatePresence>
            {watchDateItem && (
              <div className="fixed inset-0 z-[10090] flex items-end justify-center sm:items-center sm:p-5">
                <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-label="Close date picker" onClick={() => setWatchDateItem(null)} className="absolute inset-0 bg-black/70 backdrop-blur-md transition-opacity" />
                <motion.div
                  initial={{ opacity: 0, y: 40, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 40, scale: 0.98 }}
                  className="relative z-10 flex w-full max-w-[400px] flex-col overflow-hidden rounded-t-[32px] border border-white/10 bg-zinc-950/95 shadow-[0_30px_100px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-3xl sm:rounded-[32px]"
                >
                  <div className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-white/15 sm:hidden" />
                  <div className="relative flex shrink-0 items-center gap-3.5 overflow-hidden border-b border-white/[0.06] p-4 sm:p-5">
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-emerald-500/5 to-transparent" />
                    <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-900 shadow-lg">
                      {watchDateItem.poster_path ? <img src={`https://image.tmdb.org/t/p/w185${watchDateItem.poster_path}`} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <ImageOff className="h-6 w-6 m-auto text-zinc-600" />}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                    </div>
                    <div className="relative min-w-0 flex-1">
                      <p className="truncate text-sm font-black tracking-tight text-white">{getItemTitle(watchDateItem)}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {watchDateItem.media_type === "tv" ? "Series" : "Film"}{getItemDate(watchDateItem).slice(0, 4) ? ` · ${getItemDate(watchDateItem).slice(0, 4)}` : ""}
                      </p>
                    </div>
                    <button type="button" onClick={() => setWatchDateItem(null)} className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 transition-all hover:bg-white/10 hover:text-white active:scale-95"><X className="h-4 w-4" /></button>
                  </div>

                  <div className="p-4 sm:p-5">
                    {watchDateStep === "root" ? (
                      <div>
                        <div className="mb-4 px-1">
                          <h3 className="text-base font-black tracking-tight text-white">When did you watch it?</h3>
                          <p className="mt-1 text-[11px] font-medium text-zinc-500">Select a quick option or choose a specific date.</p>
                        </div>

                        <div className="space-y-2.5">
                          <button type="button" onClick={() => handleSaveWatchDate(watchDateItem, new Date())} className="group flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition-all hover:border-white/15 hover:bg-white/[0.06] active:scale-[0.99]">
                            <div className="flex items-center gap-3">
                              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 border border-white/5 text-zinc-400 group-hover:text-emerald-400 group-hover:border-emerald-400/20 group-hover:bg-emerald-400/10 transition-colors">
                                <Clock className="h-4 w-4" />
                              </span>
                              <div>
                                <span className="block text-sm font-bold text-white group-hover:text-emerald-50">Just Now</span>
                                <span className="block text-[10px] font-medium text-zinc-500">Mark as watched today</span>
                              </div>
                            </div>
                            <ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                          </button>

                          {(() => {
                            const releaseStr = getItemDate(watchDateItem);
                            const releaseDateObj = releaseStr ? new Date(`${releaseStr}T12:00:00`) : null;
                            const todayEnd = new Date();
                            todayEnd.setHours(23, 59, 59, 999);
                            const validReleaseDate = releaseDateObj && !Number.isNaN(releaseDateObj.getTime()) && releaseDateObj <= todayEnd ? releaseDateObj : null;
                            return (
                              <button type="button" disabled={!validReleaseDate} onClick={() => { if (validReleaseDate) handleSaveWatchDate(watchDateItem, validReleaseDate); }} className="group flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition-all hover:border-white/15 hover:bg-white/[0.06] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-white/[0.08] disabled:hover:bg-white/[0.03]">
                                <div className="flex items-center gap-3">
                                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 border border-white/5 text-zinc-400 group-hover:text-amber-400 group-hover:border-amber-400/20 group-hover:bg-amber-400/10 transition-colors">
                                    <Calendar className="h-4 w-4" />
                                  </span>
                                  <div>
                                    <span className="block text-sm font-bold text-white group-hover:text-amber-50">Release Date</span>
                                    <span className="block text-[10px] font-medium text-zinc-500">{validReleaseDate ? formatWatchDate(validReleaseDate) : "Unavailable"}</span>
                                  </div>
                                </div>
                                <ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all" />
                              </button>
                            );
                          })()}

                          <button type="button" onClick={() => setWatchDateStep("calendar")} className="group flex w-full items-center justify-between rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.08] p-3.5 text-left transition-all hover:border-emerald-400/30 hover:bg-emerald-400/[0.12] active:scale-[0.99]">
                            <div className="flex items-center gap-3">
                              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 transition-colors">
                                <CalendarDays className="h-4 w-4" />
                              </span>
                              <div>
                                <span className="block text-sm font-bold text-emerald-100">Pick a Date</span>
                                <span className="block text-[10px] font-medium text-emerald-400/70">Open the calendar</span>
                              </div>
                            </div>
                            <ChevronRight className="h-4 w-4 text-emerald-500/50 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <button type="button" onClick={() => { setWatchDateStep("root"); setShowPicker(false); }} className="mb-3 flex items-center gap-1 text-[10px] font-bold text-zinc-500 hover:text-white transition-colors">
                          <ChevronLeft className="h-3.5 w-3.5" />Back
                        </button>

                        <div className="relative w-full overflow-hidden rounded-3xl border border-white/10 bg-[#0a0a0a] shadow-[0_24px_80px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.1)]">
                          <div className="pointer-events-none absolute left-1/2 top-0 h-32 w-[80%] -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[60px]" />

                          <div className="relative p-5">
                            <div className="mb-6 flex items-center justify-between">
                              <button type="button" onClick={() => setWatchDateMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 backdrop-blur-md transition-all hover:bg-white/10 hover:text-white active:scale-95">
                                <ChevronLeft className="h-4 w-4" />
                              </button>
                              <button type="button" onClick={() => setShowPicker(!showPicker)} className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2 transition hover:bg-white/5 active:scale-[0.98]">
                                <span className="text-base font-black tracking-wide text-white">{watchDateMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
                                <ChevronDown className={`h-4 w-4 text-emerald-500 transition-transform duration-300 ${showPicker ? 'rotate-180' : ''}`} />
                              </button>
                              <button type="button" disabled={watchDateMonth.getFullYear() >= new Date().getFullYear() && watchDateMonth.getMonth() >= new Date().getMonth()} onClick={() => setWatchDateMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 backdrop-blur-md transition-all hover:bg-white/10 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-30">
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            </div>

                            <AnimatePresence>
                              {showPicker && (
                                <>
                                  <div className="fixed inset-0 z-40" onClick={() => setShowPicker(false)} />
                                  <motion.div initial={{ opacity: 0, y: -10, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.95 }} transition={{ type: "spring", stiffness: 400, damping: 30 }} className="absolute left-4 right-4 top-[72px] z-50 overflow-hidden rounded-2xl border border-white/10 bg-[#111]/95 shadow-[0_30px_60px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.1)] backdrop-blur-3xl">
                                    <div className="p-4">
                                      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                        {Array.from({ length: new Date().getFullYear() - 1900 + 1 }, (_, i) => new Date().getFullYear() - i).map((year) => {
                                          const isYearActive = watchDateMonth.getFullYear() === year;
                                          const isYearDisabled = year > new Date().getFullYear();
                                          return (
                                            <button key={year} type="button" disabled={isYearDisabled} onClick={() => {
                                              const safeMonth = year === new Date().getFullYear() ? Math.min(watchDateMonth.getMonth(), new Date().getMonth()) : watchDateMonth.getMonth();
                                              setWatchDateMonth(new Date(year, safeMonth, 1));
                                            }} className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition-all duration-200 ${isYearActive ? 'bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.4)]' : isYearDisabled ? 'text-zinc-700 cursor-not-allowed' : 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white'}`}>
                                              {year}
                                            </button>
                                          );
                                        })}
                                      </div>
                                      <div className="grid grid-cols-3 gap-2">
                                        {Array.from({ length: 12 }, (_, month) => {
                                          const isMonthActive = watchDateMonth.getMonth() === month;
                                          const isMonthDisabled = watchDateMonth.getFullYear() === new Date().getFullYear() && month > new Date().getMonth();
                                          return (
                                            <button key={month} type="button" disabled={isMonthDisabled} onClick={() => { setWatchDateMonth(new Date(watchDateMonth.getFullYear(), month, 1)); setShowPicker(false); }} className={`rounded-xl py-2.5 text-xs font-bold transition-all duration-200 active:scale-95 ${isMonthActive ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : isMonthDisabled ? 'text-zinc-700 cursor-not-allowed' : 'bg-white/[0.02] text-zinc-400 border border-transparent hover:bg-white/[0.08] hover:text-white'}`}>
                                              {new Date(2000, month, 1).toLocaleDateString(undefined, { month: 'short' })}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </motion.div>
                                </>
                              )}
                            </AnimatePresence>

                            <div className="mb-4 grid grid-cols-7 gap-1 text-center">
                              {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((day, index) => (
                                <span key={`${day}-${index}`} className="py-1 text-[9px] font-bold uppercase tracking-[0.15em] text-zinc-500">{day}</span>
                              ))}
                            </div>

                            <div className="grid grid-cols-7 gap-y-2 gap-x-1 text-center">
                              {buildCalendarDays(watchDateMonth).map((date) => {
                                const key = dateKey(date);
                                const outsideMonth = date.getMonth() !== watchDateMonth.getMonth();
                                const todayEnd = new Date();
                                todayEnd.setHours(23, 59, 59, 999);
                                const future = date > todayEnd;
                                const selected = watchDateSelectedKey === key;
                                const isToday = key === dateKey(new Date());
                                return (
                                  <button type="button" key={key} disabled={future} onClick={() => setWatchDateSelectedKey(key)} className={`group relative mx-auto flex h-9 w-9 items-center justify-center rounded-xl text-[13px] font-semibold transition-all duration-300 ${selected ? 'bg-emerald-500 text-zinc-950 shadow-[0_0_20px_rgba(16,185,129,0.6)] scale-110 z-10 font-black' : outsideMonth ? 'text-zinc-600 hover:bg-white/5' : 'text-zinc-200 hover:bg-white/10 hover:scale-105'} disabled:cursor-not-allowed disabled:opacity-20`}>
                                    {date.getDate()}
                                    {isToday && !selected && <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="border-t border-white/5 bg-white/[0.01] p-4">
                            <button type="button" onClick={() => handleSaveWatchDate(watchDateItem, keyToDate(watchDateSelectedKey))} className="flex w-full items-center justify-between rounded-xl bg-zinc-900 border border-white/10 px-4 py-3.5 transition hover:bg-zinc-800 active:scale-[0.98] group">
                              <div className="flex flex-col items-start">
                                <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-500">Selected Date</span>
                                <span className="text-sm font-black text-white">{formatWatchDate(keyToDate(watchDateSelectedKey))}</span>
                              </div>
                              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-transform group-hover:scale-110 group-active:scale-95">
                                <Check className="h-4 w-4 stroke-[3]" />
                              </div>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {actionItem && (
              <div className="fixed inset-0 z-[10020] flex items-end justify-center sm:items-center sm:p-5">
                <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/72 backdrop-blur-md" onClick={() => setActionItem(null)} aria-label="Close actions" />
                <motion.div initial={{ y: 70, opacity: 0, scale: 0.985 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 50, opacity: 0, scale: 0.985 }} transition={{ type: "spring", stiffness: 380, damping: 34 }} className="relative z-10 max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-[30px] border border-white/10 bg-zinc-950 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-20px_70px_rgba(0,0,0,0.72)] sm:rounded-[30px] sm:p-5">
                  <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" />
                  <div className="mb-4 flex items-center gap-3">
                    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-900">
                      {actionItem.poster_path && <img src={`https://image.tmdb.org/t/p/w342${actionItem.poster_path}`} alt="" className="h-full w-full object-cover" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-black text-white">{getItemTitle(actionItem)}</h3>
                      <p className="mt-1 text-[10px] text-zinc-500">{actionItem.media_type === "tv" ? "Series" : "Film"} · {getItemDate(actionItem).slice(0, 4) || "Year unavailable"}</p>
                    </div>
                    <button type="button" onClick={() => setActionItem(null)} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white"><X className="h-4 w-4" /></button>
                  </div>

                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">Your library</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button type="button" disabled={isSaving} onClick={() => toggleFavorite(actionItem)} className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-[10px] font-bold transition active:scale-[0.98] ${favoriteKeys.has(getMediaKey(actionItem)) ? "border-rose-500/20 bg-rose-500/10 text-rose-300" : "border-white/[0.07] bg-white/[0.035] text-zinc-300 hover:bg-white/[0.06]"}`}>
                      <Heart className={`h-4 w-4 ${favoriteKeys.has(getMediaKey(actionItem)) ? "fill-current" : ""}`} />
                      {favoriteKeys.has(getMediaKey(actionItem)) ? "Unfavourite" : "Favourite"}
                    </button>
                    <button type="button" disabled={isSaving} onClick={() => {
                      if (isItemWatched(actionItem)) {
                        toggleWatched(actionItem);
                      } else {
                        setActionItem(null);
                        setWatchDateItem(actionItem); setWatchDateStep("root"); setShowPicker(false); setWatchDateMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1)); setWatchDateSelectedKey(dateKey(new Date()));
                      }
                    }} className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-[10px] font-bold transition active:scale-[0.98] ${isItemWatched(actionItem) ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300" : "border-white/[0.07] bg-white/[0.035] text-zinc-300 hover:bg-white/[0.06]"}`}>
                      <Check className="h-4 w-4" />
                      {isItemWatched(actionItem) ? "Remove Watched" : "Mark Watched"}
                    </button>
                    <button type="button" disabled={isSaving} onClick={() => toggleWatchlist(actionItem)} className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-[10px] font-bold transition active:scale-[0.98] ${watchlistKeys.has(getMediaKey(actionItem)) ? "border-blue-500/20 bg-blue-500/10 text-blue-300" : "border-white/[0.07] bg-white/[0.035] text-zinc-300 hover:bg-white/[0.06]"}`}>
                      {watchlistKeys.has(getMediaKey(actionItem)) ? <BookmarkMinus className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                      {watchlistKeys.has(getMediaKey(actionItem)) ? "Remove Watchlist" : "Add Watchlist"}
                    </button>
                    <button type="button" disabled={isSaving} onClick={() => {
                      setActionItem(null);
                      setFolderPickerItem(actionItem);
                      setShowFolderPicker(true);
                    }} className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-[10px] font-bold transition active:scale-[0.98] ${myListKeys.has(getMediaKey(actionItem)) ? "border-fuchsia-500/20 bg-fuchsia-500/10 text-fuchsia-300" : "border-white/[0.07] bg-white/[0.035] text-zinc-300 hover:bg-white/[0.06]"}`}>
                      <ListChecks className="h-4 w-4" />
                      {myListKeys.has(getMediaKey(actionItem)) ? "Manage List" : "Add to My List"}
                    </button>
                  </div>
                  <p className="mt-3 text-center text-[9px] leading-relaxed text-zinc-600">Your status updates sync across your Cinescape library.</p>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {showFolderPicker && folderPickerItem && (
              <div className="fixed inset-0 z-[10030] flex items-end justify-center sm:items-center sm:p-5">
                <motion.button
                  type="button"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 bg-black/70 backdrop-blur-md"
                  onClick={() => { setShowFolderPicker(false); setFolderPickerItem(null); }}
                  aria-label="Close My List picker"
                />
                <motion.div
                  initial={{ y: 50, opacity: 0, scale: 0.95 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: 50, opacity: 0, scale: 0.95 }}
                  transition={{ type: "spring", stiffness: 400, damping: 35 }}
                  className="relative z-10 w-full max-w-[440px] overflow-hidden rounded-t-[28px] border border-white/10 bg-[#0e0b13] shadow-[0_30px_100px_rgba(0,0,0,0.9)] sm:rounded-[28px]"
                >
                  <div className="relative p-6 pb-4">
                    <button
                      type="button"
                      onClick={() => { setShowFolderPicker(false); setFolderPickerItem(null); }}
                      className="absolute right-5 top-5 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-neutral-400 transition-all hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-purple-400">My List</p>
                    <h3 className="mt-1 text-xl font-black tracking-tight text-white">
                      {myListKeys.has(getMediaKey(folderPickerItem)) ? "Manage List" : "Add to List"}
                    </h3>
                    <p className="mt-1.5 text-[13px] text-neutral-400">
                      Add or remove this title from your collections.
                    </p>
                  </div>

                  <div className="max-h-[55dvh] overflow-y-auto px-5 pb-6 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {myListFolders.length ? (
                      <div className="space-y-2.5">
                        {myListFolders.map((folder) => {
                          const itemKey = getMediaKey(folderPickerItem);
                          const isInFolder = folderItemsMap[folder.id]?.includes(itemKey);
                          return (
                            <button
                              type="button"
                              key={folder.id}
                              disabled={isSaving}
                              onClick={() => {
                                if (isInFolder) removeFromSpecificFolder(folderPickerItem, folder.id);
                                else addToMyList(folderPickerItem, folder.id);
                              }}
                              className={`group flex w-full items-center gap-4 rounded-[18px] border p-3.5 text-left transition-all duration-300 active:scale-[0.98] disabled:opacity-50 ${isInFolder
                                ? 'border-purple-500/40 bg-[#221633] shadow-[0_0_20px_rgba(168,85,247,0.1)]'
                                : 'border-white/5 bg-[#1a1a1a] hover:bg-[#222222]'
                                }`}
                            >
                              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${isInFolder
                                ? 'bg-purple-500/20 text-purple-300'
                                : 'bg-white/5 text-neutral-500 group-hover:text-neutral-300'
                                }`}>
                                {isInFolder ? <Check className="h-5 w-5 stroke-[3]" /> : <ListChecks className="h-5 w-5" />}
                              </span>

                              <div className="min-w-0 flex-1">
                                <p className={`truncate text-[14px] font-bold ${isInFolder ? 'text-white' : 'text-neutral-200'}`}>
                                  {folder.name}
                                </p>
                                <p className={`text-[11px] font-medium ${isInFolder ? 'text-purple-300/80' : 'text-neutral-500'}`}>
                                  {isInFolder ? 'In this list' : 'Not in this list'}
                                </p>
                              </div>

                              <span className={`text-[10px] font-black uppercase tracking-wider ${isInFolder ? 'text-purple-400' : 'text-neutral-600 group-hover:text-neutral-400'
                                }`}>
                                {isInFolder ? 'Remove' : 'Add'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center rounded-[18px] border border-dashed border-white/10 bg-white/[0.02] px-4 py-10 text-center">
                        <ListChecks className="mx-auto mb-3 h-8 w-8 text-neutral-600" />
                        <p className="text-sm font-bold text-neutral-200">No collections yet</p>
                        <p className="mt-1 max-w-[200px] text-[11px] leading-relaxed text-neutral-500">Create a list from your My List page to start organizing.</p>
                      </div>
                    )}
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </>,
        document.body
      )}
    </>
  );
};

export default FilmCollection;