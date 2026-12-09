import { TMDB_API_KEY } from '../config/env.ts';
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import axios from "axios";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, BookmarkMinus, Calendar, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Heart, ImageOff, ListChecks, MoreHorizontal, Play, X } from "lucide-react";
import { collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { useAuth } from "../context/AuthContext.tsx";
import { db } from "../config/firebase.ts";

const TMDB_KEY = TMDB_API_KEY;

interface SimilarItem {
  id: number;
  title?: string;
  name?: string;
  backdrop_path?: string | null;
  poster_path?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  vote_average?: number;
  genre_ids?: number[];
  popularity?: number;
  media_type?: "movie" | "tv";
}

interface SimilarTitlesProps {
  mediaType: "movie" | "tv";
  currentId: number;
  genreIds?: number[];
  title?: string;
  subtitle?: string;
}

interface MyListFolder {
  id: string;
  name: string;
}

const GENRE_MAP: Record<number, string> = {
  28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary",
  18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History", 27: "Horror", 10402: "Music",
  9648: "Mystery", 10749: "Romance", 878: "Sci-Fi", 10770: "TV Movie", 53: "Thriller",
  10752: "War", 37: "Western", 10759: "Action & Adventure", 10762: "Kids", 10763: "News",
  10764: "Reality", 10765: "Sci-Fi & Fantasy", 10766: "Soap", 10767: "Talk", 10768: "War & Politics",
};

const getMediaKey = (item: SimilarItem, mediaType: "movie" | "tv") => `${mediaType}-${item.id}`;
const getTitle = (item: SimilarItem) => item.title || item.name || "Untitled";
const getYear = (item: SimilarItem) => {
  const value = item.release_date || item.first_air_date;
  if (!value) return 0;
  const year = new Date(value).getFullYear();
  return Number.isFinite(year) ? year : 0;
};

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

const Rating = ({ rating = 0 }: { rating?: number }) => {
  const percentage = Math.round((rating / 10) * 100);
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;
  const color = percentage < 50 ? "#FF3B30" : percentage < 70 ? "#FFCC00" : "#34C759";

  return (
    <div className="relative flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/60 shadow-md backdrop-blur-xl sm:h-9 sm:w-9">
      <svg className="-rotate-90 h-7 w-7 sm:h-8 sm:w-8" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r={radius} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="2.5" />
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-1000 ease-out"
        />
      </svg>
      <span className="absolute text-[9px] font-semibold tracking-tighter text-white">{percentage}%</span>
    </div>
  );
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
    <div className="flex items-center -space-x-1.5">
      {badges.map((badge) => (
        <span key={badge.key} title={badge.label} aria-label={badge.label} className={`flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-[2.5px] border-neutral-950 text-white sm:h-5 sm:min-w-5 sm:border-2 ${badge.className}`}>
          {badge.icon}
        </span>
      ))}
    </div>
  );
};

