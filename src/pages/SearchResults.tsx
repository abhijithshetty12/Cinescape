import { TMDB_API_KEY } from '../config/env.ts';
import { mediaLabel } from '../constants/terminology.ts';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, Bookmark, BookmarkMinus, BookmarkPlus, Building2, Calendar, CalendarDays, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, Clapperboard, Clock, Compass, Film, Heart, Info, Languages, ListChecks, Loader2, MoreHorizontal, Music, PenTool, Play, RefreshCw, Search, SlidersHorizontal, Sparkles, Star, Timer, Trash2, Tv, User, X } from 'lucide-react';
import { HiMagnifyingGlass, HiOutlineBuildingOffice2, HiOutlineListBullet, HiOutlineSquares2X2, HiOutlineTv, HiOutlineUser, HiOutlineUsers } from 'react-icons/hi2';
import { CaretRightIcon, ClockCounterClockwiseIcon, CompassIcon, SparkleIcon, TrendUpIcon } from '@phosphor-icons/react';
import { Filter as IconsaxFilter } from 'iconsax-react';
import { AnimatePresence, motion } from 'framer-motion';
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext.tsx';
import { db } from '../config/firebase.ts';
import Toast from '../components/Toast.tsx';
import PosterImage from '../components/PosterImage.tsx';
import EmptyState from '../components/EmptyState.tsx';
import UserAvatar from '../components/UserAvatar.tsx';
import { PublicProfileRecord, searchPublicProfiles } from '../services/socialService.ts';
import { getWatchRegion, subscribeWatchRegion } from '../services/region.ts';

interface SearchResult {
  id: number;
  title?: string;
  name?: string;
  poster_path?: string | null;
  profile_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  media_type: 'movie' | 'tv' | 'person' | string;
  vote_average?: number;
  overview?: string;
  genre_ids?: number[];
  known_for_department?: string;
  logo_path?: string | null;
  origin_country?: string[];
  popularity?: number;
  known_for?: Array<{ id?: number; title?: string; name?: string; poster_path?: string | null; media_type?: string }>;
}

interface MyListFolder {
  id: string;
  name: string;
  smartList?: boolean;
}

interface ProviderInfo {
  id: number;
  name: string;
  logoPath: string;
}

interface QuickPeekDetails {
  overview: string;
  genres: string[];
  rating: number;
  year: string;
  backdropPath?: string | null;
  providers: ProviderInfo[];
  trailerKey: string | null;
}

type TabType = 'all' | 'movies' | 'tv' | 'talents' | 'companies' | 'members';
type ViewMode = 'grid' | 'list';
type StatusFilter = 'all' | 'unwatched' | 'watchlist' | 'mylist' | 'favorites' | 'rated';
type ToastState = { message: string; tone: 'success' | 'info' | 'error' | 'delete' } | null;
type HistoryEntry = { docId: string; watchedDate?: any; watchedDates?: any[]; data: any };
type WatchEditorState = { item: SearchResult; mode: 'mark' | 'rewatch' | 'edit'; dateIndex?: number } | null;

type StoredPrefs = {
  activeTab?: TabType;
  viewMode?: ViewMode;
  statusFilter?: StatusFilter;
  statusFilters?: StatusFilter[];
  runtimeFilter?: string;
  decadeFilter?: string;
  ratingFilter?: string;
  languageFilter?: string;
  providerFilter?: string;
  moodFilter?: string;
};

type MediaMeta = { runtime: number; language: string };

type FilterOption = { value: string; label: string; hint?: string; min?: number; max?: number; genres?: number[] };

const API_KEY = TMDB_API_KEY;
const API_ROOT = 'https://api.themoviedb.org/3';
const PREF_KEY = 'cinescape_search_prefs_v3';
const RECENT_KEY = 'cinescape_recent_searches_v1';

const GENRE_MAPPING: Record<number, string> = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
  27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Sci-Fi',
  10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
  10759: 'Action & Adventure', 10762: 'Kids', 10763: 'News', 10764: 'Reality',
  10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics',
};

const EXPLORE_GENRES = [
  { id: 28, label: 'Action' },
  { id: 53, label: 'Thriller' },
  { id: 9648, label: 'Mystery' },
  { id: 878, label: 'Sci-Fi' },
  { id: 35, label: 'Comedy' },
  { id: 18, label: 'Drama' },
  { id: 27, label: 'Horror' },
  { id: 10749, label: 'Romance' },
];

const GENRE_DOTS = ['bg-orange-400', 'bg-amber-300', 'bg-rose-400', 'bg-violet-400', 'bg-sky-400', 'bg-emerald-400', 'bg-red-500', 'bg-fuchsia-400'];

const TAB_CONFIG: { key: TabType; label: string; shortLabel: string; icon: React.ElementType; accent: string }[] = [
  { key: 'all', label: 'All', shortLabel: 'All', icon: HiOutlineSquares2X2, accent: '45 93% 58%' },
  { key: 'movies', label: mediaLabel('movie', true), shortLabel: mediaLabel('movie', true), icon: Clapperboard, accent: '0 84% 60%' },
  { key: 'tv', label: mediaLabel('tv', true), shortLabel: mediaLabel('tv', true), icon: HiOutlineTv, accent: '212 100% 62%' },
  { key: 'talents', label: mediaLabel('person', true), shortLabel: mediaLabel('person', true), icon: HiOutlineUser, accent: '28 96% 58%' },
  { key: 'companies', label: 'Studios', shortLabel: 'Studios', icon: HiOutlineBuildingOffice2, accent: '270 91% 65%' },
  { key: 'members', label: 'Members', shortLabel: 'Members', icon: HiOutlineUsers, accent: '152 69% 53%' },
];

const RUNTIME_OPTIONS: FilterOption[] = [
  { value: 'any', label: 'Any length' },
  { value: 'short', label: 'Under 100 min', min: 0, max: 99 },
  { value: 'medium', label: '100–150 min', min: 100, max: 150 },
  { value: 'long', label: 'Over 150 min', min: 151, max: 400 },
];

const DECADE_OPTIONS: FilterOption[] = [
  { value: 'any', label: 'Any decade' },
  { value: '2020s', label: '2020s' },
  { value: '2010s', label: '2010s' },
  { value: '2000s', label: '2000s' },
  { value: '1990s', label: '1990s' },
  { value: '1980s', label: '1980s' },
  { value: 'older', label: 'Before 1980' },
];

const RATING_OPTIONS: FilterOption[] = [
  { value: 'any', label: 'Any rating' },
  { value: '7', label: '7.0+' },
  { value: '8', label: '8.0+' },
  { value: '8.5', label: '8.5+' },
];

const LANGUAGE_OPTIONS: FilterOption[] = [
  { value: 'any', label: 'Any language' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'ta', label: 'Tamil' },
  { value: 'te', label: 'Telugu' },
  { value: 'ml', label: 'Malayalam' },
  { value: 'ko', label: 'Korean' },
  { value: 'ja', label: 'Japanese' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
];

const PROVIDER_OPTIONS: FilterOption[] = [
  { value: 'any', label: 'Any service' },
  { value: '8', label: 'Netflix' },
  { value: '119', label: 'Prime Video' },
  { value: '337', label: 'Disney+' },
  { value: '122', label: 'JioHotstar' },
  { value: '232', label: 'ZEE5' },
  { value: '237', label: 'SonyLIV' },
  { value: '350', label: 'Apple TV+' },
  { value: '1899', label: 'Max' },
  { value: '15', label: 'Hulu' },
  { value: '531', label: 'Paramount+' },
  { value: '283', label: 'Crunchyroll' },
];

const MOOD_OPTIONS: FilterOption[] = [
  { value: 'any', label: 'Any mood' },
  { value: 'feel-good', label: 'Feel-good', genres: [35, 10751, 16, 10402] },
  { value: 'intense', label: 'Intense', genres: [53, 28, 80] },
  { value: 'mind-bending', label: 'Mind-bending', genres: [878, 9648, 14] },
  { value: 'romantic', label: 'Romantic', genres: [10749, 18] },
  { value: 'dark', label: 'Dark', genres: [27, 80, 53] },
  { value: 'epic', label: 'Epic', genres: [12, 14, 36, 10752] },
  { value: 'funny', label: 'Funny', genres: [35, 10751] },
];

const STATUS_FILTERS: { key: StatusFilter; label: string; hint: string; icon: React.ElementType; activeClass: string }[] = [
  { key: 'all', label: 'Everything', hint: 'Show every matching result', icon: Film, activeClass: 'text-amber-300' },
  { key: 'unwatched', label: 'Unwatched', hint: 'Hide titles already in history', icon: Check, activeClass: 'text-emerald-300' },
  { key: 'watchlist', label: 'Watchlist', hint: 'Only titles saved to Watchlist', icon: Bookmark, activeClass: 'text-blue-300' },
  { key: 'mylist', label: 'My List', hint: 'Only titles inside your collections', icon: ListChecks, activeClass: 'text-violet-300' },
  { key: 'favorites', label: 'Favorites', hint: 'Favorite titles and talent', icon: Heart, activeClass: 'text-rose-300' },
  { key: 'rated', label: 'Rated by you', hint: 'Only titles you have rated', icon: Star, activeClass: 'text-amber-300' },
];

const CONTAINER_VARIANTS = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.035 } },
};

const CARD_VARIANTS = {
  hidden: { opacity: 0, y: 10, scale: 0.985 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 330, damping: 28 } },
};

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 focus-visible:ring-offset-2 focus-visible:ring-offset-black';

const readPrefs = (): StoredPrefs => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PREF_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const readRecentSearches = () => {
  if (typeof window === 'undefined') return [] as string[];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === 'string').slice(0, 6) : [];
  } catch {
    return [] as string[];
  }
};

const mediaKey = (item: SearchResult) => `${item.media_type === 'tv' ? 'tv' : 'movie'}-${item.id}`;

const storedMediaKey = (data: any, fallbackId?: string) => {
  const fallbackMatch = typeof fallbackId === 'string' ? fallbackId.match(/^(movie|tv)[-_](\d+)$/i) : null;
  const rawId = data?.movieId ?? data?.mediaId ?? data?.id ?? fallbackMatch?.[2] ?? fallbackId;
  const numericId = Number(rawId);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;
  const rawType = data?.mediaType ?? data?.type ?? fallbackMatch?.[1];
  const mediaType = rawType === 'tv' ? 'tv' : 'movie';
  return `${mediaType}-${numericId}`;
};

const getTitle = (item: SearchResult) => item.title || item.name || 'Untitled';
const getDate = (item: SearchResult) => item.release_date || item.first_air_date || '';
const getYear = (item: SearchResult) => {
  const year = Number(getDate(item).slice(0, 4));
  return Number.isFinite(year) && year > 1800 ? String(year) : '';
};
const getGenres = (item: SearchResult, limit = 2) => (item.genre_ids || []).map((id) => GENRE_MAPPING[id]).filter(Boolean).slice(0, limit);

const getDepartment = (item: SearchResult) => {
  const department = (item.known_for_department || '').toLowerCase();
  if (department === 'acting') return { label: 'Acting', icon: User };
  if (department === 'directing') return { label: 'Directing', icon: Camera };
  if (department === 'writing') return { label: 'Writing', icon: PenTool };
  if (department === 'sound' || department === 'music') return { label: 'Sound', icon: Music };
  if (department === 'production') return { label: 'Production', icon: SlidersHorizontal };
  return { label: item.known_for_department || 'Talent', icon: User };
};

const getRoute = (item: SearchResult) => {
  if (item.media_type === 'company') return `/company/${item.id}`;
  if (item.media_type === 'person') return `/talent/${item.id}`;
  if (item.media_type === 'tv') return `/series/${item.id}`;
  return `/film/${item.id}`;
};

const imageUrl = (item: SearchResult, size = 'w500') => {
  const path = item.media_type === 'company'
    ? item.logo_path || item.poster_path
    : item.media_type === 'person'
      ? item.profile_path || item.poster_path
      : item.poster_path || item.backdrop_path;
  if (!path) return null;
  if (/^https?:/i.test(path)) return path;
  return `https://image.tmdb.org/t/p/${size}${path.startsWith('/') ? path : `/${path}`}`;
};

const backdropUrl = (path?: string | null, size = 'w1280') => {
  if (!path) return null;
  if (/^https?:/i.test(path)) return path;
  return `https://image.tmdb.org/t/p/${size}${path.startsWith('/') ? path : `/${path}`}`;
};

const providerLogoUrl = (path: string) => `https://image.tmdb.org/t/p/w92${path.startsWith('/') ? path : `/${path}`}`;

const valueToDate = (value: any): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value?.toDate === 'function') {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const normalizeWatchedDates = (values: any[] = [], fallback?: any) => {
  const dates = values.map(valueToDate).filter((value): value is Date => Boolean(value)).map((value) => value.toISOString());
  const fallbackDate = valueToDate(fallback);
  if (fallbackDate) dates.push(fallbackDate.toISOString());
  return [...new Set(dates)].sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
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

const formatWatchDate = (date: Date) =>
  date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

const dedupeResults = (items: SearchResult[]) => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.media_type}:${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const extractProviders = (regionData: any): ProviderInfo[] => {
  if (!regionData) return [];
  const merged = [
    ...(regionData.flatrate || []),
    ...(regionData.free || []),
    ...(regionData.ads || []),
    ...(regionData.buy || []),
    ...(regionData.rent || []),
  ];
  const seen = new Set<number>();
  const providers: ProviderInfo[] = [];
  for (const provider of merged) {
    const id = Number(provider.provider_id);
    if (!id || seen.has(id) || !provider.logo_path) continue;
    seen.add(id);
    providers.push({ id, name: provider.provider_name || 'Provider', logoPath: provider.logo_path });
    if (providers.length >= 3) break;
  }
  return providers;
};

const levenshtein = (a: string, b: string) => {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  const matrix = Array.from({ length: left.length + 1 }, () => Array(right.length + 1).fill(0));
  for (let i = 0; i <= left.length; i += 1) matrix[i][0] = i;
  for (let j = 0; j <= right.length; j += 1) matrix[0][j] = j;
  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
    }
  }
  return matrix[left.length][right.length];
};

type ThemeTokens = { accent: string; accent2: string };

const FALLBACK_THEME: ThemeTokens = { accent: '26 92% 62%', accent2: '348 76% 56%' };

const themeFromSeed = (seed: string): ThemeTokens => {
  const clean = seed.trim().toLowerCase();
  if (!clean || clean === 'discover') return FALLBACK_THEME;
  let hash = 0;
  for (let index = 0; index < clean.length; index += 1) hash = (hash * 31 + clean.charCodeAt(index)) % 360;
  const hue = (hash + 18) % 360;
  return { accent: `${hue} 74% 64%`, accent2: `${(hue + 34) % 360} 68% 56%` };
};

const rgbToHsl = (red: number, green: number, blue: number) => {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const light = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: light };
  const delta = max - min;
  const saturation = light > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue = 0;
  if (max === red) hue = (green - blue) / delta + (green < blue ? 6 : 0);
  else if (max === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;
  return { h: hue * 60, s: saturation, l: light };
};

const themeFromImage = (src: string) => new Promise<ThemeTokens | null>((resolve) => {
  if (!src || typeof document === 'undefined') {
    resolve(null);
    return;
  }
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.decoding = 'async';
  image.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 40;
      canvas.height = 24;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) {
        resolve(null);
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let weight = 0;
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let index = 0; index < data.length; index += 4) {
        const r = data[index] / 255;
        const g = data[index + 1] / 255;
        const b = data[index + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const light = (max + min) / 2;
        if (light < 0.08 || light > 0.94) continue;
        const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * light - 1));
        const score = (0.25 + saturation) * (1 - Math.abs(light - 0.5));
        weight += score;
        red += r * score;
        green += g * score;
        blue += b * score;
      }
      if (!weight) {
        resolve(null);
        return;
      }
      const { h, s, l } = rgbToHsl(red / weight, green / weight, blue / weight);
      const hue = Math.round(((h % 360) + 360) % 360);
      const saturation = Math.round(Math.min(0.86, Math.max(0.58, s)) * 100);
      const lightness = Math.round(Math.min(0.64, Math.max(0.54, l)) * 100);
      resolve({
        accent: `${hue} ${saturation}% ${lightness}%`,
        accent2: `${(hue + 32) % 360} ${Math.max(48, saturation - 16)}% ${Math.max(44, lightness - 12)}%`,
      });
    } catch {
      resolve(null);
    }
  };
  image.onerror = () => resolve(null);
  image.src = src;
});

const ResultImage = ({ item, className = '' }: { item: SearchResult; className?: string }) => (
  <PosterImage
    src={imageUrl(item, 'w500')}
    size="w500"
    alt={getTitle(item)}
    fallbackLabel="No image"
    className={className}
    imageClassName="transition-transform duration-[900ms] ease-smooth group-hover:scale-[1.06]"
  />
);

const MediaTypeBadge = ({ type }: { type: string }) => (
  <span
    aria-label={type === 'tv' ? 'Series' : 'Film'}
    className="pointer-events-none inline-flex items-center justify-center rounded-lg border border-white/10 bg-black/70 p-1.5 shadow-lg backdrop-blur-md"
  >
    {type === 'tv' ? <Tv className="h-3 w-3 text-cyan-300" /> : <Clapperboard className="h-3 w-3 text-red-500" />}
  </span>
);

const TmdbRatingBadge = ({ rating }: { rating?: number }) => {
  if (!rating || rating <= 0) return null;
  return (
    <span
      aria-label={`TMDB rating ${rating.toFixed(1)}`}
      className="pointer-events-none inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/70 px-2 py-1 text-[10px] font-black tabular-nums text-white shadow-lg backdrop-blur-md"
    >
      <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
      {rating.toFixed(1)}
    </span>
  );
};

