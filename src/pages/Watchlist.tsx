import { TMDB_API_KEY } from '../config/env.ts';
import { mediaRoutePath } from '../utils/routes.ts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { getWatchRegion } from '../services/region.ts';
import { checkWatchlistProviderAlerts } from '../services/watchAlerts.ts';
import { db } from '../config/firebase.ts';
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc, } from 'firebase/firestore';
import { AlertCircle, ArrowDown, ArrowUpDown, Bookmark, BookmarkMinus, Calendar, CalendarDays, Check, CheckSquare, ChevronDown, ChevronLeft, ChevronRight, Clapperboard, Clock3, Filter, Flag, Flame, Grid3X3, Heart, List, ListChecks, MoreHorizontal, Play, Plus, Search, Sparkles, Star, Trash2, TrendingUp, Tv, X, RotateCcw, Loader2, CalendarClock } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import Loading from '../components/Loading.tsx';
import PosterImage from '../components/PosterImage.tsx';
import EmptyState from '../components/EmptyState.tsx';
import axios from 'axios';
import Roulette from '../components/Roulette.tsx';
import { IoDiceOutline } from 'react-icons/io5';
type Priority = 'high' | 'medium' | 'low';
type AddedReason = 'Trailer' | 'Friend' | 'Actor' | 'Director' | 'Trending' | 'Recommendation';
type SortMode = 'added-desc' | 'added-asc' | 'priority' | 'release-desc' | 'release-asc' | 'rating-desc' | 'az';
type StatusFilter = 'all' | 'unwatched' | 'watched' | 'rated' | 'mylist';
type ReleaseFilter = 'all' | 'upcoming' | '2020s' | '2010s' | '2000s' | 'older';
type RatingFilter = 'all' | '8+' | '7+' | '6+';
type PriorityFilter = 'all' | Priority;
type ViewMode = 'grid' | 'list';
type WatchActionMode = 'mark' | 'change' | 'rewatch';
type WatchDateStep = 'menu' | 'date-options' | 'calendar';
interface ProviderInfo {
  id: number;
  name: string;
  logoPath: string;
}
interface MediaItem {
  id: string;
  movieId: number;
  title?: string;
  name?: string;
  posterPath: string;
  releaseDate?: string;
  first_air_date?: string;
  genres: string[];
  mediaType: 'movie' | 'tv';
  vote_average?: number;
  addedAt?: any;
  priority?: Priority;
  addedReason?: AddedReason;
  runtimeMinutes?: number;
  providers?: ProviderInfo[];
}
interface MyListFolder {
  id: string;
  name: string;
}
interface StoredPrefs {
  mediaType?: 'movie' | 'tv';
  sortMode?: SortMode;
  selectedGenres?: string[];
  selectedGenre?: string;
  statusFilter?: StatusFilter;
  releaseFilter?: ReleaseFilter;
  ratingFilter?: RatingFilter;
  priorityFilter?: PriorityFilter;
  viewMode?: ViewMode;
}
interface MediaEnrichment {
  voteAverage: number;
  runtimeMinutes: number;
  providers: ProviderInfo[];
  releaseDate: string;
  posterPath: string;
}
const API_KEY = TMDB_API_KEY;
const PREF_KEY = 'cinescape-watchlist-prefs-v2';
const mediaDetailsCache = new Map<string, MediaEnrichment>();
const priorityMeta: Record<Priority, { label: string; text: string; surface: string; rank: number; icon: typeof Flag }> = {
  high: { label: 'High', text: 'text-rose-300', surface: 'border-rose-400/25 bg-rose-500/15 text-rose-300', rank: 3, icon: Flame },
  medium: { label: 'Medium', text: 'text-amber-300', surface: 'border-amber-400/25 bg-amber-500/15 text-amber-300', rank: 2, icon: Flag },
  low: { label: 'Low', text: 'text-sky-300', surface: 'border-sky-400/25 bg-sky-500/15 text-sky-300', rank: 1, icon: ArrowDown },
};
const PriorityBadge = ({ priority, showLabel = false, compact = false }: { priority: Priority; showLabel?: boolean; compact?: boolean }) => {
  const meta = priorityMeta[priority];
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center justify-center gap-1 rounded-lg border backdrop-blur-md ${meta.surface} ${compact ? 'h-5 min-w-5 px-1' : 'px-2 py-1'}`} title={`${meta.label} priority`}>
      <Icon className={compact ? 'h-2.5 w-2.5 stroke-[2.6]' : 'h-3.5 w-3.5 stroke-[2.4]'} />
      {showLabel && <span className={compact ? 'text-[9px] font-black' : 'text-[10px] font-bold'}>{meta.label}</span>}
    </span>
  );
};
const sortOptions: { id: SortMode; label: string }[] = [
  { id: 'added-desc', label: 'Recently Added' },
  { id: 'added-asc', label: 'Oldest Added' },
  { id: 'priority', label: 'Priority' },
  { id: 'release-desc', label: 'Newest Release' },
  { id: 'release-asc', label: 'Oldest Release' },
  { id: 'rating-desc', label: 'Highest Rated' },
  { id: 'az', label: 'A–Z' },
];
const addedReasons: AddedReason[] = ['Trailer', 'Friend', 'Actor', 'Director', 'Trending', 'Recommendation'];
const storedMediaKey = (data: any, fallbackId?: string) => {
  const fallbackMatch = typeof fallbackId === 'string' ? fallbackId.match(/^(movie|tv)[-_](\d+)$/i) : null;
  const rawId = data?.movieId ?? data?.mediaId ?? data?.id ?? fallbackMatch?.[2] ?? fallbackId;
  const numericId = Number(rawId);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;
  const rawType = data?.mediaType ?? data?.type ?? fallbackMatch?.[1];
  const mediaType = rawType === 'tv' ? 'tv' : 'movie';
  return `${mediaType}-${numericId}`;
};
const mediaKey = (item: MediaItem) => `${item.mediaType}-${item.movieId}`;
const getMediaLabel = (type: 'movie' | 'tv') => type === 'tv' ? 'Series' : 'Film';
const timestampToMillis = (value: any) => {
  if (!value) return 0;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};
const releaseMillis = (item: MediaItem) => {
  const value = item.releaseDate || item.first_air_date || '';
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};
const releaseYear = (item: MediaItem) => {
  const value = item.releaseDate || item.first_air_date || '';
  const year = new Date(value).getFullYear();
  return Number.isFinite(year) ? year : 0;
};
const isUpcoming = (item: MediaItem) => {
  const time = releaseMillis(item);
  if (!time) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return time > today.getTime();
};
const formatReleaseDate = (item: MediaItem) => {
  const value = item.releaseDate || item.first_air_date || '';
  if (!value) return 'TBA';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'TBA';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
const formatAddedAt = (value: any) => {
  const time = timestampToMillis(value);
  if (!time) return 'Added date unavailable';
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
const storedAddedAt = (data: any) =>
  data?.addedAt ??
  data?.addedDate ??
  data?.dateAdded ??
  data?.createdAt ??
  data?.created_at ??
  data?.createdOn ??
  data?.addedOn ??
  data?.timestamp ??
  null;
const formatRuntime = (minutes?: number) => {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (!total) return '';
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (!hours) return `${mins}m`;
  if (!mins) return `${hours}h`;
  return `${hours}h${mins}m`;
};
const readPrefs = (): StoredPrefs => {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(PREF_KEY) || '{}') as StoredPrefs;
  } catch {
    return {};
  }
};
const valueToDate = (value: any) => {
  if (!value) return null;
  if (typeof value.toDate === 'function') {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value.seconds === 'number') {
    const date = new Date(value.seconds * 1000);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const watchedMillis = (value: any) => valueToDate(value)?.getTime() || 0;
const normalizeWatchedDates = (values: any[], fallback?: any) => {
  const dates = (Array.isArray(values) ? values : [])
    .map((value) => valueToDate(value))
    .filter((date): date is Date => Boolean(date))
    .map((date) => date.toISOString());
  const fallbackDate = valueToDate(fallback);
  if (fallbackDate) {
    const iso = fallbackDate.toISOString();
    if (!dates.includes(iso)) dates.push(iso);
  }
  return [...new Set(dates)].sort((a, b) => watchedMillis(a) - watchedMillis(b));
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
const formatWatchDate = (value: any) => {
  const date = valueToDate(value);
  if (!date) return 'Unknown date';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
const WatchlistPoster = ({ item }: { item: MediaItem }) => (
  <PosterImage
    src={item.posterPath}
    size="w342"
    alt={item.title || item.name || ''}
    fallbackLabel="Missing poster"
    sizes="(max-width: 640px) 46vw, (max-width: 1024px) 24vw, 16vw"
    imageClassName="transition-transform duration-500 ease-out group-hover:scale-[1.02]"
  />
);
const MiniStatusCluster = ({ favorite, watched, inMyList }: { favorite: boolean; watched: boolean; inMyList: boolean }) => (
  <div className="flex items-center justify-end -space-x-1.5 sm:justify-start sm:-space-x-1">
    {favorite && (
      <span className="relative z-[4] flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-[1.5px] border-black/90 bg-gradient-to-br from-red-500 to-red-600 text-white shadow-[0_2px_7px_rgba(239,68,68,0.32),inset_0_1px_1px_rgba(255,255,255,0.32)] sm:h-5 sm:min-w-5 sm:border-2" title="Favorite">
        <Heart className="h-2 w-2 fill-current stroke-[2.6] sm:h-2.5 sm:w-2.5" />
      </span>
    )}
    {inMyList && (
      <span className="relative z-[3] flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-[1.5px] border-black/90 bg-gradient-to-b from-fuchsia-500 to-purple-700 text-white shadow-[0_2px_7px_rgba(168,85,247,0.28),inset_0_1px_1px_rgba(255,255,255,0.32)] sm:h-5 sm:min-w-5 sm:border-2" title="In My List">
        <ListChecks className="h-2 w-2 stroke-[2.8] sm:h-2.5 sm:w-2.5" />
      </span>
    )}
    <span className="relative z-[2] flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-[1.5px] border-black/90 bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-[0_2px_7px_rgba(59,130,246,0.28),inset_0_1px_1px_rgba(255,255,255,0.32)] sm:h-5 sm:min-w-5 sm:border-2" title="In Watchlist">
      <Bookmark className="h-2 w-2 fill-current stroke-[2.6] sm:h-2.5 sm:w-2.5" />
    </span>
    {watched && (
      <span className="relative z-[1] flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-[1.5px] border-black/90 bg-gradient-to-b from-emerald-400 to-emerald-600 text-white shadow-[0_2px_7px_rgba(16,185,129,0.28),inset_0_1px_1px_rgba(255,255,255,0.32)] sm:h-5 sm:min-w-5 sm:border-2" title="Watched">
        <Check className="h-2 w-2 stroke-[3.5] sm:h-2.5 sm:w-2.5" />
      </span>
    )}
  </div>
);
const UserRatingBadge = ({ rating }: { rating?: number }) => {
  if (rating === undefined || !Number.isFinite(rating)) return null;
  return (
    <span className="flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-black bg-gradient-to-b from-amber-400 to-orange-700 px-1.5 text-[9px] font-black leading-none text-white shadow-[0_2px_6px_rgba(245,158,11,0.28),inset_0_1px_1px_rgba(255,255,255,0.25)]" title={`Your rating: ${rating.toFixed(1)}`}>
      {rating.toFixed(1)}
    </span>
  );
};
const ProviderRow = ({ providers, compact = false }: { providers?: ProviderInfo[]; compact?: boolean }) => {
  const items = (providers || []).slice(0, compact ? 3 : 5);
  if (!items.length) return <span className="text-[10px] text-zinc-600">No streaming provider listed</span>;
  return (
    <div className="flex items-center gap-1.5">
      {items.map((provider) => (
        <span key={provider.id} className="group/provider relative" title={provider.name}>
          <img
            src={`https://image.tmdb.org/t/p/w92${provider.logoPath.startsWith('/') ? provider.logoPath : `/${provider.logoPath}`}`}
            alt={provider.name}
            className={`${compact ? 'h-5 w-5 rounded-md' : 'h-7 w-7 rounded-lg'} object-cover ring-1 ring-white/10`}
            loading="lazy"
          />
        </span>
      ))}
    </div>
  );
};
const WatchlistPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const initialPrefs = useRef(readPrefs()).current;
  const lastScrollY = useRef(0);
  const [fullWatchlist, setFullWatchlist] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRoulette, setShowRoulette] = useState(false);
  const [mediaType, setMediaType] = useState<'movie' | 'tv'>(initialPrefs.mediaType || 'movie');
  const [sortMode, setSortMode] = useState<SortMode>(initialPrefs.sortMode || 'added-desc');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(() => Array.isArray(initialPrefs.selectedGenres) ? initialPrefs.selectedGenres : initialPrefs.selectedGenre && initialPrefs.selectedGenre !== 'All' ? [initialPrefs.selectedGenre] : []);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialPrefs.statusFilter || 'all');
  const [releaseFilter, setReleaseFilter] = useState<ReleaseFilter>(initialPrefs.releaseFilter || 'all');
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>(initialPrefs.ratingFilter || 'all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>(initialPrefs.priorityFilter || 'all');
  const [viewMode, setViewMode] = useState<ViewMode>(initialPrefs.viewMode || 'grid');
  const [showFilters, setShowFilters] = useState(false);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [watchHistory, setWatchHistory] = useState<Set<string>>(new Set());
  const [historyDocIds, setHistoryDocIds] = useState<Map<string, string>>(new Map());
  const [historyWatchedDates, setHistoryWatchedDates] = useState<Map<string, string[]>>(new Map());
  const [userRatings, setUserRatings] = useState<Map<string, number>>(new Map());
  const [myListKeys, setMyListKeys] = useState<Set<string>>(new Set());
  const [myListFolders, setMyListFolders] = useState<MyListFolder[]>([]);
  const [myListFolderKeys, setMyListFolderKeys] = useState<Map<string, Set<string>>>(new Map());
  const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(new Set());
  const [favoriteDocIds, setFavoriteDocIds] = useState<Map<string, string>>(new Map());
  const [actionItem, setActionItem] = useState<MediaItem | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [folderPickerItem, setFolderPickerItem] = useState<MediaItem | null>(null);
  const [watchDateItem, setWatchDateItem] = useState<MediaItem | null>(null);
  const [watchDateStep, setWatchDateStep] = useState<WatchDateStep>('date-options');
  const [watchActionMode, setWatchActionMode] = useState<WatchActionMode>('mark');
  const [watchDateMonth, setWatchDateMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [watchDateSelectedKey, setWatchDateSelectedKey] = useState(dateKey(new Date()));
  const [showPicker, setShowPicker] = useState(false);
  const [watchDateLoading, setWatchDateLoading] = useState(false);
  const watchlistCreateTimesRef = useRef<Map<string, string>>(new Map());
  const fetchWatchlistCreateTimes = async () => {
    if (!user?.uid) return watchlistCreateTimesRef.current;
    const projectId = db.app.options.projectId;
    const getIdToken = (user as any)?.getIdToken;
    if (!projectId || typeof getIdToken !== 'function') return watchlistCreateTimesRef.current;
    try {
      const token = await getIdToken.call(user);
      let pageToken = '';
      const next = new Map(watchlistCreateTimesRef.current);
      do {
        const url = new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(user.uid)}/watchlist`);
        url.searchParams.set('pageSize', '1000');
        if (pageToken) url.searchParams.set('pageToken', pageToken);
        const response = await fetch(url.toString(), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) break;
        const payload = await response.json();
        const documents = Array.isArray(payload.documents) ? payload.documents : [];
        documents.forEach((document: any) => {
          const rawName = String(document?.name || '');
          const id = rawName.split('/').pop() || '';
          if (id && document?.createTime) next.set(id, document.createTime);
        });
        pageToken = String(payload.nextPageToken || '');
      } while (pageToken);
      watchlistCreateTimesRef.current = next;
      return next;
    } catch {
      return watchlistCreateTimesRef.current;
    }
  };
  useEffect(() => {
    if (!user?.uid) return;
    void checkWatchlistProviderAlerts(user.uid, getWatchRegion());
  }, [user?.uid]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefs: StoredPrefs = {
      mediaType,
      sortMode,
      selectedGenres,
      statusFilter,
      releaseFilter,
      ratingFilter,
      priorityFilter,
      viewMode,
    };
    window.localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  }, [mediaType, sortMode, selectedGenres, statusFilter, releaseFilter, ratingFilter, priorityFilter, viewMode]);
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y > 260 && y > lastScrollY.current + 8) setControlsCollapsed(true);
      if (y < lastScrollY.current - 8 || y < 180) setControlsCollapsed(false);
      lastScrollY.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const fetchMediaDetails = async (movieId: number, type: 'movie' | 'tv'): Promise<MediaEnrichment> => {
    const key = `${type}-${movieId}`;
    const cached = mediaDetailsCache.get(key);
    if (cached) return cached;
    try {
      const response = await axios.get(`https://api.themoviedb.org/3/${type}/${movieId}`, {
        params: { api_key: API_KEY, language: 'en-US', append_to_response: 'watch/providers' },
      });
      const data = response.data || {};
      const region = data?.['watch/providers']?.results?.[getWatchRegion()] || {};
      const providerSource = region.flatrate || region.free || region.ads || region.rent || [];
      const seen = new Set<number>();
      const providers: ProviderInfo[] = providerSource
        .filter((provider: any) => {
          const id = Number(provider.provider_id);
          if (!id || seen.has(id)) return false;
          seen.add(id);
          return true;
        })
        .map((provider: any) => ({ id: Number(provider.provider_id), name: provider.provider_name || '', logoPath: provider.logo_path || '' }))
        .filter((provider: ProviderInfo) => provider.logoPath);
      const details: MediaEnrichment = {
        voteAverage: Number(data.vote_average) || 0,
        runtimeMinutes: type === 'movie' ? Number(data.runtime) || 0 : Number(data.episode_run_time?.[0] || data.last_episode_to_air?.runtime) || 0,
        providers,
        releaseDate: type === 'tv' ? data.first_air_date || '' : data.release_date || '',
        posterPath: data.poster_path || '',
      };
      mediaDetailsCache.set(key, details);
      return details;
    } catch {
      const fallback: MediaEnrichment = { voteAverage: 0, runtimeMinutes: 0, providers: [], releaseDate: '', posterPath: '' };
      return fallback;
    }
  };
  useEffect(() => {
    if (!user?.uid) {
      setWatchHistory(new Set());
      setHistoryDocIds(new Map());
      setHistoryWatchedDates(new Map());
      return;
    }
    const historyRef = collection(db, `users/${user.uid}/history`);
    return onSnapshot(historyRef, (snapshot) => {
      const keys = new Set<string>();
      const docIds = new Map<string, string>();
      const datesMap = new Map<string, string[]>();
      snapshot.docs.forEach((historyDoc) => {
        const key = storedMediaKey(historyDoc.data(), historyDoc.id);
        if (key) {
          keys.add(key);
          docIds.set(key, historyDoc.id);
          const data = historyDoc.data();
          const dates = normalizeWatchedDates(data.watchedDates || [], data.watchedDate ?? data.timestamp ?? data.createdAt);
          datesMap.set(key, dates);
        }
      });
      setWatchHistory(keys);
      setHistoryDocIds(docIds);
      setHistoryWatchedDates(datesMap);
    }, () => {
      setWatchHistory(new Set());
      setHistoryDocIds(new Map());
      setHistoryWatchedDates(new Map());
    });
  }, [user?.uid]);
  useEffect(() => {
    if (!user?.uid) {
      setUserRatings(new Map());
      return;
    }
    const ratingsRef = collection(db, `users/${user.uid}/ratings`);
    return onSnapshot(ratingsRef, (snapshot) => {
      const next = new Map<string, number>();
      snapshot.docs.forEach((ratingDoc) => {
        const data = ratingDoc.data();
        const key = storedMediaKey(data, ratingDoc.id);
        const rating = data.rating === null || data.rating === undefined ? NaN : Number(data.rating);
        if (key && Number.isFinite(rating)) next.set(key, rating);
      });
      setUserRatings(next);
    }, () => setUserRatings(new Map()));
  }, [user?.uid]);
  useEffect(() => {
    if (!user?.uid) {
      setFavoriteKeys(new Set());
      setFavoriteDocIds(new Map());
      return;
    }
    const favoritesRef = collection(db, `users/${user.uid}/favouriteMedia`);
    return onSnapshot(favoritesRef, (snapshot) => {
      const keys = new Set<string>();
      const docIds = new Map<string, string>();
      snapshot.docs.forEach((favoriteDoc) => {
        const key = storedMediaKey(favoriteDoc.data(), favoriteDoc.id);
        if (key) {
          keys.add(key);
          docIds.set(key, favoriteDoc.id);
        }
      });
      setFavoriteKeys(keys);
      setFavoriteDocIds(docIds);
    }, () => {
      setFavoriteKeys(new Set());
      setFavoriteDocIds(new Map());
    });
  }, [user?.uid]);
  useEffect(() => {
    if (!user?.uid) {
      setMyListKeys(new Set());
      setMyListFolders([]);
      setMyListFolderKeys(new Map());
      return;
    }
    const legacyKeysByFolder = new Map<string, Set<string>>();
    const itemKeysByFolder = new Map<string, Set<string>>();
    const itemUnsubscribes = new Map<string, () => void>();
    const emit = () => {
      const keys = new Set<string>();
      const membership = new Map<string, Set<string>>();
      const folderIds = new Set<string>([...legacyKeysByFolder.keys(), ...itemKeysByFolder.keys()]);
      folderIds.forEach((folderId) => {
        const folderKeys = new Set<string>([
          ...(legacyKeysByFolder.get(folderId) || []),
          ...(itemKeysByFolder.get(folderId) || []),
        ]);
        membership.set(folderId, folderKeys);
        folderKeys.forEach((key) => keys.add(key));
      });
      setMyListKeys(keys);
      setMyListFolderKeys(membership);
    };
    const rootRef = collection(db, `users/${user.uid}/customWatchlists`);
    const rootUnsubscribe = onSnapshot(rootRef, (snapshot) => {
      const liveFolderIds = new Set<string>();
      const folders: MyListFolder[] = [];
      snapshot.docs.forEach((folderDoc) => {
        const folderId = folderDoc.id;
        const folderData = folderDoc.data();
        folders.push({ id: folderId, name: folderData.name || folderData.title || folderData.listName || 'Untitled List' });
        const legacyKeys = new Set<string>();
        if (Array.isArray(folderData.items)) {
          folderData.items.forEach((item: any) => {
            const key = storedMediaKey(item);
            if (key) legacyKeys.add(key);
          });
        }
        legacyKeysByFolder.set(folderId, legacyKeys);
        liveFolderIds.add(folderId);
        if (!itemUnsubscribes.has(folderId)) {
          const itemsRef = collection(db, `users/${user.uid}/customWatchlists/${folderId}/items`);
          const unsubscribeItems = onSnapshot(itemsRef, (itemsSnapshot) => {
            const keys = new Set<string>();
            itemsSnapshot.docs.forEach((itemDoc) => {
              const key = storedMediaKey(itemDoc.data(), itemDoc.id);
              if (key) keys.add(key);
            });
            itemKeysByFolder.set(folderId, keys);
            emit();
          }, () => {
            itemKeysByFolder.set(folderId, new Set());
            emit();
          });
          itemUnsubscribes.set(folderId, unsubscribeItems);
        }
      });
      [...itemUnsubscribes.entries()].forEach(([folderId, unsubscribeItems]) => {
        if (!liveFolderIds.has(folderId)) {
          unsubscribeItems();
          itemUnsubscribes.delete(folderId);
          itemKeysByFolder.delete(folderId);
          legacyKeysByFolder.delete(folderId);
        }
      });
      setMyListFolders(folders);
      emit();
    }, () => {
      setMyListKeys(new Set());
      setMyListFolders([]);
      setMyListFolderKeys(new Map());
    });
    return () => {
      rootUnsubscribe();
      itemUnsubscribes.forEach((unsubscribeItems) => unsubscribeItems());
    };
  }, [user?.uid]);
  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('You are offline. Watchlist may be limited to previously loaded data.');
      setLoading(false);
      return;
    }
    const watchlistRef = collection(db, `users/${user.uid}/watchlist`);
    return onSnapshot(watchlistRef, async (snapshot) => {
      try {
        const needsCreateTime = snapshot.docs.some((watchDoc) => !storedAddedAt(watchDoc.data()) && !watchlistCreateTimesRef.current.has(watchDoc.id));
        const createTimes = needsCreateTime ? await fetchWatchlistCreateTimes() : watchlistCreateTimesRef.current;
        const fetchedWatchlist = await Promise.all(snapshot.docs.map(async (watchDoc) => {
          const data = watchDoc.data();
          const type: 'movie' | 'tv' = data.mediaType === 'tv' ? 'tv' : 'movie';
          const movieId = Number(data.movieId ?? data.mediaId ?? 0);
          const details = movieId > 0 ? await fetchMediaDetails(movieId, type) : { voteAverage: 0, runtimeMinutes: 0, providers: [], releaseDate: '', posterPath: '' };
          return {
            id: watchDoc.id,
            movieId,
            title: data.title || '',
            name: data.name || '',
            posterPath: data.posterPath || details.posterPath || '',
            releaseDate: data.releaseDate || (type === 'movie' ? details.releaseDate : '') || '',
            first_air_date: data.first_air_date || (type === 'tv' ? details.releaseDate : '') || '',
            genres: Array.isArray(data.genres) ? data.genres : [],
            mediaType: type,
            vote_average: details.voteAverage || Number(data.vote_average) || 0,
            addedAt: storedAddedAt(data) ?? createTimes.get(watchDoc.id) ?? null,
            priority: ['high', 'medium', 'low'].includes(data.priority) ? data.priority : undefined,
            addedReason: addedReasons.includes(data.addedReason) ? data.addedReason : undefined,
            runtimeMinutes: details.runtimeMinutes,
            providers: details.providers,
          } as MediaItem;
        }));
        setFullWatchlist(fetchedWatchlist);
        setLoading(false);
      } catch {
        setError('Failed to load watchlist. Please try again.');
        setLoading(false);
      }
    }, () => {
      setError('Failed to load watchlist. Please try again.');
      setLoading(false);
    });
  }, [user?.uid]);
  const watchlist = useMemo(() => fullWatchlist.filter((item) => item.mediaType === mediaType), [fullWatchlist, mediaType]);
  const availableGenres = useMemo(() => [...new Set(watchlist.flatMap((item) => item.genres))].sort((a, b) => a.localeCompare(b)), [watchlist]);
  const filteredAndSortedWatchlist = useMemo(() => {
    const threshold = ratingFilter === '8+' ? 8 : ratingFilter === '7+' ? 7 : ratingFilter === '6+' ? 6 : 0;
    return watchlist
      .filter((item) => {
        const key = mediaKey(item);
        const title = (item.title || item.name || '').toLowerCase();
        const matchesGenre = selectedGenres.length === 0 || selectedGenres.some((genre) => item.genres.includes(genre));
        const matchesSearch = !searchTerm.trim() || title.includes(searchTerm.trim().toLowerCase());
        const matchesStatus = statusFilter === 'all' ||
          (statusFilter === 'unwatched' && !watchHistory.has(key)) ||
          (statusFilter === 'watched' && watchHistory.has(key)) ||
          (statusFilter === 'rated' && userRatings.has(key)) ||
          (statusFilter === 'mylist' && myListKeys.has(key));
        const year = releaseYear(item);
        const matchesRelease = releaseFilter === 'all' ||
          (releaseFilter === 'upcoming' && isUpcoming(item)) ||
          (releaseFilter === '2020s' && year >= 2020) ||
          (releaseFilter === '2010s' && year >= 2010 && year < 2020) ||
          (releaseFilter === '2000s' && year >= 2000 && year < 2010) ||
          (releaseFilter === 'older' && year > 0 && year < 2000);
        const matchesRating = !threshold || (item.vote_average || 0) >= threshold;
        const matchesPriority = priorityFilter === 'all' || item.priority === priorityFilter;
        return matchesGenre && matchesSearch && matchesStatus && matchesRelease && matchesRating && matchesPriority;
      })
      .sort((a, b) => {
        if (sortMode === 'added-desc') return timestampToMillis(b.addedAt) - timestampToMillis(a.addedAt);
        if (sortMode === 'added-asc') return timestampToMillis(a.addedAt) - timestampToMillis(b.addedAt);
        if (sortMode === 'priority') return (b.priority ? priorityMeta[b.priority].rank : 0) - (a.priority ? priorityMeta[a.priority].rank : 0) || timestampToMillis(b.addedAt) - timestampToMillis(a.addedAt);
        if (sortMode === 'release-desc') return releaseMillis(b) - releaseMillis(a);
        if (sortMode === 'release-asc') return releaseMillis(a) - releaseMillis(b);
        if (sortMode === 'rating-desc') return (b.vote_average || 0) - (a.vote_average || 0);
        return (a.title || a.name || '').localeCompare(b.title || b.name || '');
      });
  }, [watchlist, selectedGenres, searchTerm, statusFilter, releaseFilter, ratingFilter, priorityFilter, sortMode, watchHistory, userRatings, myListKeys]);
  const smartCollections = useMemo(() => {
    const byAdded = [...watchlist].sort((a, b) => timestampToMillis(b.addedAt) - timestampToMillis(a.addedAt));
    const byPriority = [...watchlist].sort((a, b) => (b.priority ? priorityMeta[b.priority].rank : 0) - (a.priority ? priorityMeta[a.priority].rank : 0));
    return [
      { id: 'watch-soon', title: 'Watch Soon', icon: Flag, items: byPriority.filter((item) => item.priority === 'high' || item.priority === 'medium').slice(0, 10) },
      { id: 'highly-rated', title: 'Highly Rated', icon: Star, items: [...watchlist].filter((item) => (item.vote_average || 0) >= 8).sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0)).slice(0, 10) },
      { id: 'recently-added', title: 'Recently Added', icon: CalendarClock, items: byAdded.filter((item) => timestampToMillis(item.addedAt) > 0).slice(0, 10) },
      { id: 'upcoming', title: 'Upcoming', icon: Sparkles, items: [...watchlist].filter(isUpcoming).sort((a, b) => releaseMillis(a) - releaseMillis(b)).slice(0, 10) },
      { id: 'short', title: '90 Minutes or Less', icon: Clock3, items: watchlist.filter((item) => item.mediaType === 'movie' && (item.runtimeMinutes || 0) > 0 && (item.runtimeMinutes || 0) <= 90).slice(0, 10) },
      { id: 'weekend', title: 'Weekend Picks', icon: Play, items: watchlist.filter((item) => !watchHistory.has(mediaKey(item)) && !isUpcoming(item) && (item.vote_average || 0) >= 7.2 && ((item.runtimeMinutes || 0) <= 165 || item.mediaType === 'tv')).sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0)).slice(0, 10) },
    ].filter((section) => section.items.length > 0);
  }, [watchlist, watchHistory]);
  const activeFilterChips = useMemo(() => {
    const chips: { id: string; label: string; clear: () => void }[] = [];
    selectedGenres.forEach((genre) => chips.push({ id: `genre-${genre}`, label: genre, clear: () => setSelectedGenres((current) => current.filter((value) => value !== genre)) }));
    if (statusFilter !== 'all') chips.push({ id: 'status', label: statusFilter === 'mylist' ? 'My List' : statusFilter[0].toUpperCase() + statusFilter.slice(1), clear: () => setStatusFilter('all') });
    if (releaseFilter !== 'all') chips.push({ id: 'release', label: releaseFilter === 'upcoming' ? 'Upcoming' : releaseFilter, clear: () => setReleaseFilter('all') });
    if (ratingFilter !== 'all') chips.push({ id: 'rating', label: ratingFilter, clear: () => setRatingFilter('all') });
    if (priorityFilter !== 'all') chips.push({ id: 'priority', label: `${priorityMeta[priorityFilter].label} priority`, clear: () => setPriorityFilter('all') });
    return chips;
  }, [selectedGenres, statusFilter, releaseFilter, ratingFilter, priorityFilter]);
  const clearFilters = () => {
    setSelectedGenres([]);
    setStatusFilter('all');
    setReleaseFilter('all');
    setRatingFilter('all');
    setPriorityFilter('all');
    setSearchTerm('');
  };
  const updateWatchlistItem = async (item: MediaItem, patch: Record<string, any>) => {
    if (!user?.uid) return;
    await updateDoc(doc(db, `users/${user.uid}/watchlist/${item.id}`), patch);
    setActionItem((current) => current?.id === item.id ? { ...current, ...patch } : current);
  };
  const removeItem = async (item: MediaItem, confirm = true) => {
    if (!user?.uid) return;
    if (confirm && typeof window !== 'undefined' && !window.confirm(`Remove ${item.title || item.name || 'this title'} from your watchlist?`)) return;
    await deleteDoc(doc(db, `users/${user.uid}/watchlist/${item.id}`));
    setActionItem(null);
  };
  const toggleFavorite = async (item: MediaItem) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const existing = favoriteDocIds.get(key);
    if (existing) {
      await deleteDoc(doc(db, `users/${user.uid}/favouriteMedia/${existing}`));
      return;
    }
    await setDoc(doc(db, `users/${user.uid}/favouriteMedia/${key}`), {
      movieId: item.movieId,
      mediaId: item.movieId,
      mediaType: item.mediaType,
      title: item.title || item.name || '',
      posterPath: item.posterPath,
      addedAt: serverTimestamp(),
    }, { merge: true });
  };
  const saveWatchEvent = async (item: MediaItem, date: Date, mode: WatchActionMode) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const existingId = historyDocIds.get(key);
    setWatchDateLoading(true);
    try {
      const iso = date.toISOString();
      const currentDates = historyWatchedDates.get(key) || [];
      let nextDates = [...currentDates];
      if (mode === 'rewatch') {
        nextDates.push(iso);
      } else if (mode === 'change' && nextDates.length) {
        nextDates[nextDates.length - 1] = iso;
      } else if (!nextDates.length) {
        nextDates.push(iso);
      }
      const normalized = normalizeWatchedDates(nextDates);
      const latest = normalized[normalized.length - 1] || iso;
      const payload = {
        movieId: item.movieId,
        mediaId: item.movieId,
        mediaType: item.mediaType,
        title: item.title || item.name || '',
        posterPath: item.posterPath,
        releaseDate: item.releaseDate || '',
        first_air_date: item.first_air_date || '',
        genres: item.genres,
        watchedDate: latest,
        watchedDates: normalized,
        timestamp: serverTimestamp(),
      };
      if (existingId) {
        await updateDoc(doc(db, `users/${user.uid}/history/${existingId}`), payload);
      } else {
        await setDoc(doc(db, `users/${user.uid}/history/${key}`), payload, { merge: true });
      }
      setWatchDateItem(null);
      setWatchDateStep('date-options');
    } catch {
      console.error('Failed to update watch history');
    } finally {
      setWatchDateLoading(false);
    }
  };
  const removeFromHistory = async (item: MediaItem) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const existingId = historyDocIds.get(key);
    if (!existingId) return;
    try {
      await deleteDoc(doc(db, `users/${user.uid}/history/${existingId}`));
      setActionItem(null);
    } catch {
      console.error('Failed to remove from history');
    }
  };
  const markWatched = async (item: MediaItem) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    if (watchHistory.has(key)) return;
    await setDoc(doc(db, `users/${user.uid}/history/${key}`), {
      movieId: item.movieId,
      mediaId: item.movieId,
      mediaType: item.mediaType,
      title: item.title || item.name || '',
      posterPath: item.posterPath,
      watchedDate: new Date().toISOString(),
      watchedDates: [new Date().toISOString()],
      timestamp: serverTimestamp(),
    }, { merge: true });
  };
  const removeHistoryItem = async (item: MediaItem) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const existingId = historyDocIds.get(key) || key;
    try {
      await deleteDoc(doc(db, `users/${user.uid}/history/${existingId}`));
      setWatchDateItem(null);
      setWatchDateStep('date-options');
    } catch {
      console.error('Failed to remove from history');
    }
  };
  const toggleHistory = (item: MediaItem) => {
    if (!user?.uid) return;
    openWatchDatePicker(item);
  };
  const toggleWatchlist = async (item: MediaItem) => {
    if (!user?.uid) return;
    const existing = fullWatchlist.find((entry) => mediaKey(entry) === mediaKey(item));
    if (existing) {
      await deleteDoc(doc(db, `users/${user.uid}/watchlist/${existing.id}`));
      return;
    }
    const key = mediaKey(item);
    await setDoc(doc(db, `users/${user.uid}/watchlist/${key}`), {
      movieId: item.movieId,
      mediaId: item.movieId,
      mediaType: item.mediaType,
      title: item.title || item.name || '',
      name: item.name || '',
      posterPath: item.posterPath,
      releaseDate: item.releaseDate || '',
      first_air_date: item.first_air_date || '',
      genres: item.genres,
      addedAt: serverTimestamp(),
      priority: item.priority || null,
      addedReason: item.addedReason || null,
    }, { merge: true });
  };
  const addItemToFolder = async (item: MediaItem, folderId: string) => {
    if (!user?.uid || !folderId) return;
    await setDoc(
      doc(db, `users/${user.uid}/customWatchlists/${folderId}/items/${mediaKey(item)}`),
      {
        id: item.movieId,
        movieId: item.movieId,
        mediaId: item.movieId,
        type: item.mediaType,
        mediaType: item.mediaType,
        title: item.title || item.name || '',
        poster: item.posterPath,
        posterPath: item.posterPath,
        releaseYear: releaseYear(item) ? String(releaseYear(item)) : '',
        voteAverage: item.vote_average || 0,
        runtimeMinutes: item.runtimeMinutes || 0,
        genres: item.genres,
        addedAt: serverTimestamp(),
      },
      { merge: true },
    );
  };
  const removeFromMyList = async (item: MediaItem) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const foldersSnapshot = await getDocs(collection(db, `users/${user.uid}/customWatchlists`));
    await Promise.all(foldersSnapshot.docs.map(async (folderDoc) => {
      const folderData = folderDoc.data();
      const tasks: Promise<unknown>[] = [];
      if (Array.isArray(folderData.items)) {
        const filteredItems = folderData.items.filter((storedItem: any) => storedMediaKey(storedItem) !== key);
        if (filteredItems.length !== folderData.items.length) {
          tasks.push(updateDoc(doc(db, `users/${user.uid}/customWatchlists/${folderDoc.id}`), { items: filteredItems }));
        }
      }
      const itemsSnapshot = await getDocs(collection(db, `users/${user.uid}/customWatchlists/${folderDoc.id}/items`));
      itemsSnapshot.docs.forEach((itemDoc) => {
        if (storedMediaKey(itemDoc.data(), itemDoc.id) === key) {
          tasks.push(deleteDoc(doc(db, `users/${user.uid}/customWatchlists/${folderDoc.id}/items/${itemDoc.id}`)));
        }
      });
      await Promise.all(tasks);
    }));
  };
  const removeItemFromFolder = async (item: MediaItem, folderId: string) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const folderRef = doc(db, `users/${user.uid}/customWatchlists/${folderId}`);
    const folderSnap = await getDoc(folderRef);
    if (folderSnap.exists()) {
      const folderData = folderSnap.data();
      if (Array.isArray(folderData.items)) {
        const filteredItems = folderData.items.filter((storedItem: any) => storedMediaKey(storedItem) !== key);
        if (filteredItems.length !== folderData.items.length) {
          await updateDoc(folderRef, { items: filteredItems });
        }
      }
    }
    const itemsSnapshot = await getDocs(collection(db, `users/${user.uid}/customWatchlists/${folderId}/items`));
    await Promise.all(itemsSnapshot.docs.filter((itemDoc) => storedMediaKey(itemDoc.data(), itemDoc.id) === key).map((itemDoc) => deleteDoc(doc(db, `users/${user.uid}/customWatchlists/${folderId}/items/${itemDoc.id}`))));
  };
  const toggleFolderMembership = async (item: MediaItem, folderId: string) => {
    if (!user?.uid || !folderId) return;
    const inFolder = myListFolderKeys.get(folderId)?.has(mediaKey(item));
    if (inFolder) {
      await removeItemFromFolder(item, folderId);
      return;
    }
    await addItemToFolder(item, folderId);
  };
  const removeItemFromMyList = async (item: MediaItem) => {
    if (!user?.uid) return;
    await removeFromMyList(item);
    setShowFolderPicker(false);
    setFolderPickerItem(null);
  };
  const openMyListPicker = (item: MediaItem) => {
    setFolderPickerItem(item);
    setShowFolderPicker(true);
  };
  const openActions = (item: MediaItem) => {
    setActionItem(item);
  };
  const openWatchDatePicker = (item: MediaItem) => {
    const initial = new Date();
    setWatchDateMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
    setWatchDateSelectedKey(dateKey(initial));
    setWatchDateStep(watchHistory.has(mediaKey(item)) ? 'menu' : 'date-options');
    setWatchDateItem(item);
    setWatchActionMode(watchHistory.has(mediaKey(item)) ? 'change' : 'mark');
  };
  const closeWatchDatePicker = () => {
    setWatchDateItem(null);
    setWatchDateStep('date-options');
    setShowPicker(false);
  };
  const toggleSelection = (item: MediaItem) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };
  const selectedItems = useMemo(() => fullWatchlist.filter((item) => selectedIds.has(item.id)), [fullWatchlist, selectedIds]);
  const bulkRemove = async () => {
    if (!user?.uid || !selectedItems.length) return;
    if (typeof window !== 'undefined' && !window.confirm(`Remove ${selectedItems.length} selected title${selectedItems.length === 1 ? '' : 's'}?`)) return;
    await Promise.all(selectedItems.map((item) => deleteDoc(doc(db, `users/${user.uid}/watchlist/${item.id}`))));
    setSelectedIds(new Set());
    setSelectionMode(false);
  };
  const bulkMarkWatched = async () => {
    await Promise.all(selectedItems.map((item) => markWatched(item)));
    setSelectedIds(new Set());
  };
  const bulkSetPriority = async (priority: Priority | null) => {
    await Promise.all(selectedItems.map((item) => updateWatchlistItem(item, { priority })));
  };
  const moveSelectedToFolder = async (folderId: string) => {
    if (!folderId) return;
    const targets = folderPickerItem ? [folderPickerItem] : selectedItems;
    if (!targets.length) return;
    await Promise.all(targets.map((item) => addItemToFolder(item, folderId)));
    setShowFolderPicker(false);
    setFolderPickerItem(null);
    if (!folderPickerItem) setSelectedIds(new Set());
  };
  const handleCardOpen = (item: MediaItem) => {
    if (selectionMode) {
      toggleSelection(item);
      return;
    }
    navigate(mediaRoutePath(item.mediaType, item.movieId));
  };
  const totalMovies = fullWatchlist.filter((item) => item.mediaType === 'movie').length;
  const totalSeries = fullWatchlist.filter((item) => item.mediaType === 'tv').length;
  const noResultsBecauseFilters = Boolean(searchTerm.trim() || activeFilterChips.length);
  if (loading) return <Loading />;
  if (error) {
    return (
      <div className="min-h-[80vh] bg-[#09090b] px-4 py-12">
        <EmptyState
          icon={<AlertCircle className="h-6 w-6" />}
          title="Error Loading Watchlist"
          description={error}
          tone="error"
          className="mx-auto max-w-md border-solid"
          action={<button type="button" onClick={() => window.location.reload()} className="focus-ring min-h-11 rounded-xl bg-red-600 px-5 text-sm font-semibold text-white transition hover:bg-red-500 active:scale-[0.98]">Retry Connection</button>}
        />
      </div>
    );
  }
  if (!user) {
    return (
      <div className="flex min-h-[80vh] items-center justify-center bg-[#09090b] px-4">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900/40 p-8 text-center shadow-2xl backdrop-blur-2xl">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-zinc-700/50 bg-zinc-800/50"><Bookmark className="h-7 w-7 text-zinc-400" /></div>
          <h3 className="mb-2 text-xl font-bold tracking-tight text-white">Sign In Required</h3>
          <p className="mb-6 text-sm leading-relaxed text-zinc-400">Please authenticate to gain access to your curated cinematic space.</p>
          <button onClick={() => navigate('/login')} className="w-full rounded-xl bg-gradient-to-r from-red-600 to-orange-600 py-3 text-sm font-semibold tracking-wide text-white shadow-lg shadow-red-600/10 transition-all hover:from-red-500 hover:to-orange-500 active:scale-[0.98]">Sign In Account</button>
        </div>
      </div>
    );
  }
  return (
    <div className="relative min-h-[100dvh] overflow-x-clip bg-[#09090b] pb-28 text-zinc-100 selection:bg-red-500/30">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[500px] bg-gradient-to-b from-red-950/10 via-transparent to-transparent" />
      <div className="pointer-events-none absolute right-[-5%] top-[-10%] h-[600px] w-[600px] rounded-full bg-red-600/[0.02] blur-[160px]" />
      <div className="pointer-events-none absolute left-[-5%] top-[10%] h-[500px] w-[500px] rounded-full bg-orange-500/[0.01] blur-[140px]" />
      <div className="relative z-10 border-b border-zinc-900 bg-zinc-950/20 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-12">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 p-3 text-white shadow-md shadow-blue-500/30"><Bookmark className="h-6 w-6 fill-current" /></div>
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Watchlist</h1>
                <p className="text-xs font-medium text-zinc-400 sm:text-sm">Your dynamic workspace for tracking films and series.</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 sm:self-end">
              <div className="flex items-center gap-2 rounded-xl border border-zinc-800/80 bg-zinc-900/50 px-4 py-2 shadow-inner"><Clapperboard className="h-4 w-4 text-orange-400/90" /><span className="text-xs font-semibold text-zinc-300">{totalMovies} Movies</span></div>
              <div className="flex items-center gap-2 rounded-xl border border-zinc-800/80 bg-zinc-900/50 px-4 py-2 shadow-inner"><Tv className="h-4 w-4 text-cyan-400/90" /><span className="text-xs font-semibold text-zinc-300">{totalSeries} Series</span></div>
            </div>
          </div>
        </div>
      </div>
      <div className="relative z-30 mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        <motion.div layout className={`sticky top-[72px] z-40 mb-6 flex flex-col gap-2.5 rounded-2xl border border-white/[0.06] bg-zinc-950/88 shadow-[0_18px_48px_rgba(0,0,0,0.42)] backdrop-blur-2xl transition-all sm:top-[80px] lg:top-[84px] ${controlsCollapsed ? 'p-2 sm:p-2.5' : 'p-3 sm:p-4'}`}>
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex w-full items-center justify-between gap-2.5 lg:w-auto">
              <div className="relative flex flex-1 items-center overflow-hidden rounded-xl border border-white/[0.05] bg-zinc-900/60 p-1 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)] sm:flex-initial">
                {(['movie', 'tv'] as const).map((type) => {
                  const active = mediaType === type;
                  const Icon = type === 'movie' ? Clapperboard : Tv;
                  return (
                    <button type="button" key={type} onClick={() => { setMediaType(type); setSelectedGenres([]); setSearchTerm(''); }} className={`relative z-10 flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold tracking-wide transition-all sm:flex-initial sm:px-5 ${active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'}`}>
                      <Icon className={`h-3.5 w-3.5 ${active ? (type === 'movie' ? 'text-red-400' : 'text-cyan-400') : ''}`} />
                      <span>{type === 'movie' ? 'Films' : 'Series'}</span>
                      {active && <motion.div layoutId="watchlist-media-pill" className="absolute inset-0 -z-10 rounded-lg border border-white/[0.12] bg-gradient-to-b from-white/[0.08] to-white/[0.01] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]" transition={{ type: 'spring', stiffness: 320, damping: 26 }} />}
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={() => filteredAndSortedWatchlist.length && setShowRoulette(true)} disabled={!filteredAndSortedWatchlist.length} aria-label="Surprise Me" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all active:scale-95 sm:w-auto sm:gap-1.5 sm:px-3.5 ${filteredAndSortedWatchlist.length ? 'border-red-500/30 bg-zinc-950/80 text-zinc-100 hover:text-red-400' : 'cursor-not-allowed border-zinc-900/60 bg-zinc-900/20 text-zinc-600'}`} title="Surprise Me">
                <IoDiceOutline className="h-5 w-5 sm:h-4 sm:w-4" />
                <span className="hidden sm:inline text-xs font-bold">Surprise Me</span>
              </button>
            </div>
            <div className="flex w-full items-center gap-2 lg:max-w-3xl lg:flex-1 lg:justify-end">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
                <input aria-label={`Search ${mediaType === 'movie' ? 'films' : 'series'} in watchlist`} value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder={`Search ${mediaType === 'movie' ? 'films' : 'series'}...`} className="focus-ring w-full rounded-xl border border-white/[0.05] bg-zinc-900/60 py-2.5 pl-10 pr-9 text-xs text-white outline-none backdrop-blur-md placeholder:text-zinc-500 focus:border-red-500/30" />
                {searchTerm && <button type="button" onClick={() => setSearchTerm('')} aria-label="Clear watchlist search" className="focus-ring absolute right-3 top-1/2 z-10 -translate-y-1/2 rounded-md p-1 text-zinc-400 hover:text-white"><X className="h-3 w-3" /></button>}
              </div>
              <div className="relative shrink-0">
                <button type="button" onClick={() => setShowSortMenu((value) => !value)} aria-label={`Sort watchlist: ${sortOptions.find((option) => option.id === sortMode)?.label}`} aria-expanded={showSortMenu} className="focus-ring flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.05] bg-zinc-900/60 text-zinc-300 hover:text-white sm:w-auto sm:gap-2 sm:px-3.5" title={sortOptions.find((option) => option.id === sortMode)?.label}>
                  <ArrowUpDown className="h-4 w-4" />
                  <span className="hidden sm:inline text-xs font-semibold">{sortOptions.find((option) => option.id === sortMode)?.label}</span>
                  <ChevronDown className={`hidden h-3.5 w-3.5 text-zinc-500 transition-transform sm:block ${showSortMenu ? 'rotate-180' : ''}`} />
                </button>
                <AnimatePresence>
                  {showSortMenu && (
                    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="absolute right-0 top-full z-50 mt-2 w-48 rounded-2xl border border-white/10 bg-zinc-950 p-1.5 shadow-2xl">
                      {sortOptions.map((option) => <button key={option.id} onClick={() => { setSortMode(option.id); setShowSortMenu(false); }} className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-xs font-semibold ${sortMode === option.id ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5 hover:text-white'}`}>{option.label}</button>)}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              <button type="button" onClick={() => setShowFilters(true)} aria-label="Filter watchlist" aria-expanded={showFilters} className={`focus-ring flex h-10 w-10 items-center justify-center rounded-xl border sm:w-auto sm:gap-2 sm:px-3.5 ${activeFilterChips.length ? 'border-red-500/25 bg-red-500/10 text-red-300' : 'border-white/[0.05] bg-zinc-900/60 text-zinc-300 hover:text-white'}`} title="Filters">
                <Filter className="h-4 w-4" />
                <span className="hidden sm:inline text-xs font-semibold">Filters</span>
              </button>
              <button type="button" onClick={() => setViewMode((value) => value === 'grid' ? 'list' : 'grid')} aria-label={viewMode === 'grid' ? 'Switch to compact list' : 'Switch to poster grid'} aria-pressed={viewMode === 'list'} className="focus-ring flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.05] bg-zinc-900/60 text-zinc-300 hover:text-white" title={viewMode === 'grid' ? 'Compact list' : 'Poster grid'}>
                {viewMode === 'grid' ? <List className="h-4 w-4" /> : <Grid3X3 className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => { setSelectionMode((value) => !value); setSelectedIds(new Set()); }} aria-label={selectionMode ? 'Finish selecting titles' : 'Select titles'} aria-pressed={selectionMode} className={`focus-ring flex h-10 w-10 items-center justify-center rounded-xl border sm:w-auto sm:gap-2 sm:px-3.5 ${selectionMode ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300' : 'border-white/[0.05] bg-zinc-900/60 text-zinc-300 hover:text-white'}`} title="Select titles">
                <CheckSquare className="h-4 w-4" />
                <span className="hidden md:inline text-xs font-semibold">{selectionMode ? 'Done' : 'Select'}</span>
              </button>
            </div>
          </div>
          {activeFilterChips.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {activeFilterChips.map((chip) => (
                <button key={chip.id} type="button" onClick={chip.clear} className="focus-ring flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-semibold text-zinc-300 hover:text-white">
                  {chip.label}<X className="h-3 w-3 text-zinc-500" />
                </button>
              ))}
              <button onClick={clearFilters} className="shrink-0 px-2 text-[10px] font-bold text-red-400 hover:text-red-300">Clear all</button>
            </div>
          )}
        </motion.div>
        {selectionMode && (
          <div className="mb-5 rounded-2xl border border-emerald-500/15 bg-emerald-500/[0.045] p-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.22)] backdrop-blur-xl sm:p-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center justify-between gap-3 sm:justify-start">
                <div>
                  <p className="text-xs font-black text-white">{selectedItems.length} selected</p>
                  <p className="text-[9px] font-medium text-zinc-500">Select titles, then apply a bulk action.</p>
                </div>
                {selectedItems.length > 0 && <button type="button" onClick={() => setSelectedIds(new Set())} className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[9px] font-bold text-zinc-400 hover:text-white">Clear</button>}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button type="button" onClick={() => { if (selectedItems.length === filteredAndSortedWatchlist.length && filteredAndSortedWatchlist.length > 0) { setSelectedIds(new Set()); } else { setSelectedIds(new Set(filteredAndSortedWatchlist.map(item => item.id))); } }} className="shrink-0 rounded-xl border border-white/[0.06] bg-white/[0.035] px-3 py-2 text-[10px] font-bold text-zinc-300 hover:bg-white/[0.07]">
                  {selectedItems.length === filteredAndSortedWatchlist.length && filteredAndSortedWatchlist.length > 0 ? 'Deselect All' : 'Select All'}
                </button>
                <button type="button" disabled={!selectedItems.length} onClick={() => { setFolderPickerItem(null); setShowFolderPicker(true); }} className="shrink-0 rounded-xl border border-violet-500/20 bg-violet-500/10 px-3 py-2 text-[10px] font-bold text-violet-300 disabled:cursor-not-allowed disabled:opacity-35">Move to My List</button>
                <button type="button" disabled={!selectedItems.length} onClick={bulkMarkWatched} className="shrink-0 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[10px] font-bold text-emerald-300 disabled:cursor-not-allowed disabled:opacity-35">Mark Watched</button>
                {(['high', 'medium', 'low'] as Priority[]).map((priority) => {
                  const PriorityIcon = priorityMeta[priority].icon;
                  return <button type="button" key={priority} disabled={!selectedItems.length} onClick={() => bulkSetPriority(priority)} className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-[10px] font-bold disabled:cursor-not-allowed disabled:opacity-35 ${priorityMeta[priority].surface}`}><PriorityIcon className="h-3.5 w-3.5 stroke-[2.5]" />{priorityMeta[priority].label}</button>;
                })}
                <button type="button" disabled={!selectedItems.length} onClick={() => bulkSetPriority(null)} className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-bold text-zinc-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"><X className="h-3.5 w-3.5" />Clear Priority</button>
                <button type="button" disabled={!selectedItems.length} onClick={bulkRemove} className="flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-[10px] font-bold text-rose-300 disabled:cursor-not-allowed disabled:opacity-35"><Trash2 className="h-3.5 w-3.5" />Remove</button>
              </div>
            </div>
          </div>
        )}
        {filteredAndSortedWatchlist.length === 0 && (
          <EmptyState
            icon={<Bookmark className="h-6 w-6" />}
            title={noResultsBecauseFilters ? 'No matches found' : 'No tracking assets found'}
            description={noResultsBecauseFilters ? 'Your active filters or search are hiding everything in this watchlist.' : `Your active ${mediaType === 'movie' ? 'film' : 'series'} watchlist is empty.`}
            action={noResultsBecauseFilters
              ? <button type="button" onClick={clearFilters} className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl bg-zinc-100 px-5 text-xs font-bold text-zinc-950 transition hover:bg-white"><X className="h-3.5 w-3.5" />Clear filters</button>
              : <button type="button" onClick={() => navigate('/trending')} className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl bg-zinc-100 px-5 text-xs font-bold text-zinc-950 transition hover:bg-white"><TrendingUp className="h-3.5 w-3.5" />Discover Media</button>}
            className="mb-4"
          />
        )}
        {viewMode === 'grid' && filteredAndSortedWatchlist.length > 0 && (
          <div className="grid w-full grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {filteredAndSortedWatchlist.map((item) => {
              const key = mediaKey(item);
              const watched = watchHistory.has(key);
              const inMyList = myListKeys.has(key);
              const userRating = userRatings.get(key);
              const favorite = favoriteKeys.has(key);
              const selected = selectedIds.has(item.id);
              return (
                <motion.article key={item.id} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }} className={`group relative min-w-0 rounded-2xl border bg-zinc-950 shadow-md transition-all duration-300 hover:shadow-[0_14px_34px_rgba(0,0,0,0.42)] ${selected ? 'border-emerald-400/55 ring-2 ring-emerald-400/15' : 'border-zinc-900 hover:border-zinc-800'}`}>
                  <div className="relative aspect-[2/3] overflow-hidden rounded-t-2xl bg-zinc-900">
                    <WatchlistPoster item={item} />
                    <button type="button" onClick={() => handleCardOpen(item)} className="focus-ring absolute inset-0 z-10 rounded-t-2xl" aria-label={`Open ${item.title || item.name || getMediaLabel(item.mediaType)}`} />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-20 bg-gradient-to-t from-black/50 to-transparent" />
                    <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded-md border border-zinc-800/80 bg-zinc-950/80 px-1.5 py-0.5 shadow-md backdrop-blur-md"><Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" /><span className="text-[10px] font-bold text-zinc-200">{item.vote_average ? item.vote_average.toFixed(1) : '—'}</span></div>
                    <div className="pointer-events-none absolute right-2 top-2 z-40 flex items-center gap-1.5">
                      {item.priority && <PriorityBadge priority={item.priority} compact />}
                      <span className="rounded-lg border border-white/10 bg-black/65 px-2 py-1 text-[9px] font-black tabular-nums text-white/85 shadow-lg backdrop-blur-md">{releaseYear(item) || 'TBA'}</span>
                    </div>
                    {!selectionMode && <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); openActions(item); }} className="focus-ring absolute bottom-2 left-2 z-50 flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/65 text-white/90 shadow-[0_5px_16px_rgba(0,0,0,0.38)] backdrop-blur-md transition hover:bg-black/80 active:scale-95 lg:hidden" aria-label={`More actions for ${item.title || item.name}`}><MoreHorizontal className="h-4 w-4" /></button>}
                    {isUpcoming(item) && <div className="pointer-events-none absolute left-2 top-9 rounded-lg border border-sky-400/20 bg-sky-500/15 px-2 py-1 text-[8px] font-black uppercase tracking-wider text-sky-300 backdrop-blur-md">Upcoming · {formatReleaseDate(item)}</div>}
                    {userRating !== undefined && <div className="pointer-events-none absolute bottom-2 left-1/2 z-30 -translate-x-1/2"><UserRatingBadge rating={userRating} /></div>}
                    <div className="pointer-events-none absolute bottom-2 right-2 z-20"><MiniStatusCluster favorite={favorite} watched={watched} inMyList={inMyList} /></div>
                    {selectionMode && <button type="button" onClick={(event) => { event.stopPropagation(); toggleSelection(item); }} aria-label={selected ? `Deselect ${item.title || item.name}` : `Select ${item.title || item.name}`} aria-pressed={selected} className={`focus-ring absolute left-2 bottom-2 z-50 flex h-7 w-7 items-center justify-center rounded-lg border ${selected ? 'border-emerald-300/40 bg-emerald-400 text-black' : 'border-white/15 bg-black/60 text-white/60'}`}><Check className="h-4 w-4 stroke-[3]" /></button>}
                    {!selectionMode && (
                      <div className="absolute inset-x-2 bottom-2 z-40 hidden translate-y-3 items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-black/65 p-1.5 opacity-0 shadow-xl backdrop-blur-xl transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 lg:flex">
                        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleFavorite(item); }} className={`focus-ring flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${favorite ? 'text-rose-400' : 'text-white/80'}`} title={favorite ? 'Remove Favorite' : 'Favorite'} aria-label={favorite ? `Remove ${item.title || item.name} from Favorites` : `Favorite ${item.title || item.name}`}><Heart className={`h-3.5 w-3.5 ${favorite ? 'fill-current' : ''}`} /></button>
                        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleHistory(item); }} className={`focus-ring flex h-8 w-8 items-center justify-center rounded-xl ${watched ? 'text-emerald-400' : 'text-white/80 hover:bg-white/10 hover:text-emerald-300'}`} title={watched ? 'Remove from History' : 'Mark Watched'} aria-label={watched ? `Remove ${item.title || item.name} from History` : `Mark ${item.title || item.name} watched`}><Check className="h-3.5 w-3.5" /></button>
                        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); openMyListPicker(item); }} className={`focus-ring flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${inMyList ? 'text-violet-400' : 'text-white/80 hover:text-violet-300'}`} title="Manage My List" aria-label={`Manage My List for ${item.title || item.name}`}><ListChecks className="h-3.5 w-3.5" /></button>
                        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); removeItem(item); }} className="focus-ring flex h-8 w-8 items-center justify-center rounded-xl text-white/80 hover:bg-rose-500/15 hover:text-rose-300" title="Remove from Watchlist" aria-label={`Remove ${item.title || item.name} from Watchlist`}><BookmarkMinus className="h-3.5 w-3.5" /></button>
                        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.preventDefault(); event.stopPropagation(); openActions(item); }} className="focus-ring flex h-8 w-8 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white active:scale-95" title="More" aria-label={`More actions for ${item.title || item.name}`}><MoreHorizontal className="h-3.5 w-3.5" /></button>
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="line-clamp-1 text-xs font-bold tracking-tight text-zinc-200 transition-colors group-hover:text-white">
                          {item.title || item.name}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-medium text-zinc-500">
                          {item.mediaType === 'movie' && item.runtimeMinutes ? (
                            <span className="inline-flex items-center gap-1">
                              {formatRuntime(item.runtimeMinutes)}
                            </span>
                          ) : null}
                          {isUpcoming(item) && <span className="text-sky-400">{formatReleaseDate(item)}</span>}
                          {((item.mediaType === 'movie' && item.runtimeMinutes) || isUpcoming(item)) && item.priority && (
                            <span className="text-zinc-600">•</span>
                          )}
                          {item.priority && <PriorityBadge priority={item.priority} showLabel compact />}
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {item.genres.slice(0, 2).map((genre) => (
                        <span key={genre} className="rounded-md border border-zinc-800/60 bg-zinc-900 px-2 py-0.5 text-[9px] font-medium text-zinc-400">
                          {genre}
                        </span>
                      ))}
                      {item.addedReason && (
                        <span className="rounded-md border border-white/[0.05] bg-white/[0.03] px-2 py-0.5 text-[9px] font-medium text-zinc-500">
                          {item.addedReason}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 hidden items-center justify-between opacity-0 transition-opacity group-hover:opacity-100 lg:flex">
                      <ProviderRow providers={item.providers} compact />
                      <span className="text-[9px] text-zinc-600">{formatAddedAt(item.addedAt)}</span>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
        {viewMode === 'list' && filteredAndSortedWatchlist.length > 0 && (
          <div className="space-y-2.5">
            {filteredAndSortedWatchlist.map((item) => {
              const key = mediaKey(item);
              const watched = watchHistory.has(key);
              const inMyList = myListKeys.has(key);
              const userRating = userRatings.get(key);
              const favorite = favoriteKeys.has(key);
              const selected = selectedIds.has(item.id);
              return (
                <motion.div key={item.id} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.15 }} className={`flex items-center gap-3 rounded-2xl border bg-zinc-950/60 p-2.5 backdrop-blur-xl transition ${selected ? 'border-emerald-400/50' : 'border-white/[0.05] hover:border-white/10'}`}>
                  {selectionMode && <button type="button" onClick={() => toggleSelection(item)} aria-label={selected ? `Deselect ${item.title || item.name}` : `Select ${item.title || item.name}`} aria-pressed={selected} className={`focus-ring flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${selected ? 'border-emerald-300/40 bg-emerald-400 text-black' : 'border-white/10 bg-white/5 text-white/50'}`}><Check className="h-4 w-4 stroke-[3]" /></button>}
                  <button type="button" onClick={() => handleCardOpen(item)} aria-label={`Open ${item.title || item.name}`} className="focus-ring relative h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-zinc-900"><WatchlistPoster item={item} /></button>
                  <button onClick={() => handleCardOpen(item)} className="min-w-0 flex-1 text-left"><div className="flex items-center gap-2"><h3 className="truncate text-sm font-bold text-white">{item.title || item.name}</h3>{isUpcoming(item) && <span className="rounded-md border border-sky-400/20 bg-sky-500/10 px-1.5 py-0.5 text-[8px] font-black uppercase text-sky-300">Upcoming</span>}</div><div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-zinc-500"><span>{isUpcoming(item) ? formatReleaseDate(item) : releaseYear(item) || 'N/A'}</span>{item.runtimeMinutes ? <><span>·</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{formatRuntime(item.runtimeMinutes)}</span></> : null}<span>·</span><span>{item.vote_average?.toFixed(1) || '—'} TMDB</span>{item.priority && <><span>·</span><span className={priorityMeta[item.priority].text}>{priorityMeta[item.priority].label} priority</span></>}</div><div className="mt-1.5 flex flex-wrap gap-1">{item.genres.slice(0, 3).map((genre) => <span key={genre} className="rounded-md bg-white/[0.04] px-1.5 py-0.5 text-[9px] text-zinc-500">{genre}</span>)}{item.addedReason && <span className="rounded-md bg-white/[0.04] px-1.5 py-0.5 text-[9px] text-zinc-500">Why: {item.addedReason}</span>}</div></button>
                  <div className="hidden min-w-[120px] flex-col items-end gap-1.5 sm:flex"><ProviderRow providers={item.providers} compact /><span className="text-[9px] text-zinc-600">{formatAddedAt(item.addedAt)}</span></div>
                  <div className="flex shrink-0 items-center gap-1 sm:gap-2">{userRating !== undefined && <UserRatingBadge rating={userRating} />}<MiniStatusCluster favorite={favorite} watched={watched} inMyList={inMyList} /><button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); openActions(item); }} aria-label={`More actions for ${item.title || item.name}`} className="focus-ring flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.06] hover:text-white active:scale-95"><MoreHorizontal className="h-4 w-4" /></button></div>
                </motion.div>
              );
            })}
          </div>
        )}
        {filteredAndSortedWatchlist.length > 0 && <div className="mt-12 text-center"><div className="inline-flex items-center gap-2 rounded-full border border-zinc-900 bg-zinc-900/20 px-4 py-1.5"><span className="text-xs text-zinc-500">Rendered <span className="font-semibold text-zinc-400">{filteredAndSortedWatchlist.length}</span> results</span></div></div>}
      </div>
      {showFilters && createPortal(
        <div className="fixed inset-0 z-[10000] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" className="absolute inset-0 bg-black/72 backdrop-blur-md" onClick={() => setShowFilters(false)} aria-label="Close filters" />
          <motion.div initial={{ y: 70, opacity: 0, scale: 0.985 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className="relative z-10 max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-t-[32px] border border-white/10 bg-zinc-950 p-4 shadow-2xl sm:rounded-[32px] sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-white">Filters</h3>
                <p className="text-[10px] text-zinc-500">Refine your watchlist without losing your place.</p>
              </div>
              <button type="button" onClick={() => setShowFilters(false)} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-400 hover:text-white active:scale-95"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Genre</p>
                  <span className="text-[9px] font-medium text-zinc-600">Select multiple</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => setSelectedGenres([])} className={`rounded-xl border px-3 py-2 text-[11px] font-bold ${selectedGenres.length === 0 ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}>All</button>
                  {availableGenres.map((genre) => {
                    const active = selectedGenres.includes(genre);
                    return <button type="button" key={genre} onClick={() => setSelectedGenres((current) => active ? current.filter((value) => value !== genre) : [...current, genre])} className={`rounded-xl border px-3 py-2 text-[11px] font-bold transition ${active ? 'border-red-500/30 bg-red-500/10 text-red-300' : 'border-white/[0.06] bg-white/[0.03] text-zinc-400 hover:border-white/10 hover:text-zinc-200'}`}>{genre}</button>;
                  })}
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Status</p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">{(['all', 'unwatched', 'watched', 'rated', 'mylist'] as StatusFilter[]).map((value) => <button type="button" key={value} onClick={() => setStatusFilter(value)} className={`rounded-xl border px-3 py-2.5 text-[11px] font-bold ${statusFilter === value ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300' : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}>{value === 'mylist' ? 'My List' : value[0].toUpperCase() + value.slice(1)}</button>)}</div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Release Year</p>
                <div className="flex flex-wrap gap-1.5">{(['all', 'upcoming', '2020s', '2010s', '2000s', 'older'] as ReleaseFilter[]).map((value) => <button type="button" key={value} onClick={() => setReleaseFilter(value)} className={`rounded-xl border px-3 py-2 text-[11px] font-bold ${releaseFilter === value ? 'border-sky-500/25 bg-sky-500/10 text-sky-300' : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}>{value === 'all' ? 'All' : value === 'upcoming' ? 'Upcoming' : value === 'older' ? 'Older' : value}</button>)}</div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">TMDB Rating</p>
                <div className="flex gap-1.5">{(['all', '8+', '7+', '6+'] as RatingFilter[]).map((value) => <button type="button" key={value} onClick={() => setRatingFilter(value)} className={`flex-1 rounded-xl border px-3 py-2.5 text-[11px] font-bold ${ratingFilter === value ? 'border-amber-500/25 bg-amber-500/10 text-amber-300' : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}>{value === 'all' ? 'All' : value}</button>)}</div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Priority</p>
                <div className="grid grid-cols-4 gap-1.5">{(['all', 'high', 'medium', 'low'] as PriorityFilter[]).map((value) => {
                  if (value === 'all') return <button type="button" key={value} onClick={() => setPriorityFilter(value)} className={`rounded-xl border px-2 py-2.5 text-[11px] font-bold ${priorityFilter === value ? 'border-white/20 bg-white/10 text-white' : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}>All</button>;
                  const PriorityIcon = priorityMeta[value].icon;
                  return <button type="button" key={value} onClick={() => setPriorityFilter(value)} className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-[11px] font-bold ${priorityFilter === value ? priorityMeta[value].surface : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}><PriorityIcon className="h-3.5 w-3.5 stroke-[2.5]" />{priorityMeta[value].label}</button>;
                })}</div>
              </div>
            </div>
            <div className="sticky bottom-0 mt-5 flex gap-2 border-t border-white/10 bg-zinc-950 pt-4">
              <button type="button" onClick={clearFilters} className="flex-1 rounded-2xl border border-white/10 bg-white/5 py-3 text-xs font-bold text-zinc-300">Reset</button>
              <button type="button" onClick={() => setShowFilters(false)} className="flex-1 rounded-2xl bg-white py-3 text-xs font-black text-black">Apply</button>
            </div>
          </motion.div>
        </div>,
        document.body,
      )}
      {actionItem && createPortal(
        <div className="fixed inset-0 z-[10020] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" className="absolute inset-0 bg-black/72 backdrop-blur-md" onClick={() => setActionItem(null)} aria-label="Close actions" />
          <motion.div initial={{ y: 70, opacity: 0, scale: 0.985 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[32px] border border-white/10 bg-zinc-950 p-4 shadow-2xl sm:rounded-[32px] sm:p-5">
            <div className="mb-4 flex items-center gap-3">
              <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10"><WatchlistPoster item={actionItem} /></div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-base font-black text-white">{actionItem.title || actionItem.name}</h3>
                <p className="mt-1 text-[10px] text-zinc-500">{getMediaLabel(actionItem.mediaType)} · {isUpcoming(actionItem) ? formatReleaseDate(actionItem) : releaseYear(actionItem) || 'N/A'}</p>
              </div>
              <button type="button" onClick={() => setActionItem(null)} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-400 hover:text-white active:scale-95"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-5">
              <section>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Library status</p>
                <div className="grid grid-cols-3 gap-1.5">
                  <button type="button" onClick={() => toggleWatchlist(actionItem)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] ${fullWatchlist.some((entry) => mediaKey(entry) === mediaKey(actionItem)) ? 'border-blue-500/20 bg-blue-500/10 text-blue-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'}`}>{fullWatchlist.some((entry) => mediaKey(entry) === mediaKey(actionItem)) ? <BookmarkMinus className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}<span>{fullWatchlist.some((entry) => mediaKey(entry) === mediaKey(actionItem)) ? 'Remove Watchlist' : 'Add Watchlist'}</span></button>
                  <button type="button" onClick={() => openWatchDatePicker(actionItem)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] ${watchHistory.has(mediaKey(actionItem)) ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'}`}><CalendarDays className="h-4 w-4" /><span>{watchHistory.has(mediaKey(actionItem)) ? 'Change Date' : 'Mark Watched'}</span></button>
                  <button type="button" onClick={() => openMyListPicker(actionItem)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] ${myListKeys.has(mediaKey(actionItem)) ? 'border-violet-500/20 bg-violet-500/10 text-violet-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'}`}><ListChecks className="h-4 w-4" /><span>Manage My List</span></button>
                </div>
              </section>
              {watchHistory.has(mediaKey(actionItem)) && (
                <section>
                  <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Watch history</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={() => { setWatchDateItem(actionItem); setWatchActionMode('rewatch'); setWatchDateStep('date-options'); const initial = new Date(); setWatchDateMonth(new Date(initial.getFullYear(), initial.getMonth(), 1)); setWatchDateSelectedKey(dateKey(initial)); }} className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-cyan-500/20 bg-cyan-500/10 px-2 py-3 text-[10px] font-bold text-cyan-300 active:scale-[0.98]"><RotateCcw className="h-4 w-4" /><span>Add Rewatch</span></button>
                    <button type="button" onClick={() => removeFromHistory(actionItem)} className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-red-500/20 bg-red-500/10 px-2 py-3 text-[10px] font-bold text-red-300 active:scale-[0.98]"><Trash2 className="h-4 w-4" /><span>Remove History</span></button>
                  </div>
                </section>
              )}
              <section>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Priority</p>
                  {actionItem.priority && <button type="button" onClick={() => updateWatchlistItem(actionItem, { priority: null })} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[9px] font-bold text-zinc-500 transition hover:bg-white/[0.05] hover:text-white"><X className="h-3 w-3" />Clear</button>}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <button type="button" onClick={() => updateWatchlistItem(actionItem, { priority: null })} className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-[11px] font-bold ${!actionItem.priority ? 'border-white/20 bg-white/10 text-white' : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}><X className="h-3.5 w-3.5" />None</button>
                  {(['high', 'medium', 'low'] as Priority[]).map((priority) => {
                    const PriorityIcon = priorityMeta[priority].icon;
                    return <button type="button" key={priority} onClick={() => updateWatchlistItem(actionItem, { priority: actionItem.priority === priority ? null : priority })} className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-[11px] font-bold ${actionItem.priority === priority ? priorityMeta[priority].surface : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}><PriorityIcon className="h-3.5 w-3.5 stroke-[2.5]" />{priorityMeta[priority].label}</button>;
                  })}
                </div>
              </section>
              <section>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Why did I add this?</p>
                <div className="flex flex-wrap gap-1.5">{addedReasons.map((reason) => <button type="button" key={reason} onClick={() => updateWatchlistItem(actionItem, { addedReason: reason })} className={`rounded-xl border px-3 py-2 text-[11px] font-bold ${actionItem.addedReason === reason ? 'border-violet-500/25 bg-violet-500/10 text-violet-300' : 'border-white/[0.06] bg-white/[0.03] text-zinc-400'}`}>{reason}</button>)}</div>
              </section>
              <section>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Streaming in {getWatchRegion()}</p>
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3"><ProviderRow providers={actionItem.providers} /></div>
              </section>
              <button type="button" onClick={() => toggleFavorite(actionItem)} className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-3 text-xs font-bold ${favoriteKeys.has(mediaKey(actionItem)) ? 'border-rose-500/20 bg-rose-500/10 text-rose-300' : 'border-white/10 bg-white/[0.05] text-white'}`}><Heart className={`h-4 w-4 ${favoriteKeys.has(mediaKey(actionItem)) ? 'fill-current' : ''}`} />{favoriteKeys.has(mediaKey(actionItem)) ? 'Remove Favorite' : 'Favorite'}</button>
            </div>
          </motion.div>
        </div>,
        document.body,
      )}
      {smartCollections.length > 0 && (
        <>
          <div className="mx-auto mt-10 mb-7 max-w-7xl px-4 sm:mt-12 sm:mb-8 sm:px-6 lg:px-8">
            <div className="h-px w-full bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
          </div>
          <section className="mx-auto mb-8 max-w-7xl space-y-5 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between"><div><h2 className="text-lg font-black tracking-tight text-white">Smart Collections</h2><p className="text-[11px] font-medium text-zinc-500">Automatic picks from your current {mediaType === 'movie' ? 'movie' : 'series'} watchlist.</p></div></div>
            <div className="space-y-5">
              {smartCollections.map((section) => {
                const Icon = section.icon;
                return (
                  <div key={section.id}>
                    <div className="mb-2.5 flex items-center gap-2"><Icon className="h-4 w-4 text-amber-400" /><h3 className="text-xs font-bold text-zinc-200">{section.title}</h3><span className="text-[10px] text-zinc-600">{section.items.length}</span></div>
                    <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
                      {section.items.map((item) => (
                        <button type="button" key={`${section.id}-${item.id}`} onClick={() => handleCardOpen(item)} className="group w-[104px] shrink-0 text-left sm:w-[116px]">
                          <div className="relative aspect-[2/3] overflow-hidden rounded-xl border border-white/[0.06] bg-zinc-900 shadow-md transition group-hover:border-white/15"><WatchlistPoster item={item} />{isUpcoming(item) && <span className="absolute left-1.5 top-1.5 rounded-md border border-sky-400/20 bg-sky-500/15 px-1.5 py-0.5 text-[7px] font-black uppercase tracking-wide text-sky-300 backdrop-blur-md">Upcoming</span>}</div>
                          <p className="mt-1.5 line-clamp-1 text-[10px] font-bold text-zinc-300 group-hover:text-white">{item.title || item.name}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
      {showFolderPicker && createPortal(
        <div className="fixed inset-0 z-[10030] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" className="absolute inset-0 bg-black/72 backdrop-blur-md" onClick={() => { setShowFolderPicker(false); setFolderPickerItem(null); }} aria-label="Close My List chooser" />
          <motion.div initial={{ y: 50, opacity: 0, scale: 0.985 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className="relative z-10 flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[30px] border border-white/10 bg-zinc-950 shadow-2xl sm:rounded-[30px]">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.07] p-4">
              {folderPickerItem ? (
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-900 shadow-lg">
                    <PosterImage src={folderPickerItem.posterPath} size="w185" alt={folderPickerItem.title || folderPickerItem.name || ''} fallbackLabel="Missing poster" />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black uppercase tracking-[.16em] text-violet-300">Manage My List</p>
                    <h3 className="mt-0.5 truncate text-base font-black text-white">{folderPickerItem.title || folderPickerItem.name}</h3>
                    <p className="mt-0.5 text-[10px] text-zinc-500">{getMediaLabel(folderPickerItem.mediaType)}{folderPickerItem.releaseDate || folderPickerItem.first_air_date ? ` · ${(folderPickerItem.releaseDate || folderPickerItem.first_air_date || '').slice(0, 4)}` : ''} · Tap a list to add or remove this title.</p>
                  </div>
                </div>
              ) : (
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-black uppercase tracking-[.16em] text-violet-300">Add to My List</p>
                  <h3 className="mt-0.5 text-base font-black text-white">{selectedItems.length === 1 ? selectedItems[0].title || selectedItems[0].name : `${selectedItems.length} selected titles`}</h3>
                  <p className="mt-0.5 text-[10px] text-zinc-500">Tap a list to add the selection.</p>
                </div>
              )}
              <button type="button" onClick={() => { setShowFolderPicker(false); setFolderPickerItem(null); }} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
              {myListFolders.length ? myListFolders.map((folder) => {
                const count = myListFolderKeys.get(folder.id)?.size ?? 0;
                if (folderPickerItem) {
                  const inFolder = Boolean(myListFolderKeys.get(folder.id)?.has(mediaKey(folderPickerItem)));
                  return (
                    <button type="button" key={folder.id} onClick={() => void toggleFolderMembership(folderPickerItem, folder.id)} aria-pressed={inFolder} className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] ${inFolder ? 'border-violet-400/20 bg-violet-500/10' : 'border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.05]'}`}>
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${inFolder ? 'border-violet-400/20 bg-violet-500/15 text-violet-200' : 'border-white/[0.07] bg-zinc-900 text-zinc-500'}`}>{inFolder ? <Check className="h-4 w-4 stroke-[3]" /> : <Plus className="h-4 w-4" />}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-black text-zinc-100">{folder.name}</span>
                        <span className="mt-0.5 block truncate text-[9px] text-zinc-600">{inFolder ? 'In this list' : `${count} title${count === 1 ? '' : 's'}`}</span>
                      </span>
                      <span className={`text-[9px] font-black uppercase tracking-wide ${inFolder ? 'text-violet-300' : 'text-zinc-600'}`}>{inFolder ? 'Remove' : 'Add'}</span>
                    </button>
                  );
                }
                return (
                  <button type="button" key={folder.id} onClick={() => moveSelectedToFolder(folder.id)} className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3 text-left transition hover:bg-white/[0.05] active:scale-[0.99]">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-zinc-900 text-zinc-500"><Plus className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-black text-zinc-100">{folder.name}</span>
                      <span className="mt-0.5 block truncate text-[9px] text-zinc-600">{count} title{count === 1 ? '' : 's'}</span>
                    </span>
                    <span className="text-[9px] font-black uppercase tracking-wide text-zinc-600">Add</span>
                  </button>
                );
              }) : (
                <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4 text-center text-xs text-zinc-500">Create a My List folder first.</div>
              )}
            </div>
            {folderPickerItem && myListKeys.has(mediaKey(folderPickerItem)) && (
              <div className="shrink-0 border-t border-white/[0.07] p-3 pb-[calc(.75rem+env(safe-area-inset-bottom))] sm:pb-3">
                <button type="button" onClick={() => void removeItemFromMyList(folderPickerItem)} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/20 bg-red-500/10 py-3 text-xs font-bold text-red-300 active:scale-[0.99]"><Trash2 className="h-4 w-4" />Remove from My List</button>
              </div>
            )}
          </motion.div>
        </div>,
        document.body,
      )}
      {watchDateItem && createPortal(
        <div className="fixed inset-0 z-[10040] flex items-end justify-center sm:items-center sm:p-5 font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Helvetica_Neue',sans-serif]">
          <button type="button" className="absolute inset-0 bg-black/72 backdrop-blur-md" onClick={() => closeWatchDatePicker()} aria-label="Close watch date picker" />
          <motion.div initial={{ y: 50, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} className="relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[32px] border border-white/15 bg-[#0a0a0a]/95 shadow-[0_28px_90px_rgba(0,0,0,0.8)] backdrop-blur-3xl sm:rounded-[32px]">
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-white/15 sm:hidden" />
            <div className="flex shrink-0 items-center gap-3 border-b border-white/[0.08] p-4 sm:p-5">
              <div className="h-16 w-11 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-900">
                {watchDateItem.posterPath ? <img src={`https://image.tmdb.org/t/p/w185${watchDateItem.posterPath}`} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-zinc-600"><Clapperboard className="h-4 w-4" /></div>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-black text-white">{watchDateItem.title || watchDateItem.name}</p>
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">{getMediaLabel(watchDateItem.mediaType)}{watchDateItem.releaseDate ? ` · ${watchDateItem.releaseDate.slice(0, 4)}` : ''}</p>
                {watchHistory.has(mediaKey(watchDateItem)) && (() => {
                  const dates = historyWatchedDates.get(mediaKey(watchDateItem)) || [];
                  const latest = dates[dates.length - 1];
                  return latest ? <p className="mt-1 text-[10px] text-emerald-400/80">Latest watch · {formatWatchDate(latest)}{dates.length > 1 ? ` · ${dates.length} watches` : ''}</p> : null;
                })()}
              </div>
              <button type="button" onClick={() => closeWatchDatePicker()} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-zinc-400 transition hover:text-white"><X className="h-4 w-4" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              {watchDateStep === 'menu' ? (
                <div className="space-y-2">
                  <button type="button" onClick={() => { setWatchActionMode('change'); setWatchDateStep('date-options'); }} className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.035] p-3.5 text-left transition hover:bg-white/[0.06]">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/15 bg-amber-400/10 text-amber-300"><CalendarDays className="h-4 w-4" /></span>
                    <span><span className="block text-xs font-black text-white">Change watch date</span><span className="mt-0.5 block text-[10px] text-zinc-500">Update your latest watch event</span></span>
                  </button>
                  <button type="button" onClick={() => { setWatchActionMode('rewatch'); setWatchDateStep('date-options'); }} className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.035] p-3.5 text-left transition hover:bg-white/[0.06]">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/15 bg-cyan-400/10 text-cyan-300"><RotateCcw className="h-4 w-4" /></span>
                    <span><span className="block text-xs font-black text-white">Add rewatch</span><span className="mt-0.5 block text-[10px] text-zinc-500">Keep the previous watch dates too</span></span>
                  </button>
                  <button type="button" onClick={() => void removeHistoryItem(watchDateItem)} className="flex w-full items-center gap-3 rounded-2xl border border-red-500/10 bg-red-500/[0.045] p-3.5 text-left transition hover:bg-red-500/[0.08]">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-red-500/15 bg-red-500/10 text-red-400"><Trash2 className="h-4 w-4" /></span>
                    <span><span className="block text-xs font-black text-red-300">Remove from History</span><span className="mt-0.5 block text-[10px] text-zinc-500">Delete all watch dates for this title</span></span>
                  </button>
                </div>
              ) : watchDateStep === 'date-options' ? (
                <div>
                  {watchHistory.has(mediaKey(watchDateItem)) && (
                    <button type="button" onClick={() => setWatchDateStep('menu')} className="mb-3 flex items-center gap-1 text-[10px] font-bold text-zinc-500 hover:text-white transition-colors">
                      <ChevronLeft className="h-3.5 w-3.5" />Back
                    </button>
                  )}
                  <div className="mb-4 px-1">
                    <h3 className="text-base font-black tracking-tight text-white">{watchActionMode === 'rewatch' ? 'When did you rewatch it?' : watchActionMode === 'change' ? 'Change watch date' : 'When did you watch it?'}</h3>
                    <p className="mt-1 text-[11px] font-medium text-zinc-500">Select a quick option or choose a specific date.</p>
                  </div>
                  <div className="space-y-2.5">
                    <button type="button" onClick={() => { saveWatchEvent(watchDateItem, new Date(), watchActionMode); closeWatchDatePicker(); }} className="group flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition-all hover:border-white/15 hover:bg-white/[0.06] active:scale-[0.99]">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 border border-white/5 text-zinc-400 group-hover:text-emerald-400 group-hover:border-emerald-400/20 group-hover:bg-emerald-400/10 transition-colors">
                          <Clock3 className="h-4 w-4" />
                        </span>
                        <div>
                          <span className="block text-sm font-bold text-white group-hover:text-emerald-50">Just Now</span>
                          <span className="block text-[10px] font-medium text-zinc-500">{watchActionMode === 'rewatch' ? 'Add rewatch for today' : watchActionMode === 'change' ? 'Update to today' : 'Mark as watched today'}</span>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all" />
                    </button>
                    {(() => {
                      const releaseDateObj = watchDateItem.releaseDate ? new Date(`${watchDateItem.releaseDate}T12:00:00`) : null;
                      const todayEnd = new Date();
                      todayEnd.setHours(23, 59, 59, 999);
                      const validReleaseDate = releaseDateObj && !Number.isNaN(releaseDateObj.getTime()) && releaseDateObj <= todayEnd ? releaseDateObj : null;
                      return (
                        <button type="button" disabled={!validReleaseDate} onClick={() => { if (validReleaseDate) { saveWatchEvent(watchDateItem, validReleaseDate, watchActionMode); closeWatchDatePicker(); } }} className="group flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition-all hover:border-white/15 hover:bg-white/[0.06] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-white/[0.08] disabled:hover:bg-white/[0.03]">
                          <div className="flex items-center gap-3">
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 border border-white/5 text-zinc-400 group-hover:text-amber-400 group-hover:border-amber-400/20 group-hover:bg-amber-400/10 transition-colors">
                              <Calendar className="h-4 w-4" />
                            </span>
                            <div>
                              <span className="block text-sm font-bold text-white group-hover:text-amber-50">Release Date</span>
                              <span className="block text-[10px] font-medium text-zinc-500">{validReleaseDate ? formatWatchDate(validReleaseDate) : 'Unavailable'}</span>
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-amber-400 group-hover:translate-x-0.5 transition-all" />
                        </button>
                      );
                    })()}
                    <button type="button" onClick={() => setWatchDateStep('calendar')} className="group flex w-full items-center justify-between rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.08] p-3.5 text-left transition-all hover:border-emerald-400/30 hover:bg-emerald-400/[0.12] active:scale-[0.99]">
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
                  <button type="button" onClick={() => { setWatchDateStep('date-options'); setShowPicker(false); }} className="mb-3 flex items-center gap-1 text-[10px] font-bold text-zinc-500 hover:text-white transition-colors">
                    <ChevronLeft className="h-3.5 w-3.5" />Back
                  </button>
                  <div className="relative w-full overflow-hidden rounded-[32px] border border-white/10 bg-[#0a0a0a] shadow-[0_24px_80px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.1)]">
                    <div className="pointer-events-none absolute left-1/2 top-0 h-32 w-[80%] -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[60px]" />
                    <div className="relative p-5">
                      <div className="mb-6 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setWatchDateMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 backdrop-blur-md transition-all hover:bg-white/10 hover:text-white active:scale-95"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPicker(!showPicker)}
                          className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2 transition hover:bg-white/5 active:scale-[0.98]"
                        >
                          <span className="text-lg font-black tracking-wide text-white">
                            {watchDateMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                          </span>
                          <ChevronDown className={`h-4 w-4 text-emerald-500 transition-transform duration-300 ${showPicker ? 'rotate-180' : ''}`} />
                        </button>
                        <button
                          type="button"
                          disabled={watchDateMonth.getFullYear() >= new Date().getFullYear() && watchDateMonth.getMonth() >= new Date().getMonth()}
                          onClick={() => setWatchDateMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 backdrop-blur-md transition-all hover:bg-white/10 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                      <AnimatePresence>
                        {showPicker && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setShowPicker(false)} />
                            <motion.div
                              initial={{ opacity: 0, y: -10, scale: 0.95 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -10, scale: 0.95 }}
                              transition={{ type: "spring", stiffness: 400, damping: 30 }}
                              className="absolute left-4 right-4 top-[72px] z-50 overflow-hidden rounded-3xl border border-white/10 bg-[#111]/95 shadow-[0_30px_60px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.1)] backdrop-blur-3xl"
                            >
                              <div className="p-4">
                                <div className="mb-3 flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                  {Array.from({ length: new Date().getFullYear() - 1900 + 1 }, (_, i) => new Date().getFullYear() - i).map((year) => {
                                    const isYearActive = watchDateMonth.getFullYear() === year;
                                    const isYearDisabled = year > new Date().getFullYear();
                                    return (
                                      <button
                                        key={year}
                                        type="button"
                                        disabled={isYearDisabled}
                                        onClick={() => {
                                          const safeMonth = year === new Date().getFullYear() ? Math.min(watchDateMonth.getMonth(), new Date().getMonth()) : watchDateMonth.getMonth();
                                          setWatchDateMonth(new Date(year, safeMonth, 1));
                                        }}
                                        className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition-all duration-200 
                                          ${isYearActive ? 'bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.4)]' :
                                            isYearDisabled ? 'text-zinc-700 cursor-not-allowed' : 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white'}`}
                                      >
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
                                      <button
                                        key={month}
                                        type="button"
                                        disabled={isMonthDisabled}
                                        onClick={() => {
                                          setWatchDateMonth(new Date(watchDateMonth.getFullYear(), month, 1));
                                          setShowPicker(false);
                                        }}
                                        className={`rounded-xl py-2.5 text-xs font-bold transition-all duration-200 active:scale-95 
                                          ${isMonthActive ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                                            isMonthDisabled ? 'text-zinc-700 cursor-not-allowed' : 'bg-white/[0.02] text-zinc-400 border border-transparent hover:bg-white/[0.08] hover:text-white'}`}
                                      >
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
                          <span key={`${day}-${index}`} className="py-1 text-[9px] font-bold uppercase tracking-[0.15em] text-zinc-500">
                            {day}
                          </span>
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
                            <button
                              type="button"
                              key={key}
                              disabled={future}
                              onClick={() => setWatchDateSelectedKey(key)}
                              className={`group relative mx-auto flex h-9 w-9 items-center justify-center rounded-full text-[13px] font-semibold transition-all duration-300 
                                ${selected
                                  ? 'bg-emerald-500 text-zinc-950 shadow-[0_0_20px_rgba(16,185,129,0.6)] scale-110 z-10 font-black'
                                  : outsideMonth
                                    ? 'text-zinc-600 hover:bg-white/5'
                                    : 'text-zinc-200 hover:bg-white/10 hover:scale-105'
                                } disabled:cursor-not-allowed disabled:opacity-20`}
                            >
                              {date.getDate()}
                              {isToday && !selected && (
                                <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="border-t border-white/5 bg-white/[0.01] p-4">
                      <button
                        type="button"
                        disabled={watchDateLoading}
                        onClick={() => { saveWatchEvent(watchDateItem, keyToDate(watchDateSelectedKey), watchActionMode); closeWatchDatePicker(); }}
                        className="flex w-full items-center justify-between rounded-2xl bg-zinc-900 border border-white/10 px-5 py-3.5 transition hover:bg-zinc-800 active:scale-[0.98] group disabled:opacity-50"
                      >
                        <div className="flex flex-col items-start">
                          <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-500">{watchDateLoading ? 'Updating...' : 'Selected Date'}</span>
                          <span className="text-sm font-black text-white">{formatWatchDate(keyToDate(watchDateSelectedKey))}</span>
                        </div>
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-transform group-hover:scale-110 group-active:scale-95">
                          {watchDateLoading ? <Loader2 className="h-5 w-5 stroke-[3] animate-spin" /> : <Check className="h-5 w-5 stroke-[3]" />}
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>,
        document.body,
      )}
      <AnimatePresence>{showRoulette && <Roulette source="watchlist" isOpen={showRoulette} onClose={() => setShowRoulette(false)} items={filteredAndSortedWatchlist as any} />}</AnimatePresence>
    </div>
  );
};
export default WatchlistPage;