const Card = ({
  item, mediaType, index, favorite, inMyList, inWatchlist, watched, onToggleFavorite, onToggleWatchlist, onToggleWatched, onOpenWatchMenu, onOpenMyList, onOpenActions,
}: {
  item: SimilarItem; mediaType: "movie" | "tv"; index: number; favorite: boolean; inMyList: boolean; inWatchlist: boolean; watched: boolean;
  onToggleFavorite: (item: SimilarItem) => void; onToggleWatchlist: (item: SimilarItem) => void; onToggleWatched: (item: SimilarItem) => void;
  onOpenWatchMenu: (item: SimilarItem) => void; onOpenMyList: (item: SimilarItem) => void; onOpenActions: (item: SimilarItem) => void;
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [imageErrors, setImageErrors] = useState<{ poster?: boolean; backdrop?: boolean }>({});
  const title = getTitle(item);
  const year = getYear(item);
  const posterUrl = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : null;
  const backdropUrl = item.backdrop_path ? `https://image.tmdb.org/t/p/w780${item.backdrop_path}` : null;
  const genres = (item.genre_ids ?? []).map((id) => GENRE_MAP[id]).filter(Boolean);

  const actionButtonClass = "flex h-8 w-8 items-center justify-center rounded-full text-white/90 transition-all duration-200 hover:bg-white/20 hover:text-white active:scale-90";

  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: (index % 10) * 0.04, ease: [0.22, 1, 0.36, 1] }}
      className="group relative flex w-[140px] shrink-0 snap-start flex-col xs:w-[155px] sm:w-[175px] md:w-[190px]"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div className="relative">
        <Link to={mediaType === "movie" ? `/movie/${item.id}` : `/tv/${item.id}`} aria-label={`Open ${title}`} className="block">
          <div className="relative aspect-[2/3] overflow-hidden rounded-[20px] border border-white/10 bg-neutral-900 shadow-md transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.025] group-hover:border-white/25 group-hover:shadow-2xl group-hover:shadow-black/60">
            {posterUrl && !imageErrors.poster ? (
              <img
                src={posterUrl}
                alt={title}
                loading="lazy"
                onError={() => setImageErrors((prev) => ({ ...prev, poster: true }))}
                className={`absolute inset-0 h-full w-full object-cover transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${isHovered && backdropUrl && !imageErrors.backdrop ? "scale-105 opacity-0" : "scale-100 opacity-100"}`}
              />
            ) : (
              <div className="absolute inset-0 flex h-full w-full flex-col items-center justify-center gap-2 bg-neutral-900 px-3 text-center text-neutral-500">
                <ImageOff className="h-6 w-6 stroke-[1.5] text-neutral-600" />
                <span className="text-[10px] font-medium tracking-tight sm:text-xs">No Preview</span>
              </div>
            )}

            {backdropUrl && !imageErrors.backdrop && (
              <img
                src={backdropUrl}
                alt=""
                onError={() => setImageErrors((prev) => ({ ...prev, backdrop: true }))}
                className={`absolute inset-0 h-full w-full object-cover transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${isHovered ? "scale-100 opacity-100" : "scale-105 opacity-0"}`}
              />
            )}

            <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity duration-500 group-hover:opacity-100">
              <div className="flex h-11 w-11 scale-90 items-center justify-center rounded-full border border-white/40 bg-white/25 shadow-lg backdrop-blur-md transition-transform duration-500 group-hover:scale-100">
                <Play className="h-5 w-5 translate-x-[1px] fill-white text-white" />
              </div>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/60 via-black/15 to-transparent" />

            {item.vote_average !== undefined && item.vote_average > 0 && (
              <div className="absolute right-2.5 top-2.5 z-10">
                <Rating rating={item.vote_average} />
              </div>
            )}

            {year > 0 && (
              <div className="absolute left-2.5 top-2.5 z-10 flex items-center justify-center rounded-md border border-white/20 bg-black/60 px-2 py-1 backdrop-blur-md">
                <span className="text-[10px] font-bold leading-none tracking-wide text-white">{year}</span>
              </div>
            )}
          </div>
        </Link>

        <div className="pointer-events-none absolute -bottom-2.5 left-2.5 z-30">
          <StatusCluster favorite={favorite} inMyList={inMyList} inWatchlist={inWatchlist} watched={watched} />
        </div>

        <div className="absolute bottom-4 left-1/2 z-40 hidden -translate-x-1/2 translate-y-2 scale-95 items-center opacity-0 transition-all duration-300 ease-out group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100 sm:flex">
          <div className="flex items-center gap-1 rounded-[16px] border border-white/20 bg-black/60 p-1 shadow-[0_8px_32px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.2)] backdrop-blur-xl backdrop-saturate-150">
            <button type="button" onClick={() => onToggleFavorite(item)} className={actionButtonClass} aria-label={favorite ? "Remove favourite" : "Add favourite"} title={favorite ? "Remove favourite" : "Favourite"}>
              <Heart className={`h-4 w-4 transition-transform duration-200 ${favorite ? "scale-110 fill-rose-400 text-rose-400" : ""}`} />
            </button>
            <button type="button" onClick={() => watched ? onToggleWatched(item) : onOpenWatchMenu(item)} className={actionButtonClass} aria-label={watched ? "Remove watch history" : "Mark watched"} title={watched ? "Remove watched status" : "Mark watched"}>
              <Check className={`h-4 w-4 ${watched ? "text-emerald-400" : ""}`} />
            </button>
            <button type="button" onClick={() => onOpenMyList(item)} className={actionButtonClass} aria-label={inMyList ? "Manage My List" : "Add to My List"} title={inMyList ? "Manage My List" : "Add to My List"}>
              <ListChecks className={`h-4 w-4 ${inMyList ? "text-fuchsia-300" : ""}`} />
            </button>
            <button type="button" onClick={() => onToggleWatchlist(item)} className={actionButtonClass} aria-label={inWatchlist ? "Remove from watchlist" : "Add to watchlist"} title={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}>
              {inWatchlist ? <BookmarkMinus className="h-4 w-4 text-blue-300" /> : <Bookmark className="h-4 w-4" />}
            </button>
            <button type="button" onClick={() => onOpenActions(item)} className={actionButtonClass} aria-label="More actions" title="More actions">
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenActions(item)}
          aria-label={`More actions for ${title}`}
          className="absolute bottom-3 right-2.5 z-40 flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/60 text-white backdrop-blur-md transition-all duration-200 hover:bg-black/80 active:scale-90 sm:hidden"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-1 px-1">
        <h3 className="line-clamp-1 text-xs font-semibold leading-snug tracking-tight text-white transition-colors duration-300 group-hover:text-white/80 sm:text-sm">
          {title}
        </h3>
        {genres.length > 0 && (
          <span className="line-clamp-1 text-[11px] font-medium text-neutral-400/90">
            {genres.slice(0, 2).join(" • ")}
          </span>
        )}
      </div>
    </motion.article>
  );
};