const UserRatingBadge = ({ rating }: { rating?: number }) => {
  if (rating === undefined || !Number.isFinite(rating)) return null;
  return (
    <span
      title={`Your rating: ${rating.toFixed(1)}`}
      aria-label={`Your rating ${rating.toFixed(1)}`}
      className="pointer-events-none flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-black bg-gradient-to-b from-amber-400 to-orange-700 px-1.5 text-[9px] font-black leading-none tabular-nums text-white shadow-[0_2px_7px_rgba(245,158,11,0.3)]"
    >
      {rating.toFixed(1)}
    </span>
  );
};

const MiniStatusCluster = ({ favorite, watched, inMyList, inWatchlist }: { favorite: boolean; watched: boolean; inMyList: boolean; inWatchlist: boolean }) => {
  if (!favorite && !watched && !inMyList && !inWatchlist) return null;
  return (
    <div aria-label="Library status" className="flex items-center -space-x-1.5">
      {favorite && (
        <span className="relative z-[5] flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-black bg-gradient-to-br from-red-500 to-red-600 text-white shadow-[0_2px_8px_rgba(239,68,68,0.34),inset_0_1px_1px_rgba(255,255,255,0.3)]" title="Favorite" aria-label="Favorite">
          <Heart className="h-2.5 w-2.5 fill-current stroke-[2.6]" />
        </span>
      )}
      {inMyList && (
        <span className="relative z-[4] flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-black bg-gradient-to-br from-fuchsia-500 to-violet-700 text-white shadow-[0_2px_8px_rgba(168,85,247,0.3),inset_0_1px_1px_rgba(255,255,255,0.3)]" title="In My List" aria-label="In My List">
          <ListChecks className="h-2.5 w-2.5 stroke-[2.8]" />
        </span>
      )}
      {inWatchlist && (
        <span className="relative z-[3] flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-black bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-[0_2px_8px_rgba(59,130,246,0.3),inset_0_1px_1px_rgba(255,255,255,0.3)]" title="In Watchlist" aria-label="In Watchlist">
          <Bookmark className="h-2.5 w-2.5 fill-current stroke-[2.5]" />
        </span>
      )}
      {watched && (
        <span className="relative z-[2] flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-black bg-gradient-to-br from-emerald-400 to-emerald-600 text-white shadow-[0_2px_8px_rgba(16,185,129,0.3),inset_0_1px_1px_rgba(255,255,255,0.3)]" title="Watched" aria-label="Watched">
          <Check className="h-2.5 w-2.5 stroke-[3.4]" />
        </span>
      )}
    </div>
  );
};

const ProviderStrip = ({ providers, compact = false }: { providers: ProviderInfo[]; compact?: boolean }) => {
  if (!providers.length) return null;
  return (
    <div
      aria-label="Streaming providers"
      className={`flex items-center ${compact ? 'gap-1' : 'gap-1.5'} transition-opacity duration-300 ease-smooth lg:opacity-60 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100`}
    >
      {providers.slice(0, 3).map((provider) => (
        <img
          key={provider.id}
          src={providerLogoUrl(provider.logoPath)}
          alt={provider.name}
          title={provider.name}
          loading="lazy"
          className={`${compact ? 'h-6 w-6 rounded-lg' : 'h-7 w-7 rounded-lg'} border border-white/[0.1] bg-zinc-900 object-cover shadow-sm`}
        />
      ))}
    </div>
  );
};

const FilterPills = ({ label, icon, options, value, onChange }: { label: string; icon: React.ReactNode; options: FilterOption[]; value: string; onChange: (value: string) => void }) => (
  <div>
    <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[.12em] text-white/45">{icon}{label}</p>
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={`min-h-10 rounded-full border px-3.5 text-[12px] font-medium transition duration-300 ease-smooth active:scale-[0.97] ${active ? 'border-transparent bg-[hsl(var(--accent))] text-black shadow-[0_6px_20px_-6px_hsl(var(--accent)/0.6)]' : 'border-white/[0.08] bg-white/[0.035] text-white/60 hover:border-white/[0.18] hover:text-white'}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  </div>
);

const SkeletonResults = ({ viewMode, activeTab }: { viewMode: ViewMode; activeTab: TabType }) => {
  const grid = activeTab === 'talents' || activeTab === 'all' || viewMode === 'grid';
  const shimmer = 'media-skeleton';
  return (
    <div role="status" aria-live="polite" aria-label="Loading search results" aria-busy="true" className="space-y-6">
      <div className="flex items-center gap-3 px-1">
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-[hsl(var(--accent))]">
          <SparkleIcon size={20} weight="duotone" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-white/80">Finding your next watch</p>
          <p className="mt-0.5 text-[12px] text-white/40">Matching titles, talent and studios</p>
        </div>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} style={{ animationDelay: `${i * 180}ms` }} className="h-1.5 w-1.5 animate-pulse rounded-full bg-[hsl(var(--accent))] motion-reduce:animate-none" />
          ))}
        </div>
      </div>
      {grid ? (
        <div className={activeTab === 'all' ? 'flex gap-3 overflow-hidden sm:gap-4' : 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5'}>
          {Array.from({ length: activeTab === 'all' ? 5 : 8 }).map((_, index) => (
            <div key={index} style={{ animationDelay: `${index * 65}ms` }} className={`min-w-0 rounded-[24px] border border-white/[0.07] bg-white/[0.025] p-2 ${activeTab === 'all' ? 'w-[43vw] max-w-[195px] shrink-0 sm:w-[190px]' : ''}`}>
              <div className={`relative aspect-[2/3] rounded-[18px] ${shimmer}`}>
                <div className="absolute left-2 top-2 h-7 w-7 rounded-full border border-white/[0.06] bg-black/15" />
                <div className="absolute right-2 top-2 h-7 w-14 rounded-full border border-white/[0.06] bg-black/15" />
              </div>
              <div className="space-y-2.5 px-1.5 pb-1.5 pt-3.5">
                <div className={`h-3 w-4/5 rounded-full ${shimmer}`} />
                <div className={`h-2.5 w-2/5 rounded-full ${shimmer}`} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex min-h-[108px] items-center gap-3 rounded-[24px] border border-white/[0.07] bg-white/[0.025] p-2.5">
              <div className={`h-[92px] w-[64px] shrink-0 rounded-[14px] ${shimmer}`} />
              <div className="min-w-0 flex-1 space-y-3">
                <div className={`h-3 w-3/5 rounded-full ${shimmer}`} />
                <div className={`h-2.5 w-2/5 rounded-full ${shimmer}`} />
                <div className={`h-2.5 w-4/5 rounded-full ${shimmer}`} />
              </div>
            </div>
          ))}
        </div>
      )}
      <span className="sr-only">Loading results</span>
    </div>
  );
};

const SearchResults = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('query') || '';
  const [searchDraft, setSearchDraft] = useState(query);
  const genreParam = searchParams.get('genre') || '';
  const genreLabel = searchParams.get('genreLabel') || '';
  const searchContext = query || genreLabel;
  const initialPrefs = useMemo(() => readPrefs(), []);

  const [results, setResults] = useState<SearchResult[]>([]);
  const [memberResults, setMemberResults] = useState<PublicProfileRecord[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<TabType>(initialPrefs.activeTab || 'all');
  const [viewMode, setViewMode] = useState<ViewMode>(initialPrefs.viewMode || 'grid');
  const [statusFilters, setStatusFilters] = useState<StatusFilter[]>(() => {
    const stored = Array.isArray(initialPrefs.statusFilters)
      ? initialPrefs.statusFilters.filter((filter): filter is StatusFilter => STATUS_FILTERS.some((entry) => entry.key === filter) && filter !== 'all')
      : [];
    if (stored.length) return [...new Set(stored)];
    return initialPrefs.statusFilter && initialPrefs.statusFilter !== 'all' ? [initialPrefs.statusFilter] : [];
  });
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [companyResults, setCompanyResults] = useState<SearchResult[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);
  const [watchRegion, setWatchRegion] = useState(() => getWatchRegion());
  const [runtimeFilter, setRuntimeFilter] = useState(initialPrefs.runtimeFilter || 'any');
  const [decadeFilter, setDecadeFilter] = useState(initialPrefs.decadeFilter || 'any');
  const [ratingFilter, setRatingFilter] = useState(initialPrefs.ratingFilter || 'any');
  const [languageFilter, setLanguageFilter] = useState(initialPrefs.languageFilter || 'any');
  const [providerFilter, setProviderFilter] = useState(initialPrefs.providerFilter || 'any');
  const [moodFilter, setMoodFilter] = useState(initialPrefs.moodFilter || 'any');
  const [mediaMeta, setMediaMeta] = useState(() => new Map<string, MediaMeta>());
  const [smartName, setSmartName] = useState('');
  const [savingSmart, setSavingSmart] = useState(false);
  const discoverFilterCount = [runtimeFilter, decadeFilter, ratingFilter, languageFilter, providerFilter, moodFilter].filter((value) => value !== 'any').length;
  const hasDiscoverFilters = discoverFilterCount > 0;
  const hasBrowseContext = Boolean(query.trim() || genreParam || hasDiscoverFilters);

  useEffect(() => subscribeWatchRegion(setWatchRegion), []);

  useEffect(() => {
    setProviders(new Map());
    setMediaMeta(new Map());
    providerFetchedRef.current = new Set();
  }, [watchRegion]);

  useEffect(() => {
    setSearchDraft(query);
  }, [query]);

  useEffect(() => {
    const category = searchParams.get('category');
    if (category === 'members') setActiveTab('members');
  }, [searchParams]);

  useEffect(() => {
    const term = query.trim();
    if (!user?.uid || term.replace(/^@/, '').length < 2) {
      setMemberResults([]);
      setMembersError('');
      setMembersLoading(false);
      return;
    }
    let active = true;
    setMembersLoading(true);
    setMembersError('');
    const timer = window.setTimeout(() => {
      void searchPublicProfiles(term, user.uid).then((profiles) => {
        if (active) setMemberResults(profiles);
      }).catch(() => {
        if (active) {
          setMemberResults([]);
          setMembersError('Member search is unavailable right now. Please try again.');
        }
      }).finally(() => {
        if (active) setMembersLoading(false);
      });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, user?.uid]);

  const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches());
  const [trendingItems, setTrendingItems] = useState<SearchResult[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(false);
  const [theme, setTheme] = useState<ThemeTokens>(() => themeFromSeed(query || genreLabel || 'discover'));
  const themePath = useMemo(() => {
    const pool = results.length ? results : (!hasBrowseContext ? trendingItems : []);
    const source = pool.find((entry) => (entry.media_type === 'movie' || entry.media_type === 'tv') && entry.backdrop_path);
    return source?.backdrop_path || '';
  }, [results, trendingItems, hasBrowseContext]);

  useEffect(() => {
    let cancelled = false;
    setTheme(themeFromSeed(query.trim() || genreLabel || 'discover'));
    const art = themePath ? backdropUrl(themePath, 'w342') : null;
    if (!art) return undefined;
    void themeFromImage(art).then((next) => {
      if (!cancelled && next) setTheme(next);
    });
    return () => { cancelled = true; };
  }, [query, genreLabel, themePath]);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent', theme.accent);
    root.style.setProperty('--accent-2', theme.accent2);
    return () => {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-2');
    };
  }, [theme]);

  const [providers, setProviders] = useState(() => new Map<string, ProviderInfo[]>());
  const [quickPeekItem, setQuickPeekItem] = useState<SearchResult | null>(null);
  const [quickPeekDetails, setQuickPeekDetails] = useState<QuickPeekDetails | null>(null);
  const [quickPeekLoading, setQuickPeekLoading] = useState(false);
  const [showQuickPeekTrailer, setShowQuickPeekTrailer] = useState(false);

  const [watchlistKeys, setWatchlistKeys] = useState(() => new Set<string>());
  const [watchlistDocIds, setWatchlistDocIds] = useState(() => new Map<string, string>());
  const [historyKeys, setHistoryKeys] = useState(() => new Set<string>());
  const [historyEntries, setHistoryEntries] = useState(() => new Map<string, HistoryEntry>());
  const [favoriteKeys, setFavoriteKeys] = useState(() => new Set<string>());
  const [favoriteDocIds, setFavoriteDocIds] = useState(() => new Map<string, string>());
  const [favoriteTalentIds, setFavoriteTalentIds] = useState(() => new Set<string>());
  const [favoriteTalentDocIds, setFavoriteTalentDocIds] = useState(() => new Map<string, string>());
  const [userRatings, setUserRatings] = useState(() => new Map<string, number>());
  const [myListKeys, setMyListKeys] = useState(() => new Set<string>());
  const [myListFolders, setMyListFolders] = useState<MyListFolder[]>([]);
  const [myListFolderKeys, setMyListFolderKeys] = useState(() => new Map<string, Set<string>>());

  const [actionItem, setActionItem] = useState<SearchResult | null>(null);
  const [folderPickerItem, setFolderPickerItem] = useState<SearchResult | null>(null);
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toastState, setToastState] = useState<ToastState>(null);

  const [watchEditor, setWatchEditor] = useState<WatchEditorState>(null);
  const [watchDateStep, setWatchDateStep] = useState<'root' | 'calendar'>('root');
  const [watchDateMonth, setWatchDateMonth] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [watchDateSelectedKey, setWatchDateSelectedKey] = useState(() => dateKey(new Date()));
  const [showMonthYearPicker, setShowMonthYearPicker] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const providerFetchedRef = useRef(new Set<string>());
  const actionMenuOpenedAtRef = useRef(0);

  const haptic = useCallback((duration = 8) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(duration);
  }, []);

  const flash = useCallback((message: string, tone: 'success' | 'info' | 'error' | 'delete' = 'success') => {
    setToastState({ message, tone });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefs: StoredPrefs = { activeTab, viewMode, statusFilters, runtimeFilter, decadeFilter, ratingFilter, languageFilter, providerFilter, moodFilter };
    window.localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
  }, [activeTab, viewMode, statusFilters, runtimeFilter, decadeFilter, ratingFilter, languageFilter, providerFilter, moodFilter]);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setCompanyResults([]);
      setCompaniesLoading(false);
      return;
    }
    let active = true;
    setCompaniesLoading(true);
    const timer = window.setTimeout(() => {
      fetch(`${API_ROOT}/search/company?api_key=${API_KEY}&query=${encodeURIComponent(term)}&page=1`)
        .then((response) => response.ok ? response.json() : { results: [] })
        .then((data) => {
          if (!active) return;
          const companies: SearchResult[] = (data.results || []).slice(0, 12).map((item: any) => ({ ...item, media_type: 'company' }));
          setCompanyResults(companies);
        })
        .catch(() => { if (active) setCompanyResults([]); })
        .finally(() => { if (active) setCompaniesLoading(false); });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  const rememberSearch = useCallback((value: string) => {
    const clean = value.trim();
    if (!clean) return;
    setRecentSearches((current) => {
      const next = [clean, ...current.filter((entry) => entry.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
      if (typeof window !== 'undefined') window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
    if (typeof window !== 'undefined') window.localStorage.removeItem(RECENT_KEY);
  }, []);

  const performSearch = useCallback((value: string) => {
    const clean = value.trim();
    if (!clean) return;
    rememberSearch(clean);
    const keepMemberSearch = activeTab === 'members';
    if (!keepMemberSearch) setActiveTab('all');
    setSearchParams({ query: clean, ...(keepMemberSearch ? { category: 'members' } : {}) });
  }, [activeTab, rememberSearch, setSearchParams]);

  const fetchPage = useCallback(async (pageNumber: number, append: boolean) => {
    if (!query.trim() && !genreParam && !hasDiscoverFilters) {
      setResults([]);
      setPage(1);
      setTotalPages(1);
      return;
    }
    if (append) setLoadingMore(true);
    else {
      setLoading(true);
      setError('');
    }
    try {
      let nextResults: SearchResult[] = [];
      let nextTotalPages = 1;
      if (query.trim()) {
        const response = await fetch(
          `${API_ROOT}/search/multi?api_key=${API_KEY}&query=${encodeURIComponent(query)}&include_adult=false&language=en-US&page=${pageNumber}`,
        );
        if (!response.ok) throw new Error('Network failure');
        const data = await response.json();
        nextResults = Array.isArray(data.results)
          ? data.results.filter((item: SearchResult) => ['movie', 'tv', 'person'].includes(item.media_type))
          : [];
        nextTotalPages = Math.min(Number(data.total_pages) || 1, 500);
      } else {
        const runtimeOption = RUNTIME_OPTIONS.find((option) => option.value === runtimeFilter);
        const moodOption = MOOD_OPTIONS.find((option) => option.value === moodFilter);
        const buildDiscoverParams = (kind: 'movie' | 'tv') => {
          const params = new URLSearchParams({
            api_key: API_KEY,
            language: 'en-US',
            include_adult: 'false',
            sort_by: 'popularity.desc',
            page: String(pageNumber),
            'vote_count.gte': ratingFilter === 'any' ? '30' : '80',
          });
          if (genreParam) params.set('with_genres', genreParam);
          else if (moodOption?.genres?.length) params.set('with_genres', moodOption.genres.join('|'));
          if (runtimeOption?.max !== undefined) {
            params.set('with_runtime.gte', String(runtimeOption.min ?? 0));
            params.set('with_runtime.lte', String(runtimeOption.max));
          }
          if (decadeFilter !== 'any') {
            const datePrefix = kind === 'movie' ? 'primary_release_date' : 'first_air_date';
            const ranges: Record<string, [number, number]> = {
              '2020s': [2020, 2029],
              '2010s': [2010, 2019],
              '2000s': [2000, 2009],
              '1990s': [1990, 1999],
              '1980s': [1980, 1989],
              older: [1900, 1979],
            };
            const range = ranges[decadeFilter];
            if (range) {
              params.set(`${datePrefix}.gte`, `${range[0]}-01-01`);
              params.set(`${datePrefix}.lte`, `${range[1]}-12-31`);
            }
          }
          if (ratingFilter !== 'any') params.set('vote_average.gte', ratingFilter);
          if (languageFilter !== 'any') params.set('with_original_language', languageFilter);
          if (providerFilter !== 'any') {
            params.set('with_watch_providers', providerFilter);
            params.set('watch_region', watchRegion);
          }
          return params;
        };
        const [movieResponse, tvResponse] = await Promise.all([
          fetch(`${API_ROOT}/discover/movie?${buildDiscoverParams('movie').toString()}`),
          fetch(`${API_ROOT}/discover/tv?${buildDiscoverParams('tv').toString()}`),
        ]);
        if (!movieResponse.ok || !tvResponse.ok) throw new Error('Network failure');
        const [movieData, tvData] = await Promise.all([movieResponse.json(), tvResponse.json()]);
        nextResults = [
          ...(movieData.results || []).map((item: SearchResult) => ({ ...item, media_type: 'movie' })),
          ...(tvData.results || []).map((item: SearchResult) => ({ ...item, media_type: 'tv' })),
        ];
        nextTotalPages = Math.min(Math.max(Number(movieData.total_pages) || 1, Number(tvData.total_pages) || 1), 500);
      }
      setResults((current) => dedupeResults(append ? [...current, ...nextResults] : nextResults));
      setPage(pageNumber);
      setTotalPages(nextTotalPages);
    } catch {
      if (!append) setResults([]);
      setError('Could not load search results. Check your connection and try again.');
    } finally {
      if (append) setLoadingMore(false);
      else setLoading(false);
    }
  }, [genreParam, query, runtimeFilter, decadeFilter, ratingFilter, languageFilter, providerFilter, moodFilter, watchRegion, hasDiscoverFilters]);

  useEffect(() => {
    setResults([]);
    setPage(1);
    setTotalPages(1);
    if (hasBrowseContext) void fetchPage(1, false);
  }, [query, genreParam, hasBrowseContext, fetchPage]);

  useEffect(() => {
    if (hasBrowseContext) return;
    let cancelled = false;
    setTrendingLoading(true);
    fetch(`https://api.themoviedb.org/3/trending/all/week?api_key=${API_KEY}&language=en-US`)
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => {
        if (cancelled) return;
        const items = (data.results || []).filter((item: SearchResult) => ['movie', 'tv', 'person'].includes(item.media_type)).slice(0, 10);
        setTrendingItems(items);
      })
      .catch(() => { if (!cancelled) setTrendingItems([]); })
      .finally(() => { if (!cancelled) setTrendingLoading(false); });
    return () => { cancelled = true; };
  }, [query, genreParam, hasBrowseContext]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || page >= totalPages || loading || loadingMore || !hasBrowseContext) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) void fetchPage(page + 1, true);
    }, { rootMargin: '700px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [page, totalPages, loading, loadingMore, hasBrowseContext, fetchPage]);

  useEffect(() => {
    if (!results.length) return;
    let cancelled = false;
    const cacheKey = (item: SearchResult) => `${watchRegion}|${mediaKey(item)}`;
    const pending = results.filter((item) => item.media_type !== 'person' && !providerFetchedRef.current.has(cacheKey(item)));
    pending.forEach((item) => providerFetchedRef.current.add(cacheKey(item)));
    if (!pending.length) return;
    const run = async () => {
      for (let index = 0; index < pending.length; index += 6) {
        const batch = pending.slice(index, index + 6);
        const resolved = await Promise.all(batch.map(async (item) => {
          const type = item.media_type === 'tv' ? 'tv' : 'movie';
          try {
            const response = await fetch(`${API_ROOT}/${type}/${item.id}?api_key=${API_KEY}&language=en-US&append_to_response=watch/providers`);
            if (!response.ok) return null;
            const data = await response.json();
            const regionData = data?.['watch/providers']?.results?.[watchRegion];
            const runtime = type === 'movie'
              ? Number(data?.runtime) || 0
              : Number(data?.episode_run_time?.[0] || data?.last_episode_to_air?.runtime) || 0;
            return {
              key: mediaKey(item),
              providers: extractProviders(regionData),
              runtime,
              language: String(data?.original_language || ''),
            };
          } catch {
            return null;
          }
        }));
        if (cancelled) return;
        const valid = resolved.filter((entry): entry is { key: string; providers: ProviderInfo[]; runtime: number; language: string } => Boolean(entry));
        if (!valid.length) continue;
        setProviders((current) => {
          const next = new Map(current);
          valid.forEach((entry) => next.set(entry.key, entry.providers));
          return next;
        });
        setMediaMeta((current) => {
          const next = new Map(current);
          valid.forEach((entry) => next.set(entry.key, { runtime: entry.runtime, language: entry.language }));
          return next;
        });
      }
    };
    void run();
    return () => { cancelled = true; };
  }, [results, watchRegion]);

  useEffect(() => {
    if (!user?.uid) {
      setWatchlistKeys(new Set());
      setWatchlistDocIds(new Map());
      return;
    }
    return onSnapshot(collection(db, `users/${user.uid}/watchlist`), (snapshot) => {
      const keys = new Set<string>();
      const ids = new Map<string, string>();
      snapshot.docs.forEach((entry) => {
        const key = storedMediaKey(entry.data(), entry.id);
        if (key) {
          keys.add(key);
          ids.set(key, entry.id);
        }
      });
      setWatchlistKeys(keys);
      setWatchlistDocIds(ids);
    });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setHistoryKeys(new Set());
      setHistoryEntries(new Map());
      return;
    }
    return onSnapshot(collection(db, `users/${user.uid}/history`), (snapshot) => {
      const keys = new Set<string>();
      const entries = new Map<string, HistoryEntry>();
      snapshot.docs.forEach((entry) => {
        const data = entry.data();
        const key = storedMediaKey(data, entry.id);
        if (key) {
          keys.add(key);
          entries.set(key, { docId: entry.id, watchedDate: data.watchedDate, watchedDates: data.watchedDates, data });
        }
      });
      setHistoryKeys(keys);
      setHistoryEntries(entries);
    });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setFavoriteKeys(new Set());
      setFavoriteDocIds(new Map());
      return;
    }
    return onSnapshot(collection(db, `users/${user.uid}/favouriteMedia`), (snapshot) => {
      const keys = new Set<string>();
      const ids = new Map<string, string>();
      snapshot.docs.forEach((entry) => {
        const key = storedMediaKey(entry.data(), entry.id);
        if (key) {
          keys.add(key);
          ids.set(key, entry.id);
        }
      });
      setFavoriteKeys(keys);
      setFavoriteDocIds(ids);
    });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setFavoriteTalentIds(new Set());
      setFavoriteTalentDocIds(new Map());
      return;
    }
    return onSnapshot(collection(db, `users/${user.uid}/favouriteTalents`), (snapshot) => {
      const ids = new Set<string>();
      const docIds = new Map<string, string>();
      snapshot.docs.forEach((entry) => {
        const data = entry.data();
        const rawId = data.talentId ?? data.id ?? entry.id.replace(/^talent-/, '');
        if (rawId !== undefined && rawId !== null && String(rawId)) {
          ids.add(String(rawId));
          docIds.set(String(rawId), entry.id);
        }
      });
      setFavoriteTalentIds(ids);
      setFavoriteTalentDocIds(docIds);
    }, () => {
      setFavoriteTalentIds(new Set());
      setFavoriteTalentDocIds(new Map());
    });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setUserRatings(new Map());
      return;
    }
    return onSnapshot(collection(db, `users/${user.uid}/ratings`), (snapshot) => {
      const ratings = new Map<string, number>();
      snapshot.docs.forEach((entry) => {
        const data = entry.data();
        const key = storedMediaKey(data, entry.id);
        const rating = Number(data.rating);
        if (key && Number.isFinite(rating)) ratings.set(key, rating);
      });
      setUserRatings(ratings);
    });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setMyListKeys(new Set());
      setMyListFolders([]);
      setMyListFolderKeys(new Map());
      return;
    }

    const legacyKeys = new Map<string, Set<string>>();
    const nestedKeys = new Map<string, Set<string>>();
    const folderMeta = new Map<string, MyListFolder>();
    const nestedUnsubs = new Map<string, () => void>();

    const emitMembership = () => {
      const allKeys = new Set<string>();
      const byFolder = new Map<string, Set<string>>();
      folderMeta.forEach((_, folderId) => {
        const combined = new Set<string>([
          ...(legacyKeys.get(folderId) || []),
          ...(nestedKeys.get(folderId) || []),
        ]);
        combined.forEach((key) => allKeys.add(key));
        byFolder.set(folderId, combined);
      });
      setMyListKeys(allKeys);
      setMyListFolderKeys(byFolder);
      setMyListFolders([...folderMeta.values()]);
    };

    const unsubscribeRoot = onSnapshot(collection(db, `users/${user.uid}/customWatchlists`), (snapshot) => {
      const liveIds = new Set<string>();
      snapshot.docs.forEach((folderDoc) => {
        const folderId = folderDoc.id;
        const data = folderDoc.data();
        liveIds.add(folderId);
        folderMeta.set(folderId, {
          id: folderId,
          name: data.name || data.title || data.listName || 'Untitled List',
          smartList: Boolean(data.smartList),
        });
        const legacy = new Set<string>();
        if (Array.isArray(data.items)) {
          data.items.forEach((item: any) => {
            const key = storedMediaKey(item);
            if (key) legacy.add(key);
          });
        }
        legacyKeys.set(folderId, legacy);
        if (!nestedUnsubs.has(folderId)) {
          const unsubscribe = onSnapshot(collection(db, `users/${user.uid}/customWatchlists/${folderId}/items`), (itemsSnapshot) => {
            const keys = new Set<string>();
            itemsSnapshot.docs.forEach((entry) => {
              const key = storedMediaKey(entry.data(), entry.id);
              if (key) keys.add(key);
            });
            nestedKeys.set(folderId, keys);
            emitMembership();
          });
          nestedUnsubs.set(folderId, unsubscribe);
        }
      });
      [...nestedUnsubs.entries()].forEach(([folderId, unsubscribe]) => {
        if (!liveIds.has(folderId)) {
          unsubscribe();
          nestedUnsubs.delete(folderId);
          nestedKeys.delete(folderId);
          legacyKeys.delete(folderId);
          folderMeta.delete(folderId);
        }
      });
      emitMembership();
    });

    return () => {
      unsubscribeRoot();
      nestedUnsubs.forEach((unsubscribe) => unsubscribe());
    };
  }, [user?.uid]);

  const passesStatusFilter = useCallback((item: SearchResult) => {
    if (!statusFilters.length) return true;

    if (item.media_type === 'person') {
      if (activeTab === 'talents') {
        const talentFilters = statusFilters.filter((filter) => filter === 'favorites');
        return talentFilters.length ? favoriteTalentIds.has(String(item.id)) : true;
      }
      return statusFilters.every((filter) => filter === 'favorites' && favoriteTalentIds.has(String(item.id)));
    }

    const key = mediaKey(item);
    return statusFilters.every((filter) => {
      if (filter === 'all') return true;
      if (filter === 'unwatched') return !historyKeys.has(key);
      if (filter === 'watchlist') return watchlistKeys.has(key);
      if (filter === 'mylist') return myListKeys.has(key);
      if (filter === 'favorites') return favoriteKeys.has(key);
      if (filter === 'rated') return userRatings.has(key);
      return true;
    });
  }, [statusFilters, activeTab, favoriteTalentIds, historyKeys, watchlistKeys, myListKeys, favoriteKeys, userRatings]);

  const passesDiscoverFilters = useCallback((item: SearchResult) => {
    if (item.media_type === 'person' || item.media_type === 'company') return true;
    const year = Number(getYear(item));
    if (decadeFilter !== 'any') {
      if (!year) return false;
      if (decadeFilter === 'older') {
        if (year >= 1980) return false;
      } else {
        const start = Number(decadeFilter.slice(0, 4));
        if (!Number.isFinite(start) || year < start || year > start + 9) return false;
      }
    }
    if (ratingFilter !== 'any' && Number(item.vote_average || 0) < Number(ratingFilter)) return false;
    if (moodFilter !== 'any') {
      const mood = MOOD_OPTIONS.find((option) => option.value === moodFilter);
      if (mood?.genres?.length && !(item.genre_ids || []).some((id) => mood.genres!.includes(id))) return false;
    }
    const key = mediaKey(item);
    const meta = mediaMeta.get(key);
    if (runtimeFilter !== 'any') {
      const option = RUNTIME_OPTIONS.find((entry) => entry.value === runtimeFilter);
      if (!meta?.runtime || !option) return false;
      if (meta.runtime < (option.min ?? 0) || meta.runtime > (option.max ?? 10000)) return false;
    }
    if (languageFilter !== 'any' && meta?.language !== languageFilter) return false;
    if (providerFilter !== 'any') {
      const list = providers.get(key) || [];
      if (!list.some((provider) => String(provider.id) === providerFilter)) return false;
    }
    return true;
  }, [decadeFilter, ratingFilter, moodFilter, runtimeFilter, languageFilter, providerFilter, mediaMeta, providers]);

  const { movies, tvShows, talents } = useMemo(() => ({
    movies: results.filter((item) => item.media_type === 'movie' && passesStatusFilter(item) && passesDiscoverFilters(item)),
    tvShows: results.filter((item) => item.media_type === 'tv' && passesStatusFilter(item) && passesDiscoverFilters(item)),
    talents: results.filter((item) => item.media_type === 'person' && passesStatusFilter(item)),
  }), [results, passesStatusFilter, passesDiscoverFilters]);

  const tabCounts = useMemo(() => ({
    all: movies.length + tvShows.length + talents.length + (query.trim().length >= 2 ? companyResults.length : 0),
    movies: movies.length,
    tv: tvShows.length,
    talents: talents.length,
    companies: companyResults.length,
    members: memberResults.length,
  }), [movies.length, tvShows.length, talents.length, companyResults.length, memberResults.length, query]);

  const filteredResults = useMemo(() => {
    if (activeTab === 'movies') return movies;
    if (activeTab === 'tv') return tvShows;
    if (activeTab === 'talents') return talents;
    if (activeTab === 'companies' || activeTab === 'members') return [];
    return [...movies, ...tvShows, ...talents];
  }, [activeTab, movies, tvShows, talents]);

  useEffect(() => {
    if ((activeTab === 'talents' || activeTab === 'companies' || activeTab === 'members' || activeTab === 'all') && viewMode === 'list') setViewMode('grid');
  }, [activeTab, viewMode]);

  const suggestedCorrection = useMemo(() => {
    if (!query || results.length) return '';
    const candidates = [...recentSearches, ...trendingItems.map(getTitle)]
      .filter((value, index, array) => value && array.findIndex((entry) => entry.toLowerCase() === value.toLowerCase()) === index);
    let best = '';
    let bestDistance = Infinity;
    for (const candidate of candidates) {
      const distance = levenshtein(query, candidate);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = candidate;
      }
    }
    const threshold = Math.max(2, Math.floor(query.length * 0.35));
    return best && best.toLowerCase() !== query.toLowerCase() && bestDistance <= threshold ? best : '';
  }, [query, results.length, recentSearches, trendingItems]);

  const ensureSignedIn = useCallback(() => {
    if (user?.uid) return true;
    flash('Sign in to manage your library.', 'info');
    return false;
  }, [flash, user?.uid]);

  const payloadFor = (item: SearchResult) => ({
    movieId: item.id,
    mediaId: item.id,
    mediaType: item.media_type === 'tv' ? 'tv' : 'movie',
    title: getTitle(item),
    name: item.name || '',
    posterPath: item.poster_path || '',
    releaseDate: item.release_date || '',
    first_air_date: item.first_air_date || '',
    genres: getGenres(item, 6),
    vote_average: Number(item.vote_average) || 0,
  });

  const setMembershipOptimistic = useCallback((folderId: string, key: string, present: boolean) => {
    setMyListFolderKeys((current) => {
      const next = new Map(current);
      const folderKeys = new Set(next.get(folderId) || []);
      if (present) folderKeys.add(key); else folderKeys.delete(key);
      next.set(folderId, folderKeys);
      const combined = new Set<string>();
      next.forEach((keys) => keys.forEach((entry) => combined.add(entry)));
      setMyListKeys(combined);
      return next;
    });
  }, []);

  const toggleWatchlist = async (item: SearchResult) => {
    if (!ensureSignedIn()) return;
    const key = mediaKey(item);
    const exists = watchlistKeys.has(key);
    const existingDocId = watchlistDocIds.get(key) || key;
    setBusyAction(`watchlist:${key}`);
    setWatchlistKeys((current) => {
      const next = new Set(current);
      if (exists) next.delete(key); else next.add(key);
      return next;
    });
    haptic();
    try {
      if (exists) {
        await deleteDoc(doc(db, `users/${user!.uid}/watchlist/${existingDocId}`));
        flash(`Removed ${getTitle(item)} from Watchlist`, 'delete');
      } else {
        await setDoc(doc(db, `users/${user!.uid}/watchlist/${key}`), { ...payloadFor(item), addedAt: serverTimestamp() }, { merge: true });
        flash('Added to Watchlist.');
      }
    } catch {
      setWatchlistKeys((current) => {
        const next = new Set(current);
        if (exists) next.add(key); else next.delete(key);
        return next;
      });
      flash('Could not update Watchlist.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const toggleFavorite = async (item: SearchResult) => {
    if (!ensureSignedIn()) return;
    const key = mediaKey(item);
    const exists = favoriteKeys.has(key);
    const existingDocId = favoriteDocIds.get(key) || key;
    setBusyAction(`favorite:${key}`);
    setFavoriteKeys((current) => {
      const next = new Set(current);
      if (exists) next.delete(key); else next.add(key);
      return next;
    });
    haptic();
    try {
      if (exists) {
        await deleteDoc(doc(db, `users/${user!.uid}/favouriteMedia/${existingDocId}`));
        flash(`Removed ${getTitle(item)} from Favorites`, 'delete');
      } else {
        await setDoc(doc(db, `users/${user!.uid}/favouriteMedia/${key}`), { ...payloadFor(item), addedAt: serverTimestamp() }, { merge: true });
        flash('Added to Favorites.');
      }
    } catch {
      setFavoriteKeys((current) => {
        const next = new Set(current);
        if (exists) next.add(key); else next.delete(key);
        return next;
      });
      flash('Could not update Favorites.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const toggleTalentFavorite = async (item: SearchResult) => {
    if (!ensureSignedIn()) return;
    const talentId = String(item.id);
    const exists = favoriteTalentIds.has(talentId);
    const existingDocId = favoriteTalentDocIds.get(talentId) || `talent-${talentId}`;
    setBusyAction(`talent-favorite:${talentId}`);
    setFavoriteTalentIds((current) => {
      const next = new Set(current);
      if (exists) next.delete(talentId); else next.add(talentId);
      return next;
    });
    haptic();
    const payload = {
      talentId: item.id,
      id: item.id,
      name: getTitle(item),
      profilePath: item.profile_path || '',
      profile_path: item.profile_path || '',
      knownForDepartment: item.known_for_department || '',
      addedAt: serverTimestamp(),
    };
    try {
      if (exists) {
        await deleteDoc(doc(db, `users/${user!.uid}/favouriteTalents/${existingDocId}`));
        flash(`Unfavorited ${getTitle(item)}`, 'delete');
      } else {
        await setDoc(doc(db, `users/${user!.uid}/favouriteTalents/talent-${talentId}`), payload, { merge: true });
        flash('Added to Favorite Talents.');
      }
    } catch {
      setFavoriteTalentIds((current) => {
        const next = new Set(current);
        if (exists) next.add(talentId); else next.delete(talentId);
        return next;
      });
      flash('Could not update Favorite Talents.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const toggleItemInFolder = async (item: SearchResult, folder: MyListFolder) => {
    if (!ensureSignedIn() || folder.smartList) return;
    const key = mediaKey(item);
    const inFolder = myListFolderKeys.get(folder.id)?.has(key) ?? false;
    setBusyAction(`mylist:${key}:${folder.id}`);
    setMembershipOptimistic(folder.id, key, !inFolder);
    haptic();
    try {
      const folderRef = doc(db, `users/${user!.uid}/customWatchlists/${folder.id}`);
      if (inFolder) {
        const tasks: Promise<unknown>[] = [];
        const folderSnapshot = await getDoc(folderRef);
        if (folderSnapshot.exists()) {
          const data = folderSnapshot.data();
          if (Array.isArray(data.items)) {
            const nextItems = data.items.filter((stored: any) => storedMediaKey(stored) !== key);
            if (nextItems.length !== data.items.length) tasks.push(updateDoc(folderRef, { items: nextItems }));
          }
        }
        const itemsSnapshot = await getDocs(collection(db, `users/${user!.uid}/customWatchlists/${folder.id}/items`));
        itemsSnapshot.docs.forEach((entry) => {
          if (storedMediaKey(entry.data(), entry.id) === key) tasks.push(deleteDoc(entry.ref));
        });
        await Promise.all(tasks);
        flash(`Removed ${getTitle(item)} from ${folder.name}`, 'delete');
      } else {
        await setDoc(doc(db, `users/${user!.uid}/customWatchlists/${folder.id}/items/${key}`), {
          id: item.id,
          movieId: item.id,
          mediaId: item.id,
          type: item.media_type === 'tv' ? 'tv' : 'movie',
          mediaType: item.media_type === 'tv' ? 'tv' : 'movie',
          title: getTitle(item),
          poster: item.poster_path || '',
          posterPath: item.poster_path || '',
          releaseYear: getYear(item),
          releaseDate: getDate(item),
          overview: item.overview || '',
          voteAverage: Number(item.vote_average) || 0,
          genres: getGenres(item, 6),
          addedAt: serverTimestamp(),
        }, { merge: true });
        flash(`Added to ${folder.name}.`);
      }
    } catch {
      setMembershipOptimistic(folder.id, key, inFolder);
      flash('Could not update My List.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const getItemWatchedDates = useCallback((item: SearchResult) => {
    const entry = historyEntries.get(mediaKey(item));
    return normalizeWatchedDates(entry?.watchedDates || [], entry?.watchedDate);
  }, [historyEntries]);

  const openWatchEditor = useCallback((item: SearchResult, mode: 'mark' | 'rewatch' | 'edit', dateIndex?: number) => {
    if (!ensureSignedIn()) return;
    const dates = getItemWatchedDates(item);
    const initialIso = mode === 'edit' && dateIndex !== undefined ? dates[dateIndex] : new Date().toISOString();
    const initialDate = valueToDate(initialIso) || new Date();
    setActionItem(null);
    setWatchEditor({ item, mode, dateIndex });
    setWatchDateStep('root');
    setWatchDateMonth(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
    setWatchDateSelectedKey(dateKey(initialDate));
    setShowMonthYearPicker(false);
  }, [ensureSignedIn, getItemWatchedDates]);

  const saveWatchDateAt = async (
    item: SearchResult,
    date: Date,
    mode: 'mark' | 'rewatch' | 'edit',
    dateIndex?: number,
  ) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const entry = historyEntries.get(key);
    const dates = getItemWatchedDates(item);
    const nextIso = date.toISOString();

    if (mode === 'edit' && dateIndex !== undefined && dates[dateIndex]) {
      dates[dateIndex] = nextIso;
    } else if (mode === 'rewatch') {
      dates.push(nextIso);
    } else if (!dates.length) {
      dates.push(nextIso);
    } else {
      dates[dates.length - 1] = nextIso;
    }

    const normalized = normalizeWatchedDates(dates);
    const latest = normalized[normalized.length - 1];
    setBusyAction(`watchdate:${key}`);
    try {
      const payload = { ...payloadFor(item), watchedDate: latest, watchedDates: normalized, timestamp: serverTimestamp() };
      if (entry?.docId) await updateDoc(doc(db, `users/${user.uid}/history/${entry.docId}`), payload);
      else await setDoc(doc(db, `users/${user.uid}/history/${key}`), payload, { merge: true });
      if (mode === 'mark' || mode === 'rewatch') {
        const watchlistDocId = watchlistDocIds.get(key);
        if (watchlistDocId) await deleteDoc(doc(db, `users/${user.uid}/watchlist/${watchlistDocId}`));
      }
      flash(mode === 'rewatch' ? `Rewatch added for ${getTitle(item)}` : mode === 'edit' ? `Watch date updated for ${getTitle(item)}` : `${getTitle(item)} marked as watched`);
      setWatchEditor(null);
    } catch {
      flash('Could not update watch history.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const deleteWatchDate = async (item: SearchResult, dateIndex: number) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const entry = historyEntries.get(key);
    if (!entry?.docId) return;
    const dates = getItemWatchedDates(item);
    if (dateIndex < 0 || dateIndex >= dates.length) return;
    dates.splice(dateIndex, 1);
    setBusyAction(`watchdate:${key}`);
    try {
      if (!dates.length) {
        await deleteDoc(doc(db, `users/${user.uid}/history/${entry.docId}`));
        setActionItem(null);
        flash(`${getTitle(item)} removed from history`, 'delete');
      } else {
        const normalized = normalizeWatchedDates(dates);
        await updateDoc(doc(db, `users/${user.uid}/history/${entry.docId}`), { watchedDates: normalized, watchedDate: normalized[normalized.length - 1], timestamp: serverTimestamp() });
        flash('Watch date deleted.', 'delete');
      }
    } catch {
      flash('Could not delete watch date.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const openMyListPicker = (item: SearchResult) => {
    if (!ensureSignedIn()) return;
    setActionItem(null);
    setFolderPickerItem(item);
    setShowFolderPicker(true);
  };

  const openQuickPeek = useCallback(async (item: SearchResult) => {
    if (item.media_type === 'person') return;
    setActionItem(null);
    setQuickPeekItem(item);
    setQuickPeekDetails(null);
    setQuickPeekLoading(true);
    setShowQuickPeekTrailer(false);
    haptic(6);
    const type = item.media_type === 'tv' ? 'tv' : 'movie';
    try {
      const response = await fetch(`https://api.themoviedb.org/3/${type}/${item.id}?api_key=${API_KEY}&language=en-US&append_to_response=videos,watch/providers`);
      if (!response.ok) throw new Error();
      const data = await response.json();
      const videos = Array.isArray(data.videos?.results) ? data.videos.results : [];
      const youtube = videos.filter((video: any) => video.site === 'YouTube' && video.key);
      const trailer = youtube.find((video: any) => video.type === 'Trailer' && video.official)
        || youtube.find((video: any) => video.type === 'Trailer')
        || youtube.find((video: any) => video.type === 'Teaser')
        || youtube[0];
      const regionData = data['watch/providers']?.results?.[watchRegion];
      const nextProviders = extractProviders(regionData);
      setProviders((current) => new Map(current).set(mediaKey(item), nextProviders));
      setQuickPeekDetails({
        overview: data.overview || item.overview || 'No overview available yet.',
        genres: (data.genres || []).map((genre: any) => genre.name).filter(Boolean).slice(0, 5),
        rating: Number(data.vote_average ?? item.vote_average) || 0,
        year: String((data.release_date || data.first_air_date || getDate(item) || '').slice(0, 4)),
        backdropPath: data.backdrop_path || item.backdrop_path,
        providers: nextProviders,
        trailerKey: trailer?.key || null,
      });
    } catch {
      setQuickPeekDetails({
        overview: item.overview || 'No overview available yet.',
        genres: getGenres(item, 5),
        rating: Number(item.vote_average) || 0,
        year: getYear(item),
        backdropPath: item.backdrop_path,
        providers: providers.get(mediaKey(item)) || [],
        trailerKey: null,
      });
    } finally {
      setQuickPeekLoading(false);
    }
  }, [haptic, providers, watchRegion]);

  const openActionMenu = useCallback((item: SearchResult) => {
    actionMenuOpenedAtRef.current = Date.now();
    setQuickPeekItem(null);
    setActionItem(item);
    haptic(6);
  }, [haptic]);

  const closeActionMenuFromBackdrop = useCallback(() => {
    if (Date.now() - actionMenuOpenedAtRef.current < 350) return;
    setActionItem(null);
  }, []);

  const triggerActionMenu = useCallback((event: React.SyntheticEvent, item: SearchResult) => {
    event.preventDefault();
    event.stopPropagation();
    openActionMenu(item);
  }, [openActionMenu]);

  const renderDesktopDock = (item: SearchResult) => {
    const key = mediaKey(item);
    const favorite = favoriteKeys.has(key);
    const watched = historyKeys.has(key);
    const inMyList = myListKeys.has(key);
    const inWatchlist = watchlistKeys.has(key);
    return (
      <div className="absolute inset-x-2 bottom-2 z-40 hidden translate-y-3 items-center justify-center gap-1 rounded-2xl border border-white/10 bg-black/65 p-1.5 opacity-0 shadow-xl backdrop-blur-xl transition-all duration-200 ease-smooth group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 lg:flex">
        <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); void toggleFavorite(item); }} className={`flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${favorite ? 'text-rose-400' : 'text-white/80'} ${FOCUS_RING}`} title={favorite ? 'Remove Favorite' : 'Favorite'} aria-label={favorite ? `Remove ${getTitle(item)} from Favorites` : `Favorite ${getTitle(item)}`}>
          <Heart className={`h-3.5 w-3.5 ${favorite ? 'fill-current' : ''}`} />
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (watched) openActionMenu(item);
            else openWatchEditor(item, 'mark');
          }}
          className={`flex h-8 w-8 items-center justify-center rounded-xl ${watched ? 'text-emerald-400' : 'text-white/80 hover:bg-white/10 hover:text-emerald-300'} ${FOCUS_RING}`}
          title={watched ? 'Watch history, rewatch & dates' : 'Mark Watched'}
          aria-label={watched ? `Manage watch history for ${getTitle(item)}` : `Mark ${getTitle(item)} watched`}
        >
          {watched ? <CalendarDays className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
        </button>
        <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); openMyListPicker(item); }} className={`flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${inMyList ? 'text-violet-400' : 'text-white/80 hover:text-violet-300'} ${FOCUS_RING}`} title="Manage My List" aria-label={`Manage lists for ${getTitle(item)}`}>
          <ListChecks className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); void toggleWatchlist(item); }} className={`flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${inWatchlist ? 'text-blue-400' : 'text-white/80 hover:text-blue-300'} ${FOCUS_RING}`} title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'} aria-label={inWatchlist ? `Remove ${getTitle(item)} from Watchlist` : `Add ${getTitle(item)} to Watchlist`}>
          {inWatchlist ? <BookmarkMinus className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
        </button>
        <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); void openQuickPeek(item); }} className={`flex h-8 w-8 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white ${FOCUS_RING}`} title="Quick Peek" aria-label={`Quick Peek ${getTitle(item)}`}>
          <Info className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  const renderGridCard = (item: SearchResult) => {
    const key = mediaKey(item);
    const favorite = favoriteKeys.has(key);
    const watched = historyKeys.has(key);
    const inMyList = myListKeys.has(key);
    const inWatchlist = watchlistKeys.has(key);
    const rating = userRatings.get(key);
    const genres = getGenres(item);
    const itemProviders = providers.get(key) || [];
    const hasStatus = favorite || watched || inMyList || inWatchlist;

    return (
      <motion.article
        key={`${item.media_type}-${item.id}`}
        variants={CARD_VARIANTS}
        onContextMenu={(event) => { if (window.innerWidth < 1024) event.preventDefault(); }}
        className="group relative h-full min-w-0"
      >
        <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-900 bg-zinc-950 shadow-md transition-all duration-300 hover:-translate-y-1 hover:border-zinc-800 hover:shadow-[0_14px_34px_rgba(0,0,0,0.42)]">
          <div className="relative">
            <div className="relative aspect-[2/3] overflow-hidden rounded-t-2xl bg-zinc-900">
              <ResultImage item={item} />
              <button type="button" onClick={() => void openQuickPeek(item)} aria-label={`Quick Peek ${getTitle(item)}`} className={`absolute inset-0 z-10 hidden cursor-zoom-in lg:block ${FOCUS_RING}`} />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-20 bg-gradient-to-t from-black/55 to-transparent" />
              <div className="pointer-events-none absolute left-2 top-2 z-30">
                <TmdbRatingBadge rating={item.vote_average} />
              </div>
              <div className="pointer-events-none absolute right-2 top-2 z-30">
                <MediaTypeBadge type={item.media_type} />
              </div>
              {renderDesktopDock(item)}
              <button
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                onClick={(event) => triggerActionMenu(event, item)}
                style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
                className={`touch-manipulation absolute bottom-2 left-2 z-40 flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/70 text-white shadow-lg backdrop-blur-md transition active:scale-95 lg:hidden ${FOCUS_RING}`}
                aria-label={`More actions for ${getTitle(item)}`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </div>
            {hasStatus && (
              <div className="pointer-events-none absolute bottom-0 right-2 z-50 translate-y-1/2">
                <MiniStatusCluster favorite={favorite} watched={watched} inMyList={inMyList} inWatchlist={inWatchlist} />
              </div>
            )}
            {rating !== undefined && (
              <div className="pointer-events-none absolute bottom-0 left-2 z-50 translate-y-1/2">
                <UserRatingBadge rating={rating} />
              </div>
            )}
          </div>

          <div className="flex flex-1 flex-col px-3 pb-3 pt-3.5">
            <Link to={getRoute(item)} className={`block w-full rounded-sm text-left ${FOCUS_RING}`}>
              <h2 className="line-clamp-1 break-words text-xs font-bold tracking-tight text-zinc-200 transition-colors group-hover:text-white sm:text-sm">{getTitle(item)}</h2>
            </Link>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] font-medium text-zinc-500">
              <span className="tabular-nums">{getYear(item) || 'TBA'}</span>
            </div>
            <div className="mt-2 flex min-h-[20px] flex-wrap gap-1">
              {genres.slice(0, 2).map((genre) => (
                <span key={genre} className="rounded-md border border-zinc-800/70 bg-zinc-900 px-2 py-0.5 text-[9px] font-medium text-zinc-500">{genre}</span>
              ))}
            </div>
            <div className="mt-2 flex min-h-[24px] items-center justify-between gap-2">
              <ProviderStrip providers={itemProviders} compact />
            </div>
          </div>
        </div>
      </motion.article>
    );
  };

  const renderListCard = (item: SearchResult) => {
    const key = mediaKey(item);
    const favorite = favoriteKeys.has(key);
    const watched = historyKeys.has(key);
    const inMyList = myListKeys.has(key);
    const inWatchlist = watchlistKeys.has(key);
    const rating = userRatings.get(key);
    const genres = getGenres(item);
    const itemProviders = providers.get(key) || [];

    return (
      <motion.article
        key={`${item.media_type}-${item.id}`}
        variants={CARD_VARIANTS}
        className="group relative flex min-h-[112px] items-center gap-3 overflow-hidden rounded-[24px] border border-white/[0.07] bg-white/[0.028] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,.05)] backdrop-blur-xl transition duration-500 ease-smooth hover:border-white/[0.14] hover:bg-white/[0.05] sm:gap-4 sm:p-3"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 ease-smooth group-hover:opacity-100"
          style={{ background: 'radial-gradient(80% 120% at 0% 50%, hsl(var(--accent) / 0.12), transparent 60%)' }}
        />
        <div className="relative h-[96px] w-16 shrink-0 overflow-hidden rounded-[16px] border border-white/[0.07] bg-zinc-900 sm:h-[116px] sm:w-[78px]">
          <ResultImage item={item} />
          <div className="absolute left-1.5 top-1.5"><TmdbRatingBadge rating={item.vote_average} /></div>
        </div>
        <Link to={getRoute(item)} className={`relative flex min-w-0 flex-1 items-center gap-3 rounded-2xl sm:gap-4 ${FOCUS_RING}`}>
          <div className="min-w-0 flex-1 py-1">
            <div className="flex items-center gap-2">
              <MediaTypeBadge type={item.media_type} />
              <span className="text-[11px] font-medium tabular-nums text-white/40">{getYear(item) || 'TBA'}</span>
            </div>
            <h2 className="mt-2 line-clamp-1 break-words text-[15px] font-semibold leading-snug tracking-[-0.015em] text-white/95 sm:text-[17px]">{getTitle(item)}</h2>
            {genres.length > 0 && <p className="mt-1 text-[12px] font-medium text-white/40">{genres.join(' · ')}</p>}
            {item.overview && <p className="mt-2 hidden line-clamp-2 max-w-3xl text-[12px] leading-relaxed text-white/35 sm:block">{item.overview}</p>}
          </div>
        </Link>
        <div className="relative flex shrink-0 flex-col items-end gap-2 pr-0.5">
          <div className="flex items-center gap-1.5">
            <UserRatingBadge rating={rating} />
            <MiniStatusCluster favorite={favorite} watched={watched} inMyList={inMyList} inWatchlist={inWatchlist} />
          </div>
          <div className="flex items-center gap-2">
            {itemProviders.length > 0 && <ProviderStrip providers={itemProviders} compact />}
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onPointerUp={(event) => event.stopPropagation()}
              onClick={(event) => triggerActionMenu(event, item)}
              style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
              className={`touch-manipulation flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-white/60 transition duration-300 ease-smooth hover:border-white/[0.16] hover:bg-white/[0.08] hover:text-white active:scale-90 ${FOCUS_RING}`}
              aria-label={`More actions for ${getTitle(item)}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>
      </motion.article>
    );
  };

  const renderTalentCard = (item: SearchResult) => {
    const department = getDepartment(item);
    const Icon = department.icon;
    const isFavouriteTalent = favoriteTalentIds.has(String(item.id));
    return (
      <motion.article
        key={`talent-${item.id}`}
        variants={CARD_VARIANTS}
        className="group relative"
      >
        <div className="relative block overflow-hidden rounded-[24px] border border-white/[0.07] bg-white/[0.028] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,.06),0_18px_40px_-28px_rgba(0,0,0,.9)] backdrop-blur-xl transition duration-500 ease-smooth hover:-translate-y-1.5 hover:border-white/[0.15] hover:bg-white/[0.05] hover:shadow-[inset_0_1px_0_rgba(255,255,255,.1),0_30px_60px_-28px_rgba(0,0,0,.95),0_0_55px_-18px_hsl(var(--accent)/0.5)]">
          <div className="relative aspect-[3/4] overflow-hidden rounded-[18px] border border-white/[0.06] bg-zinc-900">
            <ResultImage item={item} />
            <Link to={getRoute(item)} aria-label={`Open ${getTitle(item)}`} className={`absolute inset-0 z-10 ${FOCUS_RING}`} />
            <div className="pointer-events-none absolute inset-0 z-[11] bg-gradient-to-t from-black/75 via-transparent to-black/15" />
            <span className="pointer-events-none absolute left-2 top-2 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-black/45 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-xl backdrop-saturate-150">
              <Icon className="h-3.5 w-3.5 text-[hsl(var(--accent))]" />
              {department.label}
            </span>
            {isFavouriteTalent && (
              <span title="Favourite talent" aria-label="Favourite talent" className="pointer-events-none absolute right-2 top-2 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-rose-300/30 bg-rose-500/25 text-rose-200 backdrop-blur-xl">
                <Heart className="h-3.5 w-3.5 fill-current" />
              </span>
            )}
            <button type="button" onClick={(event) => { event.stopPropagation(); void toggleTalentFavorite(item); }} className={`absolute bottom-2 left-2 z-30 hidden h-9 w-9 items-center justify-center rounded-full border border-white/[0.14] bg-black/55 opacity-0 backdrop-blur-xl transition duration-300 ease-smooth group-hover:opacity-100 group-focus-within:opacity-100 active:scale-90 lg:flex ${isFavouriteTalent ? 'text-rose-300' : 'text-white/80 hover:text-rose-300'} ${FOCUS_RING}`} aria-label={isFavouriteTalent ? `Unfavorite ${getTitle(item)}` : `Favorite ${getTitle(item)}`} title={isFavouriteTalent ? 'Unfavorite talent' : 'Favorite talent'}>
              <Heart className={`h-4 w-4 ${isFavouriteTalent ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onPointerUp={(event) => event.stopPropagation()}
              onClick={(event) => triggerActionMenu(event, item)}
              style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
              className={`touch-manipulation absolute bottom-2 left-2 z-40 flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.14] bg-black/55 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.12),0_6px_16px_rgba(0,0,0,.35)] backdrop-blur-xl transition active:scale-90 lg:hidden ${FOCUS_RING}`}
              aria-label={`More actions for ${getTitle(item)}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>
          <div className="px-1.5 pb-1.5 pt-3">
            <Link to={getRoute(item)} className={`block rounded-sm ${FOCUS_RING}`}>
              <h2 className="line-clamp-1 break-words text-[14px] font-semibold leading-snug tracking-[-0.01em] text-white/95 sm:text-[15px]">{getTitle(item)}</h2>
            </Link>
            <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-white/40">
              View profile
              <CaretRightIcon size={11} weight="bold" />
            </p>
          </div>
        </div>
      </motion.article>
    );
  };

  const renderCompanyCard = (item: SearchResult) => (
    <motion.article key={`company-${item.id}`} variants={CARD_VARIANTS} className="group relative h-full">
      <Link to={getRoute(item)} className={`relative block h-full overflow-hidden rounded-[24px] border border-white/[0.07] bg-white/[0.028] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,.06)] backdrop-blur-xl transition duration-500 ease-smooth hover:-translate-y-1 hover:border-white/[0.15] hover:bg-white/[0.05] sm:p-4 ${FOCUS_RING}`}>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 ease-smooth group-hover:opacity-100"
          style={{ background: 'radial-gradient(90% 100% at 0% 0%, hsl(var(--accent) / 0.12), transparent 60%)' }}
        />
        <span className="relative flex items-center gap-3">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/[0.09] bg-white/[0.05] p-2">
            {imageUrl(item, 'w185') ? (
              <img src={imageUrl(item, 'w185') || ''} alt={getTitle(item)} loading="lazy" decoding="async" className="max-h-full max-w-full object-contain" />
            ) : (
              <Building2 className="h-6 w-6 text-white/40" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold tracking-[-0.01em] text-white">{getTitle(item)}</span>
            <span className="mt-1 block text-[11px] font-medium uppercase tracking-[.1em] text-white/40">Studio & Company</span>
          </span>
          <CaretRightIcon size={16} weight="bold" className="shrink-0 text-white/30 transition duration-300 ease-smooth group-hover:translate-x-0.5 group-hover:text-white" />
        </span>
        <span className="relative mt-3.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-[hsl(var(--accent))]">
          <Film className="h-3.5 w-3.5" />
          View all titles
        </span>
      </Link>
    </motion.article>
  );

  const renderAllSection = (title: string, tab: Exclude<TabType, 'all'>, items: SearchResult[]) => {
    if (!items.length) return null;
    const config = TAB_CONFIG.find((entry) => entry.key === tab)!;
    const Icon = config.icon;
    return (
      <section className="mt-8 first:mt-0 sm:mt-10">
        <div className="mb-3.5 flex items-center justify-between px-1 sm:mb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-[hsl(var(--accent))]"><Icon className="h-4 w-4" /></span>
            <div>
              <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-white sm:text-[18px]">{title}</h3>
              <p className="text-[11px] font-medium tabular-nums text-white/40">{items.length} loaded</p>
            </div>
          </div>
          <button type="button" onClick={() => setActiveTab(tab)} className={`inline-flex min-h-11 items-center gap-0.5 rounded-full px-3 text-[12px] font-medium text-white/50 transition duration-300 ease-smooth hover:bg-white/[0.05] hover:text-white ${FOCUS_RING}`}>
            See all <CaretRightIcon size={13} weight="bold" />
          </button>
        </div>
        <motion.div variants={CONTAINER_VARIANTS} initial="hidden" animate="visible" className="no-scrollbar rail -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-1 pb-4 sm:gap-4">
          {items.map((item) => (
            <div key={`${tab}-${item.id}`} className={`${tab === 'companies' ? 'w-[min(78vw,330px)] sm:w-[330px]' : 'w-[min(43vw,195px)] sm:w-[205px] lg:w-[220px]'} shrink-0 snap-start`}>
              {tab === 'talents' ? renderTalentCard(item) : tab === 'companies' ? renderCompanyCard(item) : renderGridCard(item)}
            </div>
          ))}
        </motion.div>
      </section>
    );
  };

  const availableStatusFilters = useMemo(
    () => activeTab === 'talents'
      ? STATUS_FILTERS.filter((filter) => filter.key === 'all' || filter.key === 'favorites')
      : activeTab === 'companies'
        ? STATUS_FILTERS.filter((filter) => filter.key === 'all')
        : STATUS_FILTERS,
    [activeTab],
  );
  const effectiveStatusFilters = useMemo(
    () => activeTab === 'talents'
      ? statusFilters.filter((filter) => filter === 'favorites')
      : activeTab === 'companies'
        ? []
        : statusFilters,
    [activeTab, statusFilters],
  );
  const activeFilterCount = effectiveStatusFilters.length;
  const totalFilterCount = activeFilterCount + discoverFilterCount;

  const clearDiscoverFilters = () => {
    setRuntimeFilter('any');
    setDecadeFilter('any');
    setRatingFilter('any');
    setLanguageFilter('any');
    setProviderFilter('any');
    setMoodFilter('any');
  };

  const saveAsSmartList = async () => {
    if (!user?.uid) {
      flash('Sign in to save a Smart List.', 'info');
      return;
    }
    if (savingSmart) return;
    const mood = MOOD_OPTIONS.find((option) => option.value === moodFilter);
    const provider = PROVIDER_OPTIONS.find((option) => option.value === providerFilter);
    const runtime = RUNTIME_OPTIONS.find((option) => option.value === runtimeFilter);
    const fallbackParts = [
      genreLabel,
      providerFilter !== 'any' ? provider?.label : '',
      decadeFilter !== 'any' ? DECADE_OPTIONS.find((option) => option.value === decadeFilter)?.label : '',
      moodFilter !== 'any' ? mood?.label : '',
      languageFilter !== 'any' ? LANGUAGE_OPTIONS.find((option) => option.value === languageFilter)?.label : '',
    ].filter(Boolean);
    const name = smartName.trim() || `Smart List · ${fallbackParts.join(' · ') || searchContext || 'Discover'}`;
    const rules: Record<string, any> = {
      mediaType: activeTab === 'movies' ? 'movie' : activeTab === 'tv' ? 'tv' : 'all',
    };
    if (genreLabel) rules.genre = genreLabel;
    if (ratingFilter !== 'any') rules.minRating = Number(ratingFilter);
    if (runtime?.min !== undefined && runtime.min > 0) rules.minRuntimeMinutes = runtime.min;
    if (runtime?.max !== undefined) rules.maxRuntimeMinutes = runtime.max;
    if (provider && providerFilter !== 'any') {
      rules.provider = provider.label;
      rules.providerId = Number(providerFilter);
    }
    if (decadeFilter === '2020s' || decadeFilter === '2010s' || decadeFilter === '2000s') rules.release = decadeFilter;
    if (decadeFilter !== 'any') rules.decade = decadeFilter;
    if (moodFilter !== 'any' && mood) rules.mood = mood.value;
    if (languageFilter !== 'any') rules.language = languageFilter;
    setSavingSmart(true);
    try {
      const folderRef = doc(collection(db, `users/${user.uid}/customWatchlists`));
      await setDoc(folderRef, {
        name: name.slice(0, 80),
        description: 'Saved from search filters',
        items: [],
        smartList: true,
        smartRules: rules,
        coverMode: 'auto',
        coverBackdrops: [],
        pinned: false,
        accent: 'auto',
        visibility: 'private',
        order: Date.now(),
        storageVersion: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSmartName('');
      flash(`Saved “${name}” as a Smart List.`);
    } catch {
      flash('Could not save the Smart List.', 'error');
    } finally {
      setSavingSmart(false);
    }
  };
  const activeFilterLabel = useMemo(() => {
    if (!activeFilterCount) return '';
    const labels = effectiveStatusFilters
      .map((key) => STATUS_FILTERS.find((entry) => entry.key === key)?.label)
      .filter(Boolean) as string[];
    return labels.length <= 2 ? labels.join(' + ') : `${labels.length} filters`;
  }, [activeFilterCount, effectiveStatusFilters]);

  const toggleStatusFilter = useCallback((key: StatusFilter) => {
    if (key === 'all') {
      setStatusFilters((current) => activeTab === 'talents' ? current.filter((filter) => filter !== 'favorites') : []);
      haptic(6);
      return;
    }
    setStatusFilters((current) => current.includes(key) ? current.filter((filter) => filter !== key) : [...current, key]);
    haptic(6);
  }, [activeTab, haptic]);

  const heroWord = (query.trim() || genreLabel || 'Discover').toUpperCase();
  const heroWordSize = (() => {
    const length = heroWord.length;
    if (length <= 6) return 'clamp(2.75rem, 14vw, 8.5rem)';
    if (length <= 10) return 'clamp(2.25rem, 11vw, 6.5rem)';
    if (length <= 16) return 'clamp(1.75rem, 8vw, 4.5rem)';
    if (length <= 26) return 'clamp(1.4rem, 6vw, 3.25rem)';
    return 'clamp(1.15rem, 4.8vw, 2.5rem)';
  })();
  const heroPool = results.length ? results : trendingItems;
  const heroSource = heroPool.find((entry) => (entry.media_type === 'movie' || entry.media_type === 'tv') && entry.backdrop_path)
    || heroPool.find((entry) => entry.media_type === 'movie' || entry.media_type === 'tv')
    || null;
  const heroArtwork = heroSource?.backdrop_path
    ? backdropUrl(heroSource.backdrop_path, 'w1280')
    : heroSource?.poster_path
      ? `https://image.tmdb.org/t/p/w780${heroSource.poster_path}`
      : null;
  const heroThemeLabel = heroSource ? getTitle(heroSource) : '';
  const heroEyebrow = query.trim() ? 'Search results' : genreLabel ? genreLabel : hasBrowseContext ? 'Browse' : 'Search Cinescape';

  return (
    <div
      className="relative min-h-[100dvh] overflow-x-hidden bg-[#050506] pb-[calc(6.5rem+env(safe-area-inset-bottom))] text-white selection:bg-white/20 sm:pb-20"
      style={{ '--accent': theme.accent, '--accent-2': theme.accent2 } as React.CSSProperties}
    >
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_-10%,hsl(var(--accent)/0.16),transparent_58%)]" />
        <AnimatePresence initial={false}>
          <motion.div
            key={theme.accent}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
            className="absolute inset-0"
            style={{
              background: `radial-gradient(90% 70% at 85% 20%, hsl(${theme.accent2} / 0.10), transparent 60%), radial-gradient(80% 60% at 10% 60%, hsl(${theme.accent} / 0.08), transparent 60%)`,
            }}
          />
        </AnimatePresence>
      </div>

      <main className="relative z-10 mx-auto w-full max-w-[1400px] px-3.5 pt-[calc(3.75rem+env(safe-area-inset-top))] sm:px-6 sm:pt-[calc(4.5rem+env(safe-area-inset-top))] lg:px-8">
        <section
          ref={headerRef}
          className="relative isolate overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#08080b] shadow-[inset_0_1px_0_rgba(255,255,255,.08),0_40px_120px_-40px_rgba(0,0,0,.95)] sm:rounded-[36px]"
        >
          <div aria-hidden="true" className="absolute inset-0">
            <AnimatePresence initial={false}>
              {heroArtwork && (
                <motion.img
                  key={heroArtwork}
                  src={heroArtwork}
                  alt=""
                  initial={{ opacity: 0, scale: 1.08 }}
                  animate={{ opacity: 0.46, scale: 1.02 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
            </AnimatePresence>
            <div className="absolute inset-0 bg-gradient-to-b from-[#050506]/70 via-[#050506]/45 to-[#050506]" />
            <div className="absolute inset-0 bg-[radial-gradient(110%_80%_at_50%_0%,hsl(var(--accent)/0.3),transparent_62%)] mix-blend-screen" />
            <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#050506] via-[#050506]/60 to-transparent" />
          </div>

          <div className="relative z-10 flex flex-col px-4 pb-5 pt-4 sm:px-7 sm:pb-7 sm:pt-5">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-white/75">
                <img src="/Cinescape_Logo.svg" alt="" aria-hidden="true" className="h-4 w-4 object-contain" />
                Cinescape
              </span>
              <span className="hidden items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-white/55 backdrop-blur-xl sm:inline-flex">
                <span className="rounded-md border border-white/[0.1] bg-black/30 px-1.5 font-mono text-[11px] leading-none">/</span>
                to search
              </span>
            </div>

            <div className="flex flex-col items-center pb-2 pt-8 text-center sm:pb-4 sm:pt-12 lg:pt-16">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium tracking-wide text-white/70 backdrop-blur-xl">
                <span className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--accent))] shadow-[0_0_10px_hsl(var(--accent)/0.9)]" />
                {heroEyebrow}
              </span>
              <h1
                className="mt-4 max-w-full break-words text-center font-semibold uppercase text-white [overflow-wrap:anywhere] [text-shadow:0_18px_60px_rgba(0,0,0,.75)] sm:mt-5"
                style={{ fontSize: heroWordSize, lineHeight: 0.9, letterSpacing: '-0.045em' }}
              >
                {heroWord}
              </h1>
              <p className="mt-4 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[12px] font-medium text-white/55 sm:mt-5 sm:text-[13px]">
                <span>Films · Series · Talent</span>
                <span className="h-1 w-1 rounded-full bg-white/25" />
                <span className="tabular-nums">{hasBrowseContext ? `${results.length} ${results.length === 1 ? 'result' : 'results'}` : 'Start typing to search'}</span>
                {heroThemeLabel && hasBrowseContext && (
                  <>
                    <span className="hidden h-1 w-1 rounded-full bg-white/25 sm:block" />
                    <span className="hidden text-white/40 lg:inline">Themed by {heroThemeLabel}</span>
                  </>
                )}
              </p>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  performSearch(searchDraft);
                }}
                role="search"
                className="mt-6 w-full max-w-2xl sm:mt-8"
              >
                <label htmlFor="cinescape-page-search" className="sr-only">Search films, series and talents</label>
                <div className="group/search relative flex items-center rounded-full border border-white/[0.12] bg-black/40 py-1.5 pl-1.5 pr-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,.12),0_24px_60px_-24px_rgba(0,0,0,.9)] backdrop-blur-2xl backdrop-saturate-150 transition duration-300 ease-smooth focus-within:border-[hsl(var(--accent)/0.55)] focus-within:shadow-[inset_0_1px_0_rgba(255,255,255,.16),0_0_0_4px_hsl(var(--accent)/0.12),0_24px_60px_-24px_rgba(0,0,0,.9)] sm:pr-2">
                  <HiMagnifyingGlass className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-white/40 transition-colors duration-300 group-focus-within/search:text-[hsl(var(--accent))] sm:left-5" />
                  <input
                    id="cinescape-page-search"
                    ref={searchInputRef}
                    type="search"
                    value={searchDraft}
                    onChange={(event) => setSearchDraft(event.target.value)}
                    placeholder="Search films, series, talents..."
                    autoComplete="off"
                    className="h-11 min-w-0 flex-1 appearance-none bg-transparent pl-10 pr-1 text-[15px] font-medium leading-normal text-white outline-none placeholder:text-white/35 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden [&::-webkit-search-results-button]:hidden [&::-webkit-search-results-decoration]:hidden sm:h-12 sm:pl-11 sm:text-base"
                  />
                  {searchDraft && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchDraft('');
                        searchInputRef.current?.focus();
                      }}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/45 transition duration-300 ease-smooth hover:bg-white/10 hover:text-white active:scale-90 ${FOCUS_RING}`}
                      aria-label="Clear search"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!searchDraft.trim()}
                    className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-black shadow-[inset_0_1px_0_rgba(255,255,255,.4)] transition duration-300 ease-smooth hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 sm:h-12 sm:px-5 ${FOCUS_RING}`}
                    style={{ background: 'hsl(var(--accent))' }}
                  >
                    <span className="hidden xs:inline">Search</span>
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>

        <div className="mt-4 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto rounded-full border border-white/[0.07] bg-white/[0.035] p-1 backdrop-blur-xl">
            {TAB_CONFIG.map((tab) => {
              const active = activeTab === tab.key;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  style={{ '--tab-accent': tab.accent } as React.CSSProperties}
                  className={`group press-sm relative flex min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12px] font-medium transition duration-300 ease-smooth sm:px-3.5 sm:text-[13px] ${active ? 'text-white' : 'text-white/50 hover:text-white/85'} ${FOCUS_RING}`}
                  aria-pressed={active}
                >
                  {active && (
                    <motion.span
                      layoutId="search-tab-pill"
                      className="absolute inset-0 rounded-full border border-white/[0.12] bg-gradient-to-b from-white/[0.10] to-white/[0.02] shadow-[inset_0_1px_0_rgba(255,255,255,.2),0_6px_16px_rgba(0,0,0,.35)]"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    />
                  )}
                  <Icon className={`relative h-4 w-4 shrink-0 text-[hsl(var(--tab-accent))] transition-opacity duration-300 ${active ? 'opacity-100' : 'opacity-65 group-hover:opacity-100'}`} />
                  <span className="relative">{tab.shortLabel}</span>
                  <span className={`relative text-[11px] tabular-nums ${active ? 'text-white/75' : 'text-white/40'}`}>{tabCounts[tab.key]}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilterSheet(true)}
              className={`press-sm inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border px-4 text-[13px] font-medium backdrop-blur-xl transition duration-300 ease-smooth ${totalFilterCount > 0 ? 'border-[hsl(var(--accent)/0.45)] bg-[hsl(var(--accent)/0.14)] text-white' : 'border-white/[0.08] bg-white/[0.035] text-white/65 hover:border-white/[0.16] hover:text-white'} ${FOCUS_RING}`}
              aria-label="Filter search results"
              title="Filters"
            >
              <IconsaxFilter size={16} variant="Bold" color="currentColor" />
              <span>Filters</span>
              {totalFilterCount > 0 && (
                <span className="rounded-full bg-[hsl(var(--accent))] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-black tabular-nums">{totalFilterCount}</span>
              )}
            </button>

            {(activeTab === 'movies' || activeTab === 'tv') && (
              <div className="flex items-center gap-0.5 rounded-full border border-white/[0.08] bg-white/[0.035] p-1 backdrop-blur-xl">
                <button type="button" onClick={() => setViewMode('grid')} className={`flex h-9 w-9 items-center justify-center rounded-full transition duration-300 ease-smooth active:scale-90 ${viewMode === 'grid' ? 'bg-white/[0.12] text-white' : 'text-white/45 hover:text-white'} ${FOCUS_RING}`} aria-label="Grid view" title="Grid view">
                  <HiOutlineSquares2X2 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => setViewMode('list')} className={`flex h-9 w-9 items-center justify-center rounded-full transition duration-300 ease-smooth active:scale-90 ${viewMode === 'list' ? 'bg-white/[0.12] text-white' : 'text-white/45 hover:text-white'} ${FOCUS_RING}`} aria-label="List view" title="List view">
                  <HiOutlineListBullet className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {hasBrowseContext && !loading && !error && (
          <div className="mt-7 flex items-end justify-between gap-4 px-1 sm:mt-9">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--accent))]">{query.trim() ? 'Results' : 'Browse'}</p>
              <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.025em] text-white sm:text-[28px]">
                {activeTab === 'all' ? 'All matches' : activeTab === 'movies' ? 'Films' : activeTab === 'tv' ? 'Series' : activeTab === 'talents' ? 'Talents' : activeTab === 'companies' ? 'Studios' : 'Members'}
                <span className="ml-2 align-middle text-[15px] font-medium tabular-nums text-white/35">{tabCounts[activeTab]}</span>
              </h2>
            </div>
            <div className="shrink-0 pb-1 text-right">
              {query ? (
                <p className="max-w-[46vw] truncate text-[12px] font-medium text-white/45 sm:max-w-xs sm:text-[13px]">for “{query}”</p>
              ) : genreLabel ? (
                <p className="max-w-[46vw] truncate text-[12px] font-medium text-white/45 sm:max-w-xs sm:text-[13px]">for “{genreLabel}”</p>
              ) : hasDiscoverFilters ? (
                <p className="text-[12px] font-medium text-white/45 sm:text-[13px]">with browse filters</p>
              ) : null}
              {totalFilterCount > 0 && (
                <p className="mt-1 text-[11px] font-medium text-[hsl(var(--accent))]">
                  {activeFilterLabel}{activeFilterLabel && discoverFilterCount > 0 ? ' · ' : ''}{discoverFilterCount > 0 ? `${discoverFilterCount} browse filter${discoverFilterCount === 1 ? '' : 's'}` : ''}
                </p>
              )}
            </div>
          </div>
        )}

        <section>
          {loading && activeTab !== 'members' && <div className="mt-7 sm:mt-9"><SkeletonResults viewMode={viewMode} activeTab={activeTab} /></div>}

          {activeTab === 'members' && membersLoading && (
            <div role="status" className="mt-7 grid grid-cols-1 gap-2.5 sm:mt-9 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, index) => <div key={index} className="media-skeleton h-[76px] rounded-[22px]" />)}
            </div>
          )}
          {activeTab === 'members' && membersError && <EmptyState icon={<AlertCircle className="h-5 w-5" />} title="Member search unavailable" description={membersError} tone="error" className="mt-7 min-h-[240px] sm:mt-9" />}
          {activeTab === 'members' && !membersLoading && !membersError && hasBrowseContext && memberResults.length > 0 && (
            <div className="mt-7 grid grid-cols-1 gap-2.5 sm:mt-9 sm:grid-cols-2 lg:grid-cols-3">
              {memberResults.map((member) => (
                <Link
                  key={member.ownerUid}
                  to={`/members/${encodeURIComponent(member.ownerUid)}`}
                  className="group relative flex min-h-[76px] min-w-0 items-center gap-3 overflow-hidden rounded-[22px] border border-white/[0.07] bg-white/[0.028] p-3 backdrop-blur-xl transition duration-500 ease-smooth hover:-translate-y-0.5 hover:border-white/[0.15] hover:bg-white/[0.05]"
                >
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 ease-smooth group-hover:opacity-100" style={{ background: 'radial-gradient(90% 120% at 0% 50%, hsl(var(--accent) / 0.12), transparent 60%)' }} />
                  <UserAvatar name={member.displayName || 'Cinescape Member'} photo={member.avatarUrl} mode={member.avatarUrl ? 'google' : 'initial'} className="relative h-12 w-12 rounded-full text-base ring-1 ring-white/10" />
                  <span className="relative min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-white/95 group-hover:text-white">{member.displayName}</span>
                    <span className="mt-1 block truncate text-[12px] text-white/40">{member.username ? `@${member.username}` : 'Cinescape Member'}{member.memberSinceYear ? ` · Member since ${member.memberSinceYear}` : ''}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
          {activeTab === 'members' && !membersLoading && !membersError && query.trim().length >= 2 && memberResults.length === 0 && <EmptyState icon={<Search className="h-5 w-5" />} title="No members found" description="Try another name or username. Members who set their profile to Public appear here." className="mt-7 min-h-[240px] sm:mt-9" />}

          {activeTab === 'companies' && companiesLoading && (
            <div role="status" className="mt-7 grid grid-cols-1 gap-2.5 sm:mt-9 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, index) => <div key={index} className="media-skeleton h-[104px] rounded-[24px]" />)}
            </div>
          )}
          {activeTab === 'companies' && !companiesLoading && query.trim().length >= 2 && companyResults.length > 0 && (
            <div className="mt-7 grid grid-cols-1 gap-2.5 sm:mt-9 sm:grid-cols-2 sm:gap-4">
              {companyResults.map((company) => renderCompanyCard(company))}
            </div>
          )}
          {activeTab === 'companies' && !companiesLoading && query.trim().length >= 2 && companyResults.length === 0 && <EmptyState icon={<Building2 className="h-5 w-5" />} title="No studios found" description="Try another company name or check the spelling." className="mt-7 min-h-[240px] sm:mt-9" />}
          {activeTab === 'companies' && query.trim().length < 2 && <EmptyState icon={<Building2 className="h-5 w-5" />} title="Search studios and companies" description="Type a studio name, then open it to see every title it made." className="mt-7 min-h-[240px] sm:mt-9" />}

          {!loading && activeTab !== 'members' && activeTab !== 'companies' && error && (
            <EmptyState
              icon={<AlertCircle className="h-5 w-5" />}
              title="Search unavailable"
              description={error}
              tone="error"
              className="mt-7 min-h-[320px] sm:mt-9"
              action={<button type="button" onClick={() => void fetchPage(1, false)} className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.05] px-4 text-[13px] font-medium text-white/80 transition duration-300 ease-smooth hover:bg-white/[0.08] hover:text-white ${FOCUS_RING}`}><RefreshCw className="h-4 w-4" />Retry</button>}
            />
          )}

          {!loading && !error && activeTab === 'all' && hasBrowseContext && tabCounts.all > 0 && (
            <div className="mt-7 sm:mt-9">
              {renderAllSection('Films', 'movies', movies)}
              {renderAllSection('Series', 'tv', tvShows)}
              {renderAllSection('Talents', 'talents', talents)}
              {renderAllSection('Studios', 'companies', query.trim().length >= 2 ? companyResults : [])}
            </div>
          )}

          {!loading && !error && activeTab !== 'members' && activeTab !== 'companies' && hasBrowseContext && activeTab !== 'all' && filteredResults.length > 0 && (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${activeTab}-${viewMode}-${statusFilters.join('-')}-${decadeFilter}-${ratingFilter}-${moodFilter}-${runtimeFilter}-${languageFilter}-${providerFilter}`}
                variants={CONTAINER_VARIANTS}
                initial="hidden"
                animate="visible"
                className={`mt-7 sm:mt-9 ${activeTab === 'talents' || viewMode === 'grid' ? 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5' : 'space-y-2.5 sm:space-y-3'}`}
              >
                {filteredResults.map((item) => activeTab === 'talents' ? renderTalentCard(item) : viewMode === 'grid' ? renderGridCard(item) : renderListCard(item))}
              </motion.div>
            </AnimatePresence>
          )}

          {!loading && !error && activeTab !== 'members' && activeTab !== 'companies' && hasBrowseContext && tabCounts[activeTab] === 0 && (
            <EmptyState
              icon={<Search className="h-[18px] w-[18px]" />}
              title="No matching results here"
              description="Try another category, remove a library filter, or broaden the query."
              className="mt-7 min-h-[320px] sm:mt-9"
              action={<>
                {activeTab !== 'all' && results.length > 0 && <button type="button" onClick={() => setActiveTab('all')} className={`min-h-11 rounded-full border border-white/[0.1] bg-white/[0.05] px-4 text-[13px] font-medium text-white/80 transition duration-300 ease-smooth hover:bg-white/[0.08] hover:text-white ${FOCUS_RING}`}>Search all categories</button>}
                {totalFilterCount > 0 && <button type="button" onClick={() => { setStatusFilters([]); clearDiscoverFilters(); }} className={`min-h-11 rounded-full border border-white/[0.1] bg-white/[0.05] px-4 text-[13px] font-medium text-white/80 transition duration-300 ease-smooth hover:bg-white/[0.08] hover:text-white ${FOCUS_RING}`}>Clear filters</button>}
                {suggestedCorrection && <button type="button" onClick={() => performSearch(suggestedCorrection)} className={`min-h-11 rounded-full border border-[hsl(var(--accent)/0.4)] bg-[hsl(var(--accent)/0.14)] px-4 text-[13px] font-medium text-white transition duration-300 ease-smooth hover:bg-[hsl(var(--accent)/0.22)] ${FOCUS_RING}`}>Did you mean “{suggestedCorrection}”?</button>}
                {query.split(/\s+/).filter(Boolean).length > 1 && <button type="button" onClick={() => performSearch(query.split(/\s+/)[0])} className={`min-h-11 rounded-full border border-white/[0.1] bg-white/[0.05] px-4 text-[13px] font-medium text-white/80 transition duration-300 ease-smooth hover:bg-white/[0.08] hover:text-white ${FOCUS_RING}`}>Browse similar titles</button>}
              </>}
            />
          )}

          {!hasBrowseContext && !loading && (
            <div className="mt-7 space-y-3 sm:mt-9 sm:space-y-4">
              {recentSearches.length > 0 && (
                <section className="rounded-[26px] border border-white/[0.07] bg-white/[0.028] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.05)] backdrop-blur-xl sm:rounded-[30px] sm:p-6">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-[hsl(var(--accent))]">
                        <ClockCounterClockwiseIcon size={18} weight="duotone" />
                      </span>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-white/40">Pick up where you left off</p>
                        <h3 className="mt-0.5 text-[16px] font-semibold tracking-[-0.015em] text-white sm:text-[18px]">Recent searches</h3>
                      </div>
                    </div>
                    <button type="button" onClick={clearRecentSearches} className={`min-h-11 rounded-full px-3 text-[12px] font-medium text-white/40 transition duration-300 ease-smooth hover:bg-white/[0.05] hover:text-white ${FOCUS_RING}`}>Clear</button>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {recentSearches.map((entry) => (
                      <button key={entry} type="button" onClick={() => performSearch(entry)} className={`min-h-11 rounded-full border border-white/[0.08] bg-white/[0.035] px-4 text-[13px] font-medium text-white/70 transition duration-300 ease-smooth hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white active:scale-[0.97] ${FOCUS_RING}`}>{entry}</button>
                    ))}
                  </div>
                </section>
              )}

              <section className="rounded-[26px] border border-white/[0.07] bg-white/[0.028] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.05)] backdrop-blur-xl sm:rounded-[30px] sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-[hsl(var(--accent))]">
                    <TrendUpIcon size={18} weight="duotone" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-white/40">Popular right now</p>
                    <h3 className="mt-0.5 text-[16px] font-semibold tracking-[-0.015em] text-white sm:text-[18px]">Trending searches</h3>
                  </div>
                </div>
                {trendingLoading ? (
                  <div className="mt-4 flex h-20 items-center justify-center gap-2.5 text-[13px] text-white/45">
                    <Loader2 className="h-4 w-4 animate-spin text-[hsl(var(--accent))] motion-reduce:animate-none" />
                    Finding trending titles
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {trendingItems.slice(0, 8).map((item, index) => (
                      <button key={`${item.media_type}-${item.id}`} type="button" onClick={() => performSearch(getTitle(item))} className={`inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.035] px-4 text-[13px] font-medium text-white/70 transition duration-300 ease-smooth hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white active:scale-[0.97] ${FOCUS_RING}`}>
                        <span className="text-[11px] font-semibold tabular-nums text-[hsl(var(--accent))]">{String(index + 1).padStart(2, '0')}</span>
                        <span className="max-w-[52vw] truncate sm:max-w-[220px]">{getTitle(item)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-[26px] border border-white/[0.07] bg-white/[0.028] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.05)] backdrop-blur-xl sm:rounded-[30px] sm:p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-[hsl(var(--accent))]">
                    <CompassIcon size={18} weight="duotone" />
                  </span>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-white/40">Explore</p>
                    <h3 className="mt-0.5 text-[16px] font-semibold tracking-[-0.015em] text-white sm:text-[18px]">Browse by genre</h3>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-2 xs:grid-cols-2 sm:grid-cols-4">
                  {EXPLORE_GENRES.map((genre, index) => (
                    <button
                      key={genre.id}
                      type="button"
                      onClick={() => { setActiveTab('all'); setSearchParams({ genre: String(genre.id), genreLabel: genre.label }); }}
                      className={`group flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3.5 text-left text-[13px] font-medium text-white/75 transition duration-300 ease-smooth hover:-translate-y-0.5 hover:border-white/[0.16] hover:bg-white/[0.055] hover:text-white ${FOCUS_RING}`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={`h-2 w-2 rounded-full ${GENRE_DOTS[index % GENRE_DOTS.length]}`} />
                        {genre.label}
                      </span>
                      <CaretRightIcon size={13} weight="bold" className="text-white/25 transition duration-300 ease-smooth group-hover:translate-x-0.5 group-hover:text-white" />
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}

          {hasBrowseContext && page < totalPages && (
            <div ref={loadMoreRef} className="flex min-h-28 items-center justify-center">
              {loadingMore && (
                <div className="inline-flex items-center gap-2.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-4 py-2.5 text-[12px] font-medium text-white/65 shadow-[inset_0_1px_0_rgba(255,255,255,.08),0_14px_40px_rgba(0,0,0,.4)] backdrop-blur-xl">
                  <Loader2 className="h-4 w-4 animate-spin text-[hsl(var(--accent))] motion-reduce:animate-none" />
                  Loading titles
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <Toast message={toastState?.message || ''} type={toastState?.tone || 'success'} isVisible={Boolean(toastState)} onClose={() => setToastState(null)} />

      {showFilterSheet && createPortal(
        <div className="fixed inset-0 z-[10035] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" aria-label="Close filters" onClick={() => setShowFilterSheet(false)} className="absolute inset-0 bg-black/65 backdrop-blur-md" />
          <motion.div initial={{ y: 55, opacity: 0, scale: .99 }} animate={{ y: 0, opacity: 1, scale: 1 }} className="relative z-10 max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[32px] border border-white/[0.1] bg-[#0b0b0e]/90 p-4 pb-[max(18px,env(safe-area-inset-bottom))] shadow-[0_28px_90px_rgba(0,0,0,.75),inset_0_1px_0_rgba(255,255,255,.09)] backdrop-blur-3xl sm:rounded-[32px] sm:p-5">
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/15 sm:hidden" />
            <div className="flex items-center justify-between"><div><p className="text-[11px] font-black uppercase tracking-[.18em] text-amber-400/70">Search filters</p><h3 className="mt-1 text-base font-black text-white">{activeTab === 'talents' || activeTab === 'companies' ? 'Talent status' : 'Filters & status'}</h3></div><button type="button" onClick={() => setShowFilterSheet(false)} className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05] text-zinc-400 ${FOCUS_RING}`} aria-label="Close filters"><X className="h-4 w-4" /></button></div>
            <div className="mt-4">
              {activeTab !== 'talents' && activeTab !== 'companies' && activeTab !== 'members' && (
                <div className="mb-4 space-y-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[.14em] text-zinc-400"><Compass className="h-3.5 w-3.5 text-cyan-300" /> Discover filters</p>
                    {discoverFilterCount > 0 && <button type="button" onClick={clearDiscoverFilters} className={`min-h-8 rounded-full border border-white/[0.08] px-2.5 text-[11px] font-bold text-zinc-400 hover:text-white ${FOCUS_RING}`}>Reset</button>}
                  </div>
                  <FilterPills label="Runtime" icon={<Timer className="h-3 w-3 text-red-300" />} options={RUNTIME_OPTIONS} value={runtimeFilter} onChange={setRuntimeFilter} />
                  <FilterPills label="Decade" icon={<CalendarDays className="h-3 w-3 text-amber-300" />} options={DECADE_OPTIONS} value={decadeFilter} onChange={setDecadeFilter} />
                  <FilterPills label="Rating" icon={<Star className="h-3 w-3 text-yellow-300" />} options={RATING_OPTIONS} value={ratingFilter} onChange={setRatingFilter} />
                  <FilterPills label="Language" icon={<Languages className="h-3 w-3 text-violet-300" />} options={LANGUAGE_OPTIONS} value={languageFilter} onChange={setLanguageFilter} />
                  <FilterPills label={`Streaming service · ${watchRegion}`} icon={<Tv className="h-3 w-3 text-emerald-300" />} options={PROVIDER_OPTIONS} value={providerFilter} onChange={setProviderFilter} />
                  <FilterPills label="Mood" icon={<Sparkles className="h-3 w-3 text-pink-300" />} options={MOOD_OPTIONS} value={moodFilter} onChange={setMoodFilter} />
                </div>
              )}
              <div className="mb-3 rounded-2xl border border-white/[0.055] bg-white/[0.025] px-3 py-2.5">
                <p className="text-[11px] font-semibold leading-relaxed text-zinc-400">{activeTab === 'talents' ? 'Talent supports Favorite filtering.' : activeTab === 'companies' ? 'Studios do not support library filters.' : 'Select multiple statuses to combine them. Tap an active filter again to remove it.'}</p>
              </div>
              <div className="space-y-1.5">
                {availableStatusFilters.map((filter) => {
                  const Icon = filter.icon;
                  const active = filter.key === 'all' ? activeFilterCount === 0 : effectiveStatusFilters.includes(filter.key);
                  return (
                    <button
                      key={filter.key}
                      type="button"
                      onClick={() => toggleStatusFilter(filter.key)}
                      aria-pressed={active}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 text-left transition ${active ? 'border-white/[0.12] bg-white/[0.065]' : 'border-white/[0.055] bg-white/[0.025] hover:bg-white/[0.045]'} ${FOCUS_RING}`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-black/25 ${active ? filter.activeClass : 'text-zinc-400'}`}><Icon className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1"><span className={`block text-xs font-black ${active ? 'text-white' : 'text-zinc-200'}`}>{filter.label}</span><span className="mt-0.5 block text-[11px] text-zinc-400">{filter.hint}</span></span>
                      {active && <Check className="h-4 w-4 text-amber-300" />}
                    </button>
                  );
                })}
              </div>
              {(activeTab === 'all' || activeTab === 'movies' || activeTab === 'tv') && (
                <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[linear-gradient(145deg,rgba(255,255,255,.05),rgba(255,255,255,.015))] p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[.14em] text-zinc-400"><BookmarkPlus className="h-3.5 w-3.5 text-amber-300" /> Save as Smart List</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">This list updates itself when new titles match these filters.</p>
                  <div className="mt-2.5 flex gap-2">
                    <input
                      value={smartName}
                      onChange={(event) => setSmartName(event.target.value)}
                      maxLength={80}
                      placeholder={genreLabel || query.trim() ? `${genreLabel || query.trim()} picks` : 'Smart List name'}
                      className="min-h-10 min-w-0 flex-1 rounded-xl border border-white/[0.09] bg-black/35 px-3 text-[11px] font-semibold text-white outline-none placeholder:text-zinc-400 focus:border-amber-300/35"
                    />
                    <button type="button" onClick={() => void saveAsSmartList()} disabled={savingSmart} className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-transparent bg-[hsl(var(--accent))] px-3 text-[11px] font-black text-black transition active:scale-[.97] disabled:opacity-50 ${FOCUS_RING}`}>
                      {savingSmart ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
                      Save
                    </button>
                  </div>
                </div>
              )}
              <div className="mt-4 flex gap-2">
                <button type="button" disabled={totalFilterCount === 0} onClick={() => { toggleStatusFilter('all'); clearDiscoverFilters(); }} className={`min-h-11 flex-1 rounded-2xl border border-white/[0.07] bg-white/[0.035] px-4 text-[11px] font-black text-zinc-200 transition hover:border-white/[0.16] hover:text-white disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`}>Clear</button>
                <button type="button" onClick={() => setShowFilterSheet(false)} className={`min-h-11 flex-1 rounded-2xl border border-transparent bg-[hsl(var(--accent))] px-4 text-[11px] font-black text-black shadow-[0_6px_18px_rgba(245,158,11,.18)] active:scale-[.99] ${FOCUS_RING}`}>Done{totalFilterCount ? ` · ${totalFilterCount}` : ''}</button>
              </div>
            </div>
          </motion.div>
        </div>,
        document.body,
      )}

      {actionItem && createPortal(
        <div className="fixed inset-0 z-[2147483000] flex items-end justify-center pointer-events-auto sm:items-center sm:p-5">
          <button type="button" aria-label="Close actions" onClick={closeActionMenuFromBackdrop} className="absolute inset-0 bg-black/65 backdrop-blur-md" />
          <motion.div initial={{ y: 55, opacity: 0, scale: .985 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 390, damping: 34 }} className="relative z-10 w-full max-w-md overflow-hidden rounded-t-[32px] border border-white/[0.1] bg-[#0b0b0e]/92 backdrop-blur-3xl p-4 pb-[max(18px,env(safe-area-inset-bottom))] shadow-[0_28px_90px_rgba(0,0,0,.75)] sm:rounded-[30px] sm:p-5">
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/15 sm:hidden" />
            <div className="flex items-center gap-3">
              <div className={`relative h-20 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-900 ${actionItem.media_type === 'person' ? 'w-16' : 'w-14'}`}><ResultImage item={actionItem} /></div>
              <div className="min-w-0 flex-1"><p className="text-[11px] font-black uppercase tracking-[.17em] text-zinc-400">Quick actions</p><h3 className="mt-1 break-words text-base font-black text-white">{getTitle(actionItem)}</h3><p className="mt-1 text-[11px] font-semibold text-zinc-400">{actionItem.media_type === 'person' ? getDepartment(actionItem).label : actionItem.media_type === 'tv' ? 'Series' : 'Film'}{actionItem.media_type !== 'person' ? ` · ${getYear(actionItem) || 'TBA'}` : ''}</p></div>
              <button type="button" onClick={() => setActionItem(null)} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05] text-zinc-400 transition hover:text-white ${FOCUS_RING}`} aria-label="Close quick actions"><X className="h-4 w-4" /></button>
            </div>

            {actionItem.media_type === 'person' ? (
              <div className="mt-5 grid grid-cols-2 gap-1.5">
                <button type="button" onClick={() => void toggleTalentFavorite(actionItem)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] ${favoriteTalentIds.has(String(actionItem.id)) ? 'border-rose-500/20 bg-rose-500/10 text-rose-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'} ${FOCUS_RING}`}><Heart className={`h-4 w-4 ${favoriteTalentIds.has(String(actionItem.id)) ? 'fill-current' : ''}`} /><span>{favoriteTalentIds.has(String(actionItem.id)) ? 'Unfavorite' : 'Favorite talent'}</span></button>
                <button type="button" onClick={() => { navigate(getRoute(actionItem)); setActionItem(null); }} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-3 text-[10px] font-bold text-zinc-300 active:scale-[0.98] ${FOCUS_RING}`}><ArrowUpRight className="h-4 w-4" /><span>Open profile</span></button>
              </div>
            ) : (
              (() => {
                const key = mediaKey(actionItem);
                const inWatchlist = watchlistKeys.has(key);
                const watched = historyKeys.has(key);
                const favorite = favoriteKeys.has(key);
                const inMyList = myListKeys.has(key);
                const actionBusy = busyAction?.endsWith(key);
                return (
                  <div className="mt-5 space-y-5">
                    <section>
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Library status</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button disabled={actionBusy} type="button" onClick={() => void toggleWatchlist(actionItem)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] disabled:opacity-50 ${inWatchlist ? 'border-blue-500/20 bg-blue-500/10 text-blue-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'} ${FOCUS_RING}`}>
                          {actionBusy && busyAction?.startsWith('watchlist') ? <Loader2 className="h-4 w-4 animate-spin" /> : inWatchlist ? <BookmarkMinus className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                          <span>{inWatchlist ? 'Remove Watchlist' : 'Add Watchlist'}</span>
                        </button>
                        <button disabled={actionBusy} type="button" onClick={() => openWatchEditor(actionItem, watched ? 'rewatch' : 'mark')} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] disabled:opacity-50 ${watched ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'} ${FOCUS_RING}`}>
                          <CalendarDays className="h-4 w-4" />
                          <span>{watched ? 'Add Rewatch' : 'Mark Watched'}</span>
                        </button>
                        <button disabled={actionBusy} type="button" onClick={() => openMyListPicker(actionItem)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] disabled:opacity-50 ${inMyList ? 'border-violet-500/20 bg-violet-500/10 text-violet-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'} ${FOCUS_RING}`}>
                          <ListChecks className="h-4 w-4" />
                          <span>Manage My List</span>
                        </button>
                      </div>
                    </section>
                    {watched && (
                      <section>
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Watch history</p>
                        <div className="space-y-1.5">
                          {getItemWatchedDates(actionItem).map((date, index) => (
                            <div key={`${date}-${index}`} className="flex items-center gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-2.5 py-2">
                              <CalendarDays className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              <span className="min-w-0 flex-1 text-[11px] font-bold text-zinc-300">{new Date(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}{index === getItemWatchedDates(actionItem).length - 1 ? ' · Latest' : ''}</span>
                              <button type="button" onClick={() => openWatchEditor(actionItem, 'edit', index)} className={`flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.05] hover:text-emerald-300 ${FOCUS_RING}`} aria-label="Edit watch date"><CalendarDays className="h-3.5 w-3.5" /></button>
                              <button type="button" onClick={() => void deleteWatchDate(actionItem, index)} className={`flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/[0.08] hover:text-rose-300 ${FOCUS_RING}`} aria-label="Delete watch date"><Trash2 className="h-3.5 w-3.5" /></button>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                    <section>
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Actions</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button disabled={actionBusy} type="button" onClick={() => void openQuickPeek(actionItem)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-3 text-[10px] font-bold text-zinc-300 active:scale-[0.98] disabled:opacity-50 ${FOCUS_RING}`}><Info className="h-4 w-4" /><span>Quick Peek</span></button>
                        <button type="button" onClick={() => { navigate(getRoute(actionItem)); setActionItem(null); }} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] px-2 py-3 text-[10px] font-bold text-zinc-300 active:scale-[0.98] ${FOCUS_RING}`}><ArrowUpRight className="h-4 w-4" /><span>Details</span></button>
                      </div>
                    </section>
                    <button type="button" onClick={() => void toggleFavorite(actionItem)} className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-3 text-xs font-bold active:scale-[0.99] ${favorite ? 'border-rose-500/20 bg-rose-500/10 text-rose-300' : 'border-white/10 bg-white/[0.05] text-white'} ${FOCUS_RING}`}>
                      <Heart className={`h-4 w-4 ${favorite ? 'fill-current' : ''}`} />
                      {favorite ? 'Remove Favorite' : 'Favorite'}
                    </button>
                  </div>
                );
              })()
            )}
          </motion.div>
        </div>,
        document.body,
      )}

      {watchEditor && createPortal(
        <div className="fixed inset-0 z-[10080] flex items-end justify-center sm:items-center sm:p-5">
          <button
            type="button"
            aria-label="Close date picker"
            onClick={() => setWatchEditor(null)}
            className="absolute inset-0 bg-[#000000] transition-opacity"
          />

          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="relative z-10 flex w-full max-w-[400px] flex-col overflow-hidden rounded-t-[32px] border border-white/[0.1] bg-[#0b0b0e]/95 backdrop-blur-3xl shadow-[0_30px_100px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.1)] sm:rounded-[32px]"
          >
            <div className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-white/15 sm:hidden" />

            <div className="relative flex shrink-0 items-center gap-3.5 overflow-hidden border-b border-white/[0.06] p-4 sm:p-5">
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-emerald-500/5 to-transparent" />
              <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-900 shadow-lg">
                <ResultImage item={watchEditor.item} />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
              </div>
              <div className="relative min-w-0 flex-1">
                <p className="truncate text-sm font-black tracking-tight text-white">{getTitle(watchEditor.item)}</p>
                <p className="mt-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                  <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {watchEditor.item.media_type === 'tv' ? 'Series' : 'Film'}
                  {getYear(watchEditor.item) ? ` · ${getYear(watchEditor.item)}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWatchEditor(null)}
                className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-400 transition-all hover:bg-white/10 hover:text-white active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5">
              {watchDateStep === 'root' ? (
                <div>
                  <div className="mb-4 px-1">
                    <p className="text-[11px] font-black uppercase tracking-[0.16em] text-emerald-400/75">
                      {watchEditor.mode === 'rewatch' ? 'Add rewatch' : watchEditor.mode === 'edit' ? 'Edit watch date' : 'Mark watched'}
                    </p>
                    <h3 className="mt-1 text-base font-black tracking-tight text-white">When did you watch it?</h3>
                    <p className="mt-1 text-[11px] font-medium text-zinc-400">Select a quick option or choose a specific date.</p>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={Boolean(busyAction?.startsWith('watchdate:'))}
                      onClick={() => void saveWatchDateAt(watchEditor.item, new Date(), watchEditor.mode, watchEditor.dateIndex)}
                      className="group flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition-all hover:border-white/15 hover:bg-white/[0.06] active:scale-[0.99] disabled:opacity-50"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 border border-white/5 text-zinc-400 transition-colors group-hover:border-emerald-400/20 group-hover:bg-emerald-400/10 group-hover:text-emerald-400">
                          <Clock className="h-4 w-4" />
                        </span>
                        <div>
                          <span className="block text-sm font-bold text-white group-hover:text-emerald-50">Just Now</span>
                          <span className="block text-[11px] font-medium text-zinc-400">{watchEditor.mode === 'rewatch' ? 'Add rewatch for today' : 'Mark as watched today'}</span>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-zinc-400 transition-all group-hover:translate-x-0.5 group-hover:text-emerald-400" />
                    </button>

                    {(() => {
                      const releaseDateStr = getDate(watchEditor.item);
                      const releaseDate = releaseDateStr ? new Date(`${releaseDateStr}T12:00:00`) : null;
                      const todayEnd = new Date();
                      todayEnd.setHours(23, 59, 59, 999);
                      const validRelease = releaseDate && !Number.isNaN(releaseDate.getTime()) && releaseDate <= todayEnd ? releaseDate : null;
                      return (
                        <button
                          type="button"
                          disabled={!validRelease || Boolean(busyAction?.startsWith('watchdate:'))}
                          onClick={() => { if (validRelease) void saveWatchDateAt(watchEditor.item, validRelease, watchEditor.mode, watchEditor.dateIndex); }}
                          className="group flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-left transition-all hover:border-white/15 hover:bg-white/[0.06] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-white/[0.08] disabled:hover:bg-white/[0.03]"
                        >
                          <div className="flex items-center gap-3">
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 border border-white/5 text-zinc-400 transition-colors group-hover:border-amber-400/20 group-hover:bg-amber-400/10 group-hover:text-amber-400">
                              <Calendar className="h-4 w-4" />
                            </span>
                            <div>
                              <span className="block text-sm font-bold text-white group-hover:text-amber-50">Release Date</span>
                              <span className="block text-[11px] font-medium text-zinc-400">{validRelease ? formatWatchDate(validRelease) : 'Unavailable'}</span>
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 text-zinc-400 transition-all group-hover:translate-x-0.5 group-hover:text-amber-400" />
                        </button>
                      );
                    })()}

                    <button
                      type="button"
                      onClick={() => setWatchDateStep('calendar')}
                      className="group flex w-full items-center justify-between rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.08] p-3.5 text-left transition-all hover:border-emerald-400/30 hover:bg-emerald-400/[0.12] active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 transition-colors">
                          <CalendarDays className="h-4 w-4" />
                        </span>
                        <div>
                          <span className="block text-sm font-bold text-emerald-100">Pick a Date</span>
                          <span className="block text-[11px] font-medium text-emerald-400/70">Open the calendar</span>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-emerald-500/50 transition-all group-hover:translate-x-0.5 group-hover:text-emerald-400" />
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    onClick={() => { setWatchDateStep('root'); setShowMonthYearPicker(false); }}
                    className="mb-2 flex items-center gap-1 text-[11px] font-bold text-zinc-400 hover:text-white transition-colors"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />Back
                  </button>

                  <div className="relative w-full overflow-hidden rounded-[32px] border border-white/10 bg-[#000000] shadow-[0_24px_80px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.1)]">
                    <div className="pointer-events-none absolute left-1/2 top-0 h-32 w-[80%] -translate-x-1/2 rounded-full bg-emerald-500/20 blur-[60px]" />

                    <div className="relative p-4">
                      <div className="mb-4 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setWatchDateMonth((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 backdrop-blur-md transition-all hover:bg-white/10 hover:text-white active:scale-95"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowMonthYearPicker(!showMonthYearPicker)}
                          className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2 transition hover:bg-white/5 active:scale-[0.98]"
                        >
                          <span className="text-lg font-black tracking-wide text-white">
                            {watchDateMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                          </span>
                          <ChevronDown className={`h-4 w-4 text-emerald-500 transition-transform duration-300 ${showMonthYearPicker ? 'rotate-180' : ''}`} />
                        </button>

                        <button
                          type="button"
                          disabled={watchDateMonth.getFullYear() >= new Date().getFullYear() && watchDateMonth.getMonth() >= new Date().getMonth()}
                          onClick={() => setWatchDateMonth((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 backdrop-blur-md transition-all hover:bg-white/10 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>

                      <AnimatePresence>
                        {showMonthYearPicker && (
                          <>
                            <div className="fixed inset-0 z-40" onClick={() => setShowMonthYearPicker(false)} />
                            <motion.div
                              initial={{ opacity: 0, y: -10, scale: 0.95 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -10, scale: 0.95 }}
                              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                              className="absolute left-4 right-4 top-[64px] z-50 overflow-hidden rounded-3xl border border-white/10 bg-[#000000] shadow-[0_30px_60px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.1)]"
                            >
                              <div className="p-3">
                                <div className="mb-2 flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                                        className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition-all duration-200 ${isYearActive
                                          ? 'bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.4)]'
                                          : isYearDisabled
                                            ? 'cursor-not-allowed text-zinc-700'
                                            : 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white'
                                          }`}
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
                                          setShowMonthYearPicker(false);
                                        }}
                                        className={`rounded-xl py-2.5 text-xs font-bold transition-all duration-200 active:scale-95 ${isMonthActive
                                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                          : isMonthDisabled
                                            ? 'cursor-not-allowed text-zinc-700'
                                            : 'bg-white/[0.02] text-zinc-400 border border-transparent hover:bg-white/[0.08] hover:text-white'
                                          }`}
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

                      <div className="mb-2 grid grid-cols-7 gap-1 text-center">
                        {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((day, index) => (
                          <span key={`${day}-${index}`} className="py-1 text-[11px] font-bold uppercase tracking-[0.15em] text-zinc-400">
                            {day}
                          </span>
                        ))}
                      </div>

                      <div className="grid grid-cols-7 gap-y-1.5 gap-x-1 text-center">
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
                              className={`group relative mx-auto flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-semibold transition-all duration-300 ${selected
                                ? 'bg-emerald-500 text-zinc-950 shadow-[0_0_20px_rgba(16,185,129,0.6)] scale-110 z-10 font-black'
                                : outsideMonth
                                  ? 'text-zinc-400 hover:bg-white/5'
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

                    <div className="border-t border-white/5 bg-white/[0.01] p-3">
                      <button
                        type="button"
                        disabled={Boolean(busyAction?.startsWith('watchdate:'))}
                        onClick={() => void saveWatchDateAt(watchEditor.item, keyToDate(watchDateSelectedKey), watchEditor.mode, watchEditor.dateIndex)}
                        className="flex w-full items-center justify-between rounded-2xl bg-zinc-900 border border-white/10 px-4 py-3 transition hover:bg-zinc-800 active:scale-[0.98] group disabled:opacity-50"
                      >
                        <div className="flex flex-col items-start">
                          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-400">Selected Date</span>
                          <span className="text-sm font-black text-white">{formatWatchDate(keyToDate(watchDateSelectedKey))}</span>
                        </div>
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-transform group-hover:scale-110 group-active:scale-95">
                          {busyAction?.startsWith('watchdate:') ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4 stroke-[3]" />}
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

      {quickPeekItem && createPortal(
        <div className="fixed inset-0 z-[10055] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" aria-label="Close Quick Peek" onClick={() => setQuickPeekItem(null)} className="absolute inset-0 bg-black/65 backdrop-blur-md" />
          <motion.div initial={{ y: 60, opacity: 0, scale: .985 }} animate={{ y: 0, opacity: 1, scale: 1 }} className="relative z-10 max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-[32px] border border-white/[0.1] bg-[#0b0b0e]/92 backdrop-blur-3xl shadow-[0_28px_90px_rgba(0,0,0,.8)] sm:rounded-[30px]">
            <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-white/15 sm:hidden" />
            <div className="relative h-44 overflow-hidden sm:h-56">
              {backdropUrl(quickPeekDetails?.backdropPath || quickPeekItem.backdrop_path) ? <img src={backdropUrl(quickPeekDetails?.backdropPath || quickPeekItem.backdrop_path)!} alt="" className="h-full w-full object-cover opacity-55" /> : <div className="h-full w-full bg-gradient-to-br from-zinc-900 to-[#000000]" />}
              <div className="absolute inset-0 bg-gradient-to-t from-[#000000] via-[#000000]/45 to-black/15" />
              <button type="button" onClick={() => setQuickPeekItem(null)} className={`absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-black/55 text-zinc-300 backdrop-blur-xl ${FOCUS_RING}`} aria-label="Close Quick Peek"><X className="h-4 w-4" /></button>
              <div className="absolute inset-x-4 bottom-4 flex items-end gap-3 sm:inset-x-5">
                <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-900 shadow-xl"><ResultImage item={quickPeekItem} /></div>
                <div className="min-w-0 flex-1"><p className="text-[11px] font-black uppercase tracking-[.18em] text-cyan-300/70">Quick Peek</p><h2 className="mt-1 line-clamp-2 text-xl font-black tracking-tight text-white sm:text-2xl">{getTitle(quickPeekItem)}</h2><div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-zinc-400"><span>{quickPeekDetails?.year || getYear(quickPeekItem) || 'TBA'}</span><TmdbRatingBadge rating={quickPeekDetails?.rating || quickPeekItem.vote_average} />{userRatings.get(mediaKey(quickPeekItem)) !== undefined && <UserRatingBadge rating={userRatings.get(mediaKey(quickPeekItem))} />}</div></div>
              </div>
            </div>

            <div className="p-4 pb-[max(18px,env(safe-area-inset-bottom))] sm:p-5">
              {quickPeekLoading ? <div className="flex h-36 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-cyan-400" /></div> : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
                    <div className="flex items-center gap-2"><MiniStatusCluster favorite={favoriteKeys.has(mediaKey(quickPeekItem))} watched={historyKeys.has(mediaKey(quickPeekItem))} inMyList={myListKeys.has(mediaKey(quickPeekItem))} inWatchlist={watchlistKeys.has(mediaKey(quickPeekItem))} /><span className="text-[11px] font-black uppercase tracking-[.13em] text-zinc-400">Your library</span></div>
                    <ProviderStrip providers={quickPeekDetails?.providers || providers.get(mediaKey(quickPeekItem)) || []} />
                  </div>

                  <div className="mt-4 flex flex-wrap gap-1.5">{(quickPeekDetails?.genres || getGenres(quickPeekItem, 5)).map((genre) => <span key={genre} className="rounded-full border border-white/[0.07] bg-white/[0.03] px-2.5 py-1 text-[11px] font-bold text-zinc-400">{genre}</span>)}</div>
                  <p className="mt-4 text-[12px] leading-6 text-zinc-400 sm:text-[13px]">{quickPeekDetails?.overview || quickPeekItem.overview || 'No overview available yet.'}</p>

                  {showQuickPeekTrailer && quickPeekDetails?.trailerKey && (
                    <div className="mt-4 aspect-video overflow-hidden rounded-2xl border border-white/[0.08] bg-black"><iframe src={`https://www.youtube.com/embed/${quickPeekDetails.trailerKey}?autoplay=1&modestbranding=1&rel=0&playsinline=1`} title={`${getTitle(quickPeekItem)} trailer`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen className="h-full w-full" /></div>
                  )}

                  <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {quickPeekDetails?.trailerKey && <button type="button" onClick={() => setShowQuickPeekTrailer((current) => !current)} className={`flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-cyan-400/15 bg-cyan-400/[0.06] px-3 text-[11px] font-black text-cyan-300 ${FOCUS_RING}`}><Play className="h-4 w-4 fill-current" />{showQuickPeekTrailer ? 'Hide trailer' : 'Trailer'}</button>}
                    <button type="button" onClick={() => void toggleFavorite(quickPeekItem)} className={`flex min-h-12 items-center justify-center gap-2 rounded-2xl border px-3 text-[11px] font-black ${favoriteKeys.has(mediaKey(quickPeekItem)) ? 'border-rose-400/20 bg-rose-400/10 text-rose-300' : 'border-white/[0.08] bg-white/[0.035] text-zinc-300'} ${FOCUS_RING}`}><Heart className={`h-4 w-4 ${favoriteKeys.has(mediaKey(quickPeekItem)) ? 'fill-current' : ''}`} />Favorite</button>
                    <button type="button" onClick={() => openMyListPicker(quickPeekItem)} className={`flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-violet-400/15 bg-violet-400/[0.055] px-3 text-[11px] font-black text-violet-300 ${FOCUS_RING}`}><ListChecks className="h-4 w-4" />Manage List</button>
                    <button type="button" onClick={() => { navigate(getRoute(quickPeekItem)); setQuickPeekItem(null); }} className={`flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-white/[0.1] bg-white/[0.05] px-3 text-[11px] font-black text-white ${FOCUS_RING}`}><ArrowUpRight className="h-4 w-4" />Details</button>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </div>,
        document.body,
      )}

      {showFolderPicker && folderPickerItem && createPortal(
        <div className="fixed inset-0 z-[10060] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" aria-label="Close My List picker" onClick={() => { setShowFolderPicker(false); setFolderPickerItem(null); }} className="absolute inset-0 bg-black/65 backdrop-blur-md" />
          <motion.div initial={{ y: 55, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="relative z-10 flex max-h-[75dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[32px] border border-white/[0.1] bg-[#0b0b0e]/92 backdrop-blur-3xl shadow-[0_28px_90px_rgba(0,0,0,.75)] sm:rounded-[30px]">
            <div className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-white/15 sm:hidden" />
            <div className="flex items-center justify-between border-b border-white/[0.07] p-4 sm:p-5">
              <div><p className="text-[11px] font-black uppercase tracking-[.18em] text-violet-400/80">My List</p><h3 className="mt-1 text-base font-black text-white">Manage List</h3><p className="mt-0.5 text-[11px] text-zinc-400">Add or remove this title from your collections.</p></div>
              <button type="button" onClick={() => { setShowFolderPicker(false); setFolderPickerItem(null); }} className={`flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.1] bg-white/[0.05] text-zinc-400 ${FOCUS_RING}`} aria-label="Close Manage List"><X className="h-4 w-4" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
              {myListFolders.length ? (
                <div className="space-y-2">
                  {myListFolders.map((folder) => {
                    const key = mediaKey(folderPickerItem);
                    const inFolder = myListFolderKeys.get(folder.id)?.has(key) ?? false;
                    const updating = busyAction === `mylist:${key}:${folder.id}`;
                    return (
                      <button key={folder.id} type="button" disabled={folder.smartList || updating} onClick={() => void toggleItemInFolder(folderPickerItem, folder)} className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition active:scale-[.99] disabled:cursor-not-allowed ${folder.smartList ? 'border-white/[0.05] bg-white/[0.02] opacity-50' : inFolder ? 'border-violet-400/20 bg-violet-500/10 hover:bg-violet-500/[0.14]' : 'border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.055]'} ${FOCUS_RING}`}>
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${folder.smartList ? 'border-violet-400/10 bg-violet-500/[0.05] text-violet-500' : inFolder ? 'border-violet-400/25 bg-violet-500/15 text-violet-200' : 'border-white/[0.07] bg-zinc-900 text-zinc-400'}`}>{updating ? <Loader2 className="h-4 w-4 animate-spin" /> : folder.smartList ? <SlidersHorizontal className="h-4 w-4" /> : inFolder ? <Check className="h-4 w-4 stroke-[3]" /> : <ListChecks className="h-4 w-4" />}</span>
                        <span className="min-w-0 flex-1"><span className="block break-words text-xs font-bold text-zinc-200">{folder.name}</span><span className="mt-0.5 block text-[11px] text-zinc-400">{folder.smartList ? 'Smart List · rule controlled' : inFolder ? 'In this list' : 'Not in this list'}</span></span>
                        {!folder.smartList && <span className={`text-[11px] font-black uppercase tracking-[.12em] ${inFolder ? 'text-violet-300' : 'text-zinc-400'}`}>{inFolder ? 'Remove' : 'Add'}</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="py-10 text-center"><ListChecks className="mx-auto h-6 w-6 text-zinc-700" /><p className="mt-3 text-xs font-black text-zinc-300">No collections yet</p><p className="mt-1 text-[11px] text-zinc-400">Create a list from My List first.</p></div>
              )}
            </div>
          </motion.div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default SearchResults;