const SimilarTitles: React.FC<SimilarTitlesProps> = ({ mediaType, currentId, genreIds = [], title = "Similar Titles", subtitle = "Handpicked recommendations" }) => {
  const { user } = useAuth();
  const [items, setItems] = useState<SimilarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [watchlistKeys, setWatchlistKeys] = useState<Set<string>>(new Set());
  const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(new Set());
  const [historyKeys, setHistoryKeys] = useState<Set<string>>(new Set());
  const [myListKeys, setMyListKeys] = useState<Set<string>>(new Set());
  const [folderItemsMap, setFolderItemsMap] = useState<Record<string, string[]>>({});
  const [myListFolders, setMyListFolders] = useState<MyListFolder[]>([]);
  const [actionItem, setActionItem] = useState<SimilarItem | null>(null);
  const [folderPickerItem, setFolderPickerItem] = useState<SimilarItem | null>(null);
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [watchDateItem, setWatchDateItem] = useState<SimilarItem | null>(null);
  const [watchDateStep, setWatchDateStep] = useState<"root" | "calendar">("root");
  const [watchDateMonth, setWatchDateMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [watchDateSelectedKey, setWatchDateSelectedKey] = useState(dateKey(new Date()));
  const [showPicker, setShowPicker] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const genreSet = useMemo(() => new Set(genreIds), [genreIds]);

  const closeWatchDatePicker = () => {
    setWatchDateItem(null);
    setWatchDateStep("root");
    setShowPicker(false);
  };

  const openWatchDatePicker = (item: SimilarItem) => {
    setWatchDateMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    setWatchDateSelectedKey(dateKey(new Date()));
    setWatchDateStep("root");
    setShowPicker(false);
    setWatchDateItem(item);
  };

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

  const fetchItems = async (pageNum: number) => {
    try {
      const [similarRes, recRes] = await Promise.all([
        axios.get(`https://api.themoviedb.org/3/${mediaType}/${currentId}/similar?api_key=${TMDB_KEY}&language=en-US&page=${pageNum}`).then((response) => response.data.results ?? []),
        axios.get(`https://api.themoviedb.org/3/${mediaType}/${currentId}/recommendations?api_key=${TMDB_KEY}&language=en-US&page=${pageNum}`).then((response) => response.data.results ?? []),
      ]);

      const rawItems = [...similarRes, ...recRes];
      if (rawItems.length === 0) {
        setHasMore(false);
        return [];
      }

      const map = new Map<number, SimilarItem>();
      rawItems.forEach((entry: any) => {
        if (!entry || entry.id === currentId) return;
        if (!entry.poster_path && !entry.backdrop_path) return;
        map.set(entry.id, {
          id: entry.id, title: entry.title, name: entry.name, backdrop_path: entry.backdrop_path ?? null,
          poster_path: entry.poster_path ?? null, release_date: entry.release_date ?? null, first_air_date: entry.first_air_date ?? null,
          vote_average: entry.vote_average ?? 0, genre_ids: entry.genre_ids ?? [], popularity: entry.popularity ?? 0, media_type: mediaType,
        });
      });

      return [...map.values()].map((entry) => {
        const overlap = (entry.genre_ids ?? []).filter((genre) => genreSet.has(genre)).length;
        return { item: entry, score: overlap * 1000 + (entry.popularity ?? 0) };
      }).sort((a, b) => b.score - a.score).map(({ item }) => item);
    } catch {
      setHasMore(false);
      return [];
    }
  };

  useEffect(() => {
    let mounted = true;
    const loadInitial = async () => {
      setLoading(true);
      setPage(1);
      setHasMore(true);
      const initialItems = await fetchItems(1);
      if (mounted) {
        setItems(initialItems);
        setLoading(false);
      }
    };

    loadInitial();
    return () => { mounted = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaType, currentId, genreIds]);

  const loadMore = async () => {
    if (isFetchingMore || !hasMore) return;
    setIsFetchingMore(true);
    const nextPage = page + 1;
    const newItems = await fetchItems(nextPage);

    if (newItems.length > 0) {
      setItems((previous) => {
        const existingIds = new Set(previous.map((entry) => entry.id));
        const filteredNew = newItems.filter((entry) => !existingIds.has(entry.id));
        if (filteredNew.length === 0) setHasMore(false);
        return [...previous, ...filteredNew];
      });
      setPage(nextPage);
    } else {
      setHasMore(false);
    }
    setIsFetchingMore(false);
  };

  const handleScroll = () => {
    const element = scrollRef.current;
    if (!element) return;
    const { scrollLeft, scrollWidth, clientWidth } = element;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
    if (scrollLeft + clientWidth >= scrollWidth - 400) loadMore();
  };

  const scrollBy = (direction: number) => {
    const container = scrollRef.current;
    if (!container) return;
    const distance = Math.max(380, Math.round(container.clientWidth * 0.75));
    container.scrollBy({ left: direction * distance, behavior: "smooth" });
  };

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    handleScroll();
    element.addEventListener("scroll", handleScroll, { passive: true });
    return () => element.removeEventListener("scroll", handleScroll);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, page, hasMore, isFetchingMore]);

  const requireAuth = () => {
    if (user?.uid) return true;
    setActionItem(null);
    return false;
  };

  const toggleFavorite = async (item: SimilarItem) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item, mediaType);
    setIsSaving(true);
    try {
      const reference = doc(db, `users/${user!.uid}/favouriteMedia/${key}`);
      if (favoriteKeys.has(key)) await deleteDoc(reference);
      else {
        await setDoc(reference, {
          movieId: item.id, mediaId: item.id, mediaType, title: getTitle(item), posterPath: item.poster_path || "", addedAt: serverTimestamp(),
        }, { merge: true });
      }
    } finally { setIsSaving(false); }
  };

  const toggleWatchlist = async (item: SimilarItem) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item, mediaType);
    setIsSaving(true);
    try {
      const existing = watchlistKeys.has(key);
      const reference = doc(db, `users/${user!.uid}/watchlist/${key}`);
      if (existing) await deleteDoc(reference);
      else {
        await setDoc(reference, {
          movieId: item.id, mediaId: item.id, mediaType, title: getTitle(item), name: item.name || "",
          posterPath: item.poster_path || "", releaseDate: item.release_date || "", first_air_date: item.first_air_date || "",
          genres: (item.genre_ids || []).map((id) => GENRE_MAP[id]).filter(Boolean), vote_average: item.vote_average || 0, addedAt: serverTimestamp(),
        }, { merge: true });
      }
    } finally { setIsSaving(false); }
  };

  const toggleWatched = async (item: SimilarItem) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item, mediaType);
    setIsSaving(true);
    try {
      const reference = doc(db, `users/${user!.uid}/history/${key}`);
      if (historyKeys.has(key)) await deleteDoc(reference);
      else {
        await setDoc(reference, {
          movieId: item.id, mediaId: item.id, mediaType, title: getTitle(item), posterPath: item.poster_path || "", watchedDate: new Date().toISOString(), timestamp: serverTimestamp(),
        }, { merge: true });
      }
    } finally { setIsSaving(false); }
  };

  const handleSaveWatchDate = async (item: SimilarItem, date: Date) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item, mediaType);
    setIsSaving(true);
    try {
      await setDoc(doc(db, `users/${user!.uid}/history/${key}`), {
        movieId: item.id, mediaId: item.id, mediaType, title: getTitle(item), posterPath: item.poster_path || "", watchedDate: date.toISOString(), timestamp: serverTimestamp(),
      }, { merge: true });
      closeWatchDatePicker();
    } finally { setIsSaving(false); }
  };

  const addToMyList = async (item: SimilarItem, folderId: string) => {
    if (!requireAuth() || isSaving || !folderId) return;
    const key = getMediaKey(item, mediaType);
    setIsSaving(true);
    try {
      await setDoc(doc(db, `users/${user!.uid}/customWatchlists/${folderId}/items/${key}`), {
        id: item.id, movieId: item.id, mediaId: item.id, type: mediaType, mediaType, title: getTitle(item),
        poster: item.poster_path || "", posterPath: item.poster_path || "", releaseYear: getYear(item) ? String(getYear(item)) : "",
        voteAverage: item.vote_average || 0, genres: (item.genre_ids || []).map((id) => GENRE_MAP[id]).filter(Boolean), addedAt: serverTimestamp(),
      }, { merge: true });
    } finally { setIsSaving(false); }
  };

  const removeFromSpecificFolder = async (item: SimilarItem, folderId: string) => {
    if (!requireAuth() || isSaving) return;
    const key = getMediaKey(item, mediaType);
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
            return !(id === item.id && type === mediaType);
          });
          if (filtered.length !== data.items.length) {
            await updateDoc(folderRef, { items: filtered });
          }
        }
      }
    } finally { setIsSaving(false); }
  };

  if (loading || items.length === 0) return null;

  return (
    <>
      <section className="relative mx-auto w-full max-w-full overflow-hidden rounded-[28px] border border-white/10 bg-neutral-950/60 p-5 shadow-xl backdrop-blur-2xl sm:p-7">
        <div className="relative z-10 mb-5 flex items-end justify-between gap-4 px-1">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs font-medium tracking-tight text-neutral-400">{subtitle}</p>}
          </div>

          <div className="hidden items-center rounded-full border border-white/[0.08] bg-[#0b0b0c]/90 p-1 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.06)] sm:flex">
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              disabled={!canScrollLeft}
              aria-label="Scroll left"
              className="group/arrow relative flex h-8 w-9 items-center justify-center rounded-full border border-transparent text-zinc-300 transition-all duration-200 hover:border-white/[0.12] hover:bg-gradient-to-b hover:from-[#2e2e33] hover:to-[#1a1a1d] hover:text-white hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.6)] active:scale-90 disabled:pointer-events-none disabled:opacity-25"
            >
              <ChevronLeft className="h-4 w-4 stroke-[2.3] transition-transform duration-200 group-hover/arrow:-translate-x-0.5" />
            </button>
            <div className="mx-0.5 h-3.5 w-[1px] bg-white/[0.07]" />
            <button
              type="button"
              onClick={() => scrollBy(1)}
              disabled={!canScrollRight && !hasMore}
              aria-label="Scroll right"
              className="group/arrow relative flex h-8 w-9 items-center justify-center rounded-full border border-transparent text-zinc-300 transition-all duration-200 hover:border-white/[0.12] hover:bg-gradient-to-b hover:from-[#2e2e33] hover:to-[#1a1a1d] hover:text-white hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_2px_8px_rgba(0,0,0,0.6)] active:scale-90 disabled:pointer-events-none disabled:opacity-25"
            >
              <ChevronRight className="h-4 w-4 stroke-[2.3] transition-transform duration-200 group-hover/arrow:translate-x-0.5" />
            </button>
          </div>
        </div>

        <div className="relative">
          <div ref={scrollRef} className="relative z-10 flex snap-x snap-mandatory select-none gap-3.5 overflow-x-auto overflow-y-hidden px-1 pb-4 pt-1 no-scrollbar scroll-smooth touch-pan-x sm:gap-4.5" style={{ WebkitOverflowScrolling: "touch" }}>
            {items.map((item, index) => {
              const key = getMediaKey(item, mediaType);
              return (
                <Card
                  key={item.id} item={item} mediaType={mediaType} index={index} favorite={favoriteKeys.has(key)} inMyList={myListKeys.has(key)} inWatchlist={watchlistKeys.has(key)} watched={historyKeys.has(key)}
                  onToggleFavorite={toggleFavorite} onToggleWatchlist={toggleWatchlist} onToggleWatched={toggleWatched}
                  onOpenWatchMenu={(selected) => { if (!requireAuth()) return; openWatchDatePicker(selected); }}
                  onOpenMyList={(selected) => { if (!requireAuth()) return; setFolderPickerItem(selected); setShowFolderPicker(true); }}
                  onOpenActions={setActionItem}
                />
              );
            })}

            {isFetchingMore && (
              <div className="flex w-24 shrink-0 items-center justify-center">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              </div>
            )}
          </div>

          <div className={`pointer-events-none absolute bottom-3 left-0 top-0 z-20 w-10 bg-gradient-to-r from-neutral-950 to-transparent transition-opacity duration-300 ${canScrollLeft ? "opacity-80" : "opacity-0"}`} />
          <div className={`pointer-events-none absolute bottom-3 right-0 top-0 z-20 w-10 bg-gradient-to-l from-neutral-950 to-transparent transition-opacity duration-300 ${canScrollRight ? "opacity-80" : "opacity-0"}`} />
        </div>
      </section>

      {watchDateItem && createPortal(
        <div className="fixed inset-0 z-[10090] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" aria-label="Close date picker" onClick={closeWatchDatePicker} className="absolute inset-0 bg-black/70 backdrop-blur-md transition-opacity" />
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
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
                <p className="truncate text-sm font-black tracking-tight text-white">{getTitle(watchDateItem)}</p>
                <p className="mt-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                  <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {mediaType === "tv" ? "Series" : "Movie"}{getYear(watchDateItem) ? ` · ${getYear(watchDateItem)}` : ""}
                </p>
              </div>
              <button type="button" onClick={() => { closeWatchDatePicker(); setShowPicker(false); }} className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 transition-all hover:bg-white/10 hover:text-white active:scale-95"><X className="h-4 w-4" /></button>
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
                      const releaseStr = watchDateItem.release_date || watchDateItem.first_air_date;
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
        </div>,
        document.body
      )}

      {actionItem && createPortal(
        <AnimatePresence>
          <div className="fixed inset-0 z-[10020] flex items-end justify-center sm:items-center sm:p-5">
            <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={() => setActionItem(null)} aria-label="Close actions" />
            <motion.div initial={{ y: 70, opacity: 0, scale: 0.985 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 50, opacity: 0, scale: 0.985 }} transition={{ type: "spring", stiffness: 380, damping: 34 }} className="relative z-10 max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-neutral-950 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:p-5">
              <div className="mb-4 flex items-center gap-3">
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-neutral-900">
                  {actionItem.poster_path && <img src={`https://image.tmdb.org/t/p/w342${actionItem.poster_path}`} alt="" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-black text-white">{getTitle(actionItem)}</h3>
                  <p className="mt-1 text-[10px] text-neutral-500">{mediaType === "movie" ? "Film" : "Series"} · {getYear(actionItem) || "Year unavailable"}</p>
                </div>
                <button type="button" onClick={() => setActionItem(null)} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-neutral-400 hover:text-white"><X className="h-4 w-4" /></button>
              </div>

              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-neutral-500">Your library</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button type="button" disabled={isSaving} onClick={() => toggleFavorite(actionItem)} className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-[10px] font-bold transition active:scale-[0.98] ${favoriteKeys.has(getMediaKey(actionItem, mediaType)) ? "border-rose-500/25 bg-rose-500/10 text-rose-300" : "border-white/10 bg-white/[0.04] text-neutral-300"}`}>
                  <Heart className={`h-4 w-4 ${favoriteKeys.has(getMediaKey(actionItem, mediaType)) ? "fill-current" : ""}`} />
                  {favoriteKeys.has(getMediaKey(actionItem, mediaType)) ? "Unfavourite" : "Favourite"}
                </button>
                <button type="button" disabled={isSaving} onClick={() => {
                  if (historyKeys.has(getMediaKey(actionItem, mediaType))) {
                    toggleWatched(actionItem);
                  } else {
                    setActionItem(null);
                    openWatchDatePicker(actionItem);
                  }
                }} className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-[10px] font-bold transition active:scale-[0.98] ${historyKeys.has(getMediaKey(actionItem, mediaType)) ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" : "border-white/10 bg-white/[0.04] text-neutral-300"}`}>
                  <Check className="h-4 w-4" />
                  {historyKeys.has(getMediaKey(actionItem, mediaType)) ? "Remove Watched" : "Mark Watched"}
                </button>
                <button type="button" disabled={isSaving} onClick={() => toggleWatchlist(actionItem)} className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-[10px] font-bold transition active:scale-[0.98] ${watchlistKeys.has(getMediaKey(actionItem, mediaType)) ? "border-blue-500/25 bg-blue-500/10 text-blue-300" : "border-white/10 bg-white/[0.04] text-neutral-300"}`}>
                  {watchlistKeys.has(getMediaKey(actionItem, mediaType)) ? <BookmarkMinus className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                  {watchlistKeys.has(getMediaKey(actionItem, mediaType)) ? "Remove Watchlist" : "Add Watchlist"}
                </button>
                <button type="button" disabled={isSaving} onClick={() => {
                  setActionItem(null);
                  setFolderPickerItem(actionItem);
                  setShowFolderPicker(true);
                }} className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-[10px] font-bold transition active:scale-[0.98] ${myListKeys.has(getMediaKey(actionItem, mediaType)) ? "border-violet-500/25 bg-violet-500/10 text-violet-300" : "border-white/10 bg-white/[0.04] text-neutral-300"}`}>
                  <ListChecks className="h-4 w-4" />
                  {myListKeys.has(getMediaKey(actionItem, mediaType)) ? "Manage List" : "Add to My List"}
                </button>
              </div>
              <p className="mt-3 text-center text-[9px] leading-relaxed text-neutral-600">Your status updates sync across your Cinescape library.</p>
            </motion.div>
          </div>
        </AnimatePresence>,
        document.body,
      )}

      {showFolderPicker && folderPickerItem && createPortal(
        <div className="fixed inset-0 z-[10030] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" className="absolute inset-0 bg-black/75 backdrop-blur-md" onClick={() => { setShowFolderPicker(false); setFolderPickerItem(null); }} aria-label="Close My List picker" />
          <motion.div initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="relative z-10 w-full max-w-md rounded-t-3xl border border-white/10 bg-neutral-950 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-white">
                  {myListKeys.has(getMediaKey(folderPickerItem, mediaType)) ? "Manage My List" : "Add to My List"}
                </h3>
                <p className="mt-1 line-clamp-1 text-[10px] text-neutral-500">{getTitle(folderPickerItem)}</p>
              </div>
              <button type="button" onClick={() => { setShowFolderPicker(false); setFolderPickerItem(null); }} className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-neutral-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            {myListFolders.length ? (
              <div className="max-h-[45dvh] space-y-1.5 overflow-y-auto">
                {myListFolders.map((folder) => {
                  const itemKey = getMediaKey(folderPickerItem, mediaType);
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
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition disabled:opacity-50 ${isInFolder ? 'border-violet-500/30 bg-violet-500/10' : 'border-white/[0.06] bg-white/[0.03] hover:border-violet-400/20 hover:bg-violet-500/[0.07]'}`}
                    >
                      <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${isInFolder ? 'bg-violet-500/20 text-violet-300' : 'bg-white/5 text-neutral-400'}`}>
                        {isInFolder ? <Check className="h-4 w-4" /> : <ListChecks className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-neutral-200">{folder.name}</span>
                      <span className={`text-[10px] font-bold ${isInFolder ? 'text-violet-400' : 'text-neutral-500'}`}>
                        {isInFolder ? 'Added' : 'Add'}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center">
                <ListChecks className="mx-auto mb-2 h-6 w-6 text-neutral-600" />
                <p className="text-xs font-semibold text-neutral-300">No custom lists yet</p>
                <p className="mt-1 text-[10px] text-neutral-600">Create a list from the My List page, then add titles here.</p>
              </div>
            )}
          </motion.div>
        </div>,
        document.body,
      )}
    </>
  );
};

export default SimilarTitles;