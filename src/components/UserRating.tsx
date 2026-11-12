import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Award, Calendar, Check, ChevronDown, Clapperboard, Copy, Download, Eye, Flame, Heart, Image as ImageIcon, Link2, Loader2, Pencil, RotateCcw, Search, Share2, Sparkles, Star, Trash2, Tv, Tv2, Film, X, Settings2, Type, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toPng } from "html-to-image";
import axios from "axios";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { collection, deleteDoc, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../firebase.ts";
import { RatedMovie } from "./Recommendation.tsx";

type MediaTypeFilter = "movie" | "tv";
type SortKey = "highest" | "lowest" | "recent" | "year" | "az";
type RatingRange = "all" | "10" | "9+" | "8+" | "7+";
type DecadeFilter = "all" | "2020s" | "2010s" | "2000s" | "older";

type RatedMovieExt = RatedMovie & {
  releaseDate?: string;
  release_date?: string;
  firstAirDate?: string;
  first_air_date?: string;
  year?: string | number;
  ratedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  favorite?: boolean;
  movieId?: string | number;
  mediaId?: string | number;
  tmdbId?: string | number;
  vote_average?: number;
};

type SharePayload = {
  item: RatedMovieExt;
  year: string;
  posterUrl: string;
};

type ShareMediaImage = {
  file_path: string;
  vote_count?: number;
  vote_average?: number;
  aspect_ratio?: number;
  width?: number;
  height?: number;
};

type ArtworkTab = "poster" | "backdrop";
type MovieShareTheme = 'minimal' | 'cinematic' | 'poster' | 'backdrop';

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";
const tmdbAPIKey = "859afbb4b98e3b467da9c99ac390e950";
const releaseYearCache = new Map<string, string>();

const sortOptions: { key: SortKey; label: string }[] = [
  { key: "highest", label: "Highest Rated" },
  { key: "lowest", label: "Lowest Rated" },
  { key: "recent", label: "Recently Rated" },
  { key: "year", label: "Release Year" },
  { key: "az", label: "A–Z" },
];

const ratingOptions: RatingRange[] = ["all", "10", "9+", "8+", "7+"];
const decadeOptions: { key: DecadeFilter; label: string }[] = [
  { key: "all", label: "All decades" },
  { key: "2020s", label: "2020s" },
  { key: "2010s", label: "2010s" },
  { key: "2000s", label: "2000s" },
  { key: "older", label: "Older" },
];

const tabVariants = {
  initial: { opacity: 0, y: 14 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] },
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } },
};

const gridItemVariants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] } },
};

const getPosterUrl = (path: string | null) => {
  if (!path) return "";
  if (path.startsWith("http")) return path;
  if (path.startsWith("//")) return `https:${path}`;
  return `https://image.tmdb.org/t/p/w780${path.startsWith("/") ? "" : "/"}${path}`;
};

const normalizeShareImageUrl = (value?: string | null, size = "original") => {
  if (!value) return "";
  if (/^(https?:|data:|blob:)/i.test(value)) return value;
  const path = value.startsWith("/") ? value : `/${value}`;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
};

const uniqueUrls = (urls: string[]) => Array.from(new Set(urls.filter(Boolean)));

const preloadImage = (src?: string) =>
  new Promise<void>((resolve) => {
    if (!src) {
      resolve();
      return;
    }
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve();
    image.onerror = () => resolve();
    image.src = src;
  });

const ExactRatingStars = ({ rating, size = 18, gap = 3 }: { rating: number; size?: number; gap?: number }) => (
  <div className="flex items-center" style={{ gap }}>
    {Array.from({ length: 10 }, (_, index) => {
      const starNumber = index + 1;
      const fill = rating >= starNumber ? 1 : rating >= starNumber - 0.5 ? 0.5 : 0;
      return (
        <div key={starNumber} className="relative shrink-0" style={{ width: size, height: size }}>
          <Star className="absolute inset-0 text-white/20 fill-white/[0.08]" style={{ width: size, height: size }} strokeWidth={1.7} />
          {fill > 0 && (
            <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star className="absolute left-0 top-0 text-amber-300 fill-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,0.34)]" style={{ width: size, height: size, maxWidth: "none" }} strokeWidth={1.7} />
            </div>
          )}
        </div>
      );
    })}
  </div>
);

const getMediaType = (item: RatedMovieExt): MediaTypeFilter => {
  const rawType = String(item.mediaType || "").toLowerCase();
  if (rawType === "tv" || rawType === "series") return "tv";
  if (/^tv[-_]/i.test(String(item.id))) return "tv";
  return "movie";
};

const getTmdbId = (item: RatedMovieExt) => {
  const candidates = [item.movieId, item.mediaId, item.tmdbId, item.id];
  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue;
    const raw = String(candidate).trim();
    const prefixed = raw.match(/^(?:movie|tv)[-_](\d+)$/i);
    const numeric = prefixed?.[1] ?? (/^\d+$/.test(raw) ? raw : null);
    if (numeric && Number(numeric) > 0) return numeric;
  }
  return String(item.id);
};

const mediaKey = (item: RatedMovieExt) => `${getMediaType(item)}-${getTmdbId(item)}`;

const extractRawDate = (item: RatedMovieExt) =>
  item.releaseDate || item.release_date || item.firstAirDate || item.first_air_date || undefined;

const getYearFromDate = (value: unknown) => {
  if (!value) return null;
  const match = String(value).match(/(19|20)\d{2}/);
  return match?.[0] ?? null;
};

const getYearFromTmdbDetails = (mediaType: MediaTypeFilter, data: any) => {
  const primary = mediaType === "tv"
    ? data?.first_air_date || data?.last_air_date
    : data?.release_date;
  const primaryYear = getYearFromDate(primary);
  if (primaryYear) return primaryYear;

  if (mediaType === "movie") {
    const dates = (data?.release_dates?.results || [])
      .flatMap((entry: any) => entry?.release_dates || [])
      .map((entry: any) => entry?.release_date)
      .map(getYearFromDate)
      .filter(Boolean) as string[];
    if (dates.length) return dates.sort()[0];
  }

  if (mediaType === "tv") {
    const seasonYears = (data?.seasons || [])
      .filter((season: any) => Number(season?.season_number) > 0)
      .map((season: any) => getYearFromDate(season?.air_date))
      .filter(Boolean) as string[];
    if (seasonYears.length) return seasonYears.sort()[0];
  }

  return null;
};

const normalizePosterPath = (value: unknown) => {
  if (!value) return "";
  const raw = String(value).trim();
  if (!raw) return "";
  const match = raw.match(/image\.tmdb\.org\/t\/p\/(?:w\d+|original)(\/[^?]+)/i);
  const path = match?.[1] || raw;
  return path.startsWith("/") ? path : `/${path.replace(/^\/+/, "")}`;
};

const requestTmdb = async (url: string, params: Record<string, unknown>) => {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await axios.get(url, { params, timeout: 12000 });
    } catch (error: any) {
      lastError = error;
      const status = Number(error?.response?.status || 0);
      if (attempt === 0 && (status === 429 || status >= 500 || status === 0)) {
        await new Promise((resolve) => window.setTimeout(resolve, 350));
        continue;
      }
      break;
    }
  }
  throw lastError;
};

const pickBestSearchResult = (item: RatedMovieExt, mediaType: MediaTypeFilter, results: any[]) => {
  if (!results.length) return null;
  const targetTitle = getDisplayTitle(item).trim().toLowerCase();
  const targetPoster = normalizePosterPath(item.posterPath);

  const scored = results
    .filter((result) => !result?.media_type || result.media_type === mediaType)
    .map((result) => {
      const resultTitle = String(mediaType === "tv" ? result?.name || result?.original_name : result?.title || result?.original_title).trim().toLowerCase();
      const resultPoster = normalizePosterPath(result?.poster_path);
      let score = 0;
      if (targetPoster && resultPoster === targetPoster) score += 100;
      if (resultTitle === targetTitle) score += 40;
      if (resultTitle.includes(targetTitle) || targetTitle.includes(resultTitle)) score += 12;
      score += Math.min(10, Number(result?.popularity || 0) / 20);
      return { result, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.result || results[0];
};

const fetchReleaseYearFromTmdb = async (item: RatedMovieExt) => {
  const mediaType = getMediaType(item);
  const tmdbId = getTmdbId(item);

  if (/^\d+$/.test(tmdbId)) {
    try {
      const response = await requestTmdb(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}`, {
        api_key: tmdbAPIKey,
        language: "en-US",
        ...(mediaType === "movie" ? { append_to_response: "release_dates" } : {}),
      });
      const year = getYearFromTmdbDetails(mediaType, response.data);
      if (year) return year;
    } catch {
    }
  }

  try {
    const response = await requestTmdb(`https://api.themoviedb.org/3/search/${mediaType}`, {
      api_key: tmdbAPIKey,
      language: "en-US",
      query: getDisplayTitle(item),
      include_adult: false,
    });
    const matched = pickBestSearchResult(item, mediaType, response.data?.results || []);
    const year = getYearFromDate(mediaType === "tv" ? matched?.first_air_date : matched?.release_date);
    if (year) return year;
  } catch {
  }

  try {
    const response = await requestTmdb("https://api.themoviedb.org/3/search/multi", {
      api_key: tmdbAPIKey,
      language: "en-US",
      query: getDisplayTitle(item),
      include_adult: false,
    });
    const matched = pickBestSearchResult(item, mediaType, response.data?.results || []);
    return getYearFromDate(mediaType === "tv" ? matched?.first_air_date : matched?.release_date);
  } catch {
    return null;
  }
};

const extractRatedAt = (item: RatedMovieExt) => item.ratedAt || item.updatedAt || item.createdAt || "";

const getDisplayTitle = (item: RatedMovieExt) => item.title || (item as RatedMovieExt & { name?: string }).name || "Untitled";

const extractYearNumber = (year: string) => {
  const value = Number(year);
  return Number.isFinite(value) ? value : 0;
};

const decadeMatch = (year: string, decade: DecadeFilter) => {
  const value = extractYearNumber(year);
  if (!value) return decade === "all";
  if (decade === "2020s") return value >= 2020;
  if (decade === "2010s") return value >= 2010 && value < 2020;
  if (decade === "2000s") return value >= 2000 && value < 2010;
  if (decade === "older") return value < 2000;
  return true;
};

const ratingRangeMatch = (rating: number, range: RatingRange) => {
  if (range === "all") return true;
  if (range === "10") return rating >= 10;
  if (range === "9+") return rating >= 9;
  if (range === "8+") return rating >= 8;
  if (range === "7+") return rating >= 7;
  return true;
};

const LoadingPoster = ({ className = "" }: { className?: string }) => (
  <div className={`absolute inset-0 overflow-hidden bg-zinc-900 ${className}`}>
    <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.8s_infinite] bg-gradient-to-r from-transparent via-white/10 to-transparent" />
  </div>
);

const useTmdbArtwork = (
  open: boolean,
  movieId: number | undefined,
  mediaType: 'movie' | 'tv',
  posterPath?: string | null,
  backdropPath?: string | null,
) => {
  const [selectedPoster, setSelectedPoster] = useState('');
  const [selectedBackdrop, setSelectedBackdrop] = useState('');
  const [posterVariants, setPosterVariants] = useState<ShareMediaImage[]>([]);
  const [backdropVariants, setBackdropVariants] = useState<ShareMediaImage[]>([]);
  const [baseBackdrop, setBaseBackdrop] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelectedPoster(normalizeShareImageUrl(posterPath));
    setSelectedBackdrop(normalizeShareImageUrl(backdropPath));
  }, [open, posterPath, backdropPath]);

  useEffect(() => {
    if (!open || !movieId) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const [detailsRes, imagesRes] = await Promise.all([
          requestTmdb(`https://api.themoviedb.org/3/${mediaType}/${movieId}`, { api_key: tmdbAPIKey, language: 'en-US' }),
          requestTmdb(`https://api.themoviedb.org/3/${mediaType}/${movieId}/images`, { api_key: tmdbAPIKey, include_image_language: 'en,null' }),
        ]);
        if (cancelled) return;

        const details = detailsRes.data || {};
        const images = imagesRes.data || {};
        const rank = (items: ShareMediaImage[]) =>
          [...items].sort((a, b) => {
            const aScore = (a.vote_average || 0) * 100 + (a.vote_count || 0) * 4 + ((a.width || 0) * (a.height || 0)) / 1000000;
            const bScore = (b.vote_average || 0) * 100 + (b.vote_count || 0) * 4 + ((b.width || 0) * (b.height || 0)) / 1000000;
            return bScore - aScore;
          });

        const posters = rank(Array.isArray(images.posters) ? images.posters : []);
        const backdrops = rank(Array.isArray(images.backdrops) ? images.backdrops : []);
        const detailsPoster = normalizeShareImageUrl(details.poster_path);
        const detailsBackdrop = normalizeShareImageUrl(details.backdrop_path);

        setPosterVariants(posters);
        setBackdropVariants(backdrops);
        setBaseBackdrop(detailsBackdrop);
        setSelectedPoster((current) => current || detailsPoster || normalizeShareImageUrl(posterPath));
        setSelectedBackdrop((current) => current || detailsBackdrop || normalizeShareImageUrl(backdrops[0]?.file_path));
      } catch {
        if (!cancelled) setBaseBackdrop('');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [open, movieId, mediaType, posterPath, backdropPath]);

  const posterChoices = useMemo(
    () => uniqueUrls([normalizeShareImageUrl(posterPath), ...posterVariants.map((item) => normalizeShareImageUrl(item.file_path))]),
    [posterPath, posterVariants],
  );
  const backdropChoices = useMemo(
    () => uniqueUrls([baseBackdrop, ...backdropVariants.map((item) => normalizeShareImageUrl(item.file_path))]),
    [baseBackdrop, backdropVariants],
  );

  const previewPoster = selectedPoster || posterChoices[0] || '';
  const previewBackdrop = selectedBackdrop || backdropChoices[0] || previewPoster;

  const randomize = () => {
    const pick = (items: string[], current: string) => {
      const pool = items.slice(0, 14).filter((item) => item !== current);
      return pool.length ? pool[Math.floor(Math.random() * pool.length)] : current || items[0] || '';
    };
    setSelectedPoster((current) => pick(posterChoices, current));
    setSelectedBackdrop((current) => pick(backdropChoices, current));
  };

  const reset = () => {
    setSelectedPoster(normalizeShareImageUrl(posterPath) || posterChoices[0] || '');
    setSelectedBackdrop(normalizeShareImageUrl(backdropPath) || baseBackdrop || backdropChoices[0] || '');
  };

  return {
    poster: previewPoster,
    backdrop: previewBackdrop,
    setPoster: setSelectedPoster,
    setBackdrop: setSelectedBackdrop,
    posterChoices,
    backdropChoices,
    randomize,
    reset,
    loading,
  };
};

const ArtworkPickerModal = ({
  open,
  onClose,
  tab,
  choices,
  currentUrl,
  onSelect,
  onRandomize,
  onReset,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  tab: ArtworkTab;
  choices: string[];
  currentUrl: string;
  onSelect: (url: string) => void;
  onRandomize: () => void;
  onReset: () => void;
  loading: boolean;
}) => {
  if (!open) return null;
  const isPoster = tab === 'poster';

  return createPortal(
    <div className="fixed inset-0 z-[10080] flex items-end justify-center bg-black/80 p-0 backdrop-blur-lg sm:items-center sm:p-5" onClick={onClose}>
      <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} onClick={(event) => event.stopPropagation()} className="flex h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[30px] border border-white/15 bg-zinc-950 shadow-2xl sm:h-[80vh] sm:rounded-[32px]">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
          <div>
            <h3 className="text-sm font-black text-white">Choose {isPoster ? 'Poster' : 'Backdrop'}</h3>
            <p className="text-[10px] text-white/40">{choices.length} TMDB images available</p>
          </div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/60 hover:text-white"><X className="h-4 w-4" /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
          {loading ? (
            <div className="flex h-full items-center justify-center gap-2 text-xs text-white/50"><Loader2 className="h-4 w-4 animate-spin text-amber-300" />Loading artwork…</div>
          ) : choices.length ? (
            <div className={isPoster ? 'grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3 md:grid-cols-5' : 'grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3'}>
              {choices.map((url) => {
                const selected = currentUrl === url;
                return (
                  <button
                    key={url}
                    type="button"
                    onClick={() => onSelect(url)}
                    className={`relative overflow-hidden rounded-xl border bg-zinc-900 transition active:scale-[0.98] ${isPoster ? 'aspect-[2/3]' : 'aspect-video'} ${selected ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-white/10 hover:border-white/30'}`}
                  >
                    <img src={url.replace('/original/', isPoster ? '/w342/' : '/w500/')} alt="" loading="lazy" className="h-full w-full object-cover" />
                    {selected && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-black"><Check className="h-3.5 w-3.5 stroke-[3]" /></span>}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center"><ImageIcon className="mb-2 h-8 w-8 text-white/20" /><p className="text-xs font-medium text-white/60">No additional images found</p></div>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-white/10 px-3 py-3 sm:px-5">
          <button type="button" onClick={onReset} className="flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-[10px] font-bold text-white/55"><RotateCcw className="h-3.5 w-3.5" />Reset</button>
          <button type="button" onClick={onRandomize} className="flex h-9 items-center gap-1.5 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 text-[10px] font-black text-amber-300"><Sparkles className="h-3.5 w-3.5" />Randomize</button>
          <button type="button" onClick={onClose} className="ml-auto h-9 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 text-[10px] font-black text-black">Done</button>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
};

const UserRatingShareSheet = ({
  open,
  onClose,
  movieId,
  title,
  posterPath,
  backdropPath,
  genres,
  releaseDate,
  userRating,
  userName,
  userAvatar,
  userHandle,
  lastWatched,
  isFavorite = false,
  mediaType = 'movie',
}: {
  open: boolean;
  onClose: () => void;
  movieId?: number;
  title: string;
  posterPath?: string | null;
  backdropPath?: string | null;
  genres: string[];
  releaseDate: string;
  userRating?: number | null;
  userName?: string;
  userAvatar?: string | null;
  userHandle?: string;
  lastWatched?: string | null;
  isFavorite?: boolean;
  mediaType?: 'movie' | 'tv';
}) => {
  const [theme, setTheme] = useState<MovieShareTheme>('cinematic');
  const [downloading, setDownloading] = useState(false);
  const [artworkSelector, setArtworkSelector] = useState<ArtworkTab | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const artwork = useTmdbArtwork(open, movieId, mediaType, posterPath, backdropPath);

  const hasUserRating = userRating !== null && userRating !== undefined && Number.isFinite(userRating);
  const handle = userHandle || userName?.toLowerCase().replace(/\s/g, '') || 'user';
  const MediumIcon = mediaType === 'tv' ? Tv2 : Clapperboard;

  const GRAIN = {
    backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='grain'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23grain)' opacity='0.9'/%3E%3C/svg%3E")`,
  };

  const redGrainBg = `radial-gradient(ellipse 70% 50% at 25% 15%, rgba(200, 35, 30, 0.75), transparent 60%), radial-gradient(ellipse 80% 60% at 80% 25%, rgba(150, 20, 18, 0.85), transparent 55%), radial-gradient(ellipse 90% 70% at 40% 78%, rgba(220, 50, 40, 0.9), transparent 60%), radial-gradient(ellipse 70% 60% at 90% 85%, rgba(160, 25, 22, 0.8), transparent 55%), radial-gradient(ellipse 60% 50% at 10% 88%, rgba(180, 30, 25, 0.85), transparent 55%), linear-gradient(135deg, #2a0505 0%, #0a0101 50%, #1a0303 100%)`;

  const downloadCard = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      await Promise.all([
        preloadImage(artwork.poster),
        preloadImage(artwork.backdrop),
        preloadImage(userAvatar || '/user-icon.jpg'),
        preloadImage('/Cinescape_Logo.svg'),
        preloadImage('/Cinescape_Wordmark.svg'),
      ]);
      const dataUrl = await toPng(cardRef.current, { cacheBust: true, pixelRatio: 1, width: 1080, height: 1920 });
      const link = document.createElement('a');
      link.download = `${title || 'Cinescape'}-share.png`;
      link.href = dataUrl;
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  if (!open || !hasUserRating) return null;

  return (
    <>
      {createPortal(
        <div className="fixed inset-0 z-[10060] flex items-end justify-center bg-black/80 backdrop-blur-xl sm:items-center sm:p-5">
          <button type="button" aria-label="Close share sheet" onClick={onClose} className="absolute inset-0" />
          <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} className="relative z-10 flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[28px] border border-white/10 bg-zinc-950 shadow-2xl sm:rounded-[28px]">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
              <div>
                <h2 className="text-sm font-black text-white">Share rating card</h2>
                <p className="mt-0.5 text-[10px] text-white/40">Create a cinematic card for {title}</p>
              </div>
              <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white/60"><X className="h-4 w-4" /></button>
            </div>

            <div className="grid min-h-0 flex-1 overflow-y-auto sm:grid-cols-[minmax(0,1fr)_300px]">
              <div className="flex items-center justify-center bg-black/30 p-4 sm:p-6">
                <div className={`relative aspect-[9/16] w-full max-w-[270px] overflow-hidden rounded-2xl ${theme === 'minimal' ? 'bg-black' : 'bg-black'}`}>

                  {theme === 'minimal' ? (
                    <div className="absolute inset-0 bg-[#0a0202]">
                      <div className="absolute inset-0" style={{ background: redGrainBg }} />
                      <div className="absolute inset-0 mix-blend-overlay opacity-60" style={GRAIN} />
                      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 18%, rgba(0,0,0,0.82) 100%)' }} />

                      <div className="absolute inset-0 flex flex-col p-5 justify-between">
                        <div className="flex justify-between items-start">
                          <div className="bg-black/60 p-1.5 rounded-xl backdrop-blur-md border border-white/10 shadow-lg">
                            <img src="/Cinescape_Logo.svg" alt="Logo" className="h-6 w-6 object-contain" />
                          </div>
                          <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-3 object-contain opacity-80 brightness-0 invert" />
                        </div>

                        <div className="flex flex-col items-start mt-auto">
                          <img src={artwork.poster} alt="" className="w-24 aspect-[2/3] object-cover rounded-xl shadow-2xl border border-white/10" />
                          <h3 className="mt-4 text-2xl font-bold leading-tight text-white line-clamp-2 drop-shadow-sm">{title}</h3>
                          <p className="mt-1 text-[11px] font-medium text-white/70">
                            {releaseDate?.slice(0, 4)} · {genres[0] || (mediaType === 'tv' ? 'TV Show' : 'Movie')}
                          </p>
                          {hasUserRating && (
                            <div className="mt-2 flex items-center gap-1.5">
                              <Star className="h-4 w-4 fill-amber-400 text-amber-400 drop-shadow-[0_0_10px_rgba(251,191,36,1)]" />
                              <span className="text-[13px] font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]">{userRating!.toFixed(1)}</span>
                              {isFavorite && <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500 drop-shadow-[0_0_8px_rgba(244,63,94,0.6)]" />}
                            </div>
                          )}
                          {lastWatched && (
                            <div className="mt-3">
                              <p className="text-[8px] font-bold uppercase tracking-[0.2em] text-white/50">Last Watched</p>
                              <p className="mt-0.5 text-[11px] font-semibold text-white/90">{lastWatched}</p>
                            </div>
                          )}
                        </div>

                        <div className="mt-6 flex items-center gap-2">
                          {userAvatar ? (
                            <img src={userAvatar} alt="" className="w-7 h-7 rounded-full object-cover border border-white/20 shadow-sm" />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-[10px] font-bold text-white shadow-sm">{userName?.charAt(0) || 'U'}</div>
                          )}
                          <div>
                            <p className="text-[10px] font-bold text-white">{userName || 'User'}</p>
                            <p className="text-[8px] text-white/50">@{handle}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : theme === 'cinematic' ? (
                    <div className="absolute inset-0 bg-black">
                      <img src={artwork.backdrop} alt="" className="absolute inset-0 w-full h-full object-cover opacity-50 blur-xl" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent" />

                      <div className="relative z-10 flex flex-col h-full p-6 items-center justify-between">
                        <div className="w-full flex justify-between items-center mb-4">
                          <div className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 backdrop-blur-md border border-white/20">
                            <MediumIcon className="h-3 w-3 text-white" />
                            <span className="text-[9px] font-bold text-white tracking-widest uppercase">{mediaType === 'tv' ? 'TV Show' : 'Movie'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 opacity-90">
                            <img src="/Cinescape_Logo.svg" alt="Logo" className="h-5 w-5 object-contain" />
                            <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-3 object-contain brightness-0 invert" />
                          </div>
                        </div>

                        <div className="flex-1 flex flex-col items-center justify-start w-full mt-2">
                          <img src={artwork.poster} alt="" className="w-[160px] aspect-[2/3] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.8)] border border-white/20" />
                          <h3 className="text-xl font-black text-white mt-3 text-center line-clamp-2 leading-tight px-2">{title}</h3>
                          <p className="text-[10px] text-white/60 font-medium mt-1 text-center">{releaseDate?.slice(0, 4)} · {genres.slice(0, 2).join(', ') || (mediaType === 'tv' ? 'TV Show' : 'Movie')}</p>
                          {hasUserRating && (
                            <div className="mt-2 flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 border border-white/20 backdrop-blur-md">
                              <Star className="h-3 w-3 text-amber-400 fill-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.8)]" />
                              <span className="text-[10px] font-bold text-white">{userRating!.toFixed(1)}/10</span>
                              {isFavorite && <Heart className="h-3 w-3 fill-rose-500 text-rose-500 drop-shadow-[0_0_6px_rgba(244,63,94,0.6)]" />}
                            </div>
                          )}
                        </div>

                        <div className="w-full flex items-center justify-between mt-4">
                          <div className="flex items-center gap-2">
                            {userAvatar ? (
                              <img src={userAvatar} alt="" className="w-8 h-8 rounded-full border border-white/20 object-cover" />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-[10px] font-bold text-white">{userName?.charAt(0) || 'U'}</div>
                            )}
                            <div>
                              <p className="text-[11px] font-bold text-white">{userName || 'User'}</p>
                              <p className="text-[9px] text-white/50">@{handle}</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-[8px] font-bold text-white/40 uppercase tracking-widest">Last Watched</p>
                            <p className="text-[10px] font-bold text-white/80">{lastWatched || 'Today'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : theme === 'poster' ? (
                    <div className="absolute inset-0 bg-black">
                      {artwork.poster ? <img src={artwork.poster} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
                      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />

                      <div className="absolute inset-0 flex flex-col justify-between p-5">
                        <div className="flex justify-between items-start">
                          <div className="bg-black/60 p-1.5 rounded-xl backdrop-blur-md border border-white/10 shadow-lg">
                            <img src="/Cinescape_Logo.svg" alt="Logo" className="h-6 w-6 object-contain" />
                          </div>
                          <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-3 object-contain opacity-80 brightness-0 invert" />
                        </div>

                        <div className="bg-white/[0.06] backdrop-blur-[30px] border border-white/20 p-4 rounded-[20px] shadow-[inset_0_1px_1px_rgba(255,255,255,0.3)]">
                          <h3 className="text-2xl font-black leading-tight text-white line-clamp-2">{title}</h3>
                          <p className="mt-1 text-[11px] font-medium text-white/60">{releaseDate?.slice(0, 4)} · {genres[0] || (mediaType === 'tv' ? 'TV Show' : 'Movie')}</p>
                          {hasUserRating && (
                            <div className="mt-2 flex items-center gap-1.5">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.8)]" />
                              <span className="text-[12px] font-bold text-white">{userRating!.toFixed(1)}/10</span>
                              {isFavorite && <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500 drop-shadow-[0_0_8px_rgba(244,63,94,0.6)]" />}
                            </div>
                          )}

                          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                            <div className="flex items-center gap-2">
                              {userAvatar ? (
                                <img src={userAvatar} alt="" className="w-6 h-6 rounded-full object-cover border border-white/20" />
                              ) : (
                                <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[9px] font-bold text-white">{userName?.charAt(0) || 'U'}</div>
                              )}
                              <div>
                                <p className="text-[10px] font-bold text-white">{userName || 'User'}</p>
                                <p className="text-[8px] text-white/50">@{handle}</p>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className="text-[7px] font-bold text-white/40 uppercase tracking-widest">Watched</p>
                              <p className="text-[9px] font-bold text-white/80">{lastWatched || 'Today'}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="absolute inset-0 bg-[#0a0a0a] flex flex-col">
                      <div className="relative h-[45%] w-full shrink-0">
                        {artwork.backdrop ? <img src={artwork.backdrop} alt="" className="absolute inset-0 w-full h-full object-cover" /> : null}
                        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-[#0a0a0a]" />

                        <div className="absolute top-4 left-4 right-4 flex justify-between items-center">
                          <div className="bg-black/60 p-1.5 rounded-xl backdrop-blur-md border border-white/10 shadow-lg">
                            <img src="/Cinescape_Logo.svg" alt="Logo" className="h-5 w-5 object-contain" />
                          </div>
                          <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-3 object-contain opacity-80 brightness-0 invert" />
                        </div>
                      </div>

                      <div className="relative flex-1 flex flex-col items-center px-6 pb-6 -mt-16 z-10">
                        {artwork.poster ? <img src={artwork.poster} alt="" className="w-24 aspect-[2/3] rounded-xl object-cover shadow-[0_20px_40px_rgba(0,0,0,0.8)] border border-white/20" /> : null}

                        <h3 className="text-xl font-black text-white mt-4 text-center line-clamp-2 leading-tight">{title}</h3>
                        <p className="text-[10px] text-white/60 font-medium mt-1 text-center">{releaseDate?.slice(0, 4)} · {genres.slice(0, 2).join(', ') || (mediaType === 'tv' ? 'TV Show' : 'Movie')}</p>

                        {hasUserRating && (
                          <div className="mt-2 flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 border border-white/20 backdrop-blur-md">
                            <Star className="h-3 w-3 text-amber-400 fill-amber-400 drop-shadow-[0_0_6px_rgba(251,191,36,0.8)]" />
                            <span className="text-[10px] font-bold text-white">{userRating!.toFixed(1)}/10</span>
                            {isFavorite && <Heart className="h-3 w-3 fill-rose-500 text-rose-500 drop-shadow-[0_0_6px_rgba(244,63,94,0.6)]" />}
                          </div>
                        )}

                        <div className="mt-auto w-full flex items-center justify-between border-t border-white/10 pt-4">
                          <div className="flex items-center gap-2">
                            {userAvatar ? (
                              <img src={userAvatar} alt="" className="w-8 h-8 rounded-full border border-white/20 object-cover" />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-[10px] font-bold text-white">{userName?.charAt(0) || 'U'}</div>
                            )}
                            <div>
                              <p className="text-[11px] font-bold text-white">{userName || 'User'}</p>
                              <p className="text-[9px] text-white/50">@{handle}</p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className="text-[8px] font-bold text-white/40 uppercase tracking-widest">Last Watched</p>
                            <p className="text-[10px] font-bold text-white/80">{lastWatched || 'Today'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-4 border-t border-white/10 p-4 sm:border-l sm:border-t-0 sm:p-5">
                <div>
                  <p className="text-xs font-black text-white">Card theme</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {([['minimal', 'Minimal'], ['cinematic', 'Cinematic'], ['poster', 'Poster-first'], ['backdrop', 'Backdrop-first']] as [MovieShareTheme, string][]).map(([value, label]) => (
                      <button key={value} type="button" onClick={() => setTheme(value)} className={`rounded-xl border px-3 py-2.5 text-left text-[10px] font-bold transition active:scale-[0.98] ${theme === value ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200' : 'border-white/10 bg-white/[0.03] text-white/55 hover:text-white/80'}`}>{label}</button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-black text-white">Artwork</p>
                  <p className="mt-0.5 text-[10px] text-white/40">Choose, randomize, or reset</p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setArtworkSelector('poster')} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-3 text-[10px] font-bold text-white/75 transition hover:bg-white/[0.08] hover:text-white">
                    <ImageIcon className="h-3.5 w-3.5 text-amber-300" />Poster
                  </button>
                  <button type="button" onClick={() => setArtworkSelector('backdrop')} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-3 text-[10px] font-bold text-white/75 transition hover:bg-white/[0.08] hover:text-white">
                    <ImageIcon className="h-3.5 w-3.5 text-sky-300" />Backdrop
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={artwork.randomize} className="flex items-center justify-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-3 py-2.5 text-[10px] font-black text-emerald-300 transition hover:bg-emerald-400/15">
                    <Sparkles className="h-3.5 w-3.5" />Randomize
                  </button>
                  <button type="button" onClick={artwork.reset} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-[10px] font-bold text-white/55 transition hover:text-white">
                    <RotateCcw className="h-3.5 w-3.5" />Reset
                  </button>
                </div>

                {hasUserRating && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold text-white/45">Your rating</p>
                        <div className="mt-1 flex items-center gap-2">
                          <Star className="h-4 w-4 fill-amber-300 text-amber-300" />
                          <span className="text-lg font-black tabular-nums text-white">{userRating!.toFixed(1)}</span>
                        </div>
                      </div>
                      {isFavorite && (
                        <div className="flex items-center gap-1.5 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 px-3 py-2 text-[10px] font-black text-white shadow-md shadow-rose-500/30">
                          <Heart className="h-3.5 w-3.5 fill-current" /> Favorite
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <button type="button" onClick={downloadCard} disabled={downloading} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-200 to-cyan-100 px-4 text-xs font-black text-zinc-950 disabled:opacity-50">
                  {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  {downloading ? 'Exporting…' : 'Save Share Card'}
                </button>
              </div>
            </div>

            <div className="fixed -left-[9999px] -top-[9999px] pointer-events-none" aria-hidden="true">
              {theme === 'minimal' ? (
                <div ref={cardRef} className="relative h-[1920px] w-[1080px] overflow-hidden bg-[#0a0202] text-white font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text',sans-serif]">
                  <div className="absolute inset-0" style={{ background: redGrainBg }} />
                  <div className="absolute inset-0 mix-blend-overlay opacity-60" style={GRAIN} />
                  <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 18%, rgba(0,0,0,0.82) 100%)' }} />

                  <div className="absolute inset-0 flex flex-col p-[90px] justify-between">
                    <div className="flex justify-between items-start w-full">
                      <div className="bg-black/60 p-[16px] rounded-[24px] backdrop-blur-md border border-white/10 shadow-xl">
                        <img src="/Cinescape_Logo.svg" alt="Logo" className="h-[80px] w-[80px] object-contain" />
                      </div>
                      <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-[40px] object-contain opacity-80 brightness-0 invert mt-[20px]" />
                    </div>

                    <div className="flex flex-col items-start mt-auto">
                      <img src={artwork.poster} crossOrigin="anonymous" alt="" className="w-[380px] aspect-[2/3] object-cover rounded-[40px] shadow-[0_40px_80px_rgba(0,0,0,0.6)] border border-white/20" />
                      <h1 className="mt-[50px] text-[96px] font-bold leading-[1.05] text-white line-clamp-3 tracking-tight drop-shadow-md">{title}</h1>
                      <p className="mt-[20px] text-[36px] font-medium text-white/70">
                        {releaseDate?.slice(0, 4)} · {genres[0] || (mediaType === 'tv' ? 'TV Show' : 'Movie')}
                      </p>
                      {hasUserRating && (
                        <div className="mt-[30px] flex items-center gap-4">
                          <Star className="h-[48px] w-[48px] fill-amber-400 text-amber-400 drop-shadow-[0_0_20px_rgba(251,191,36,1)]" />
                          <span className="text-[48px] font-bold text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]">{userRating!.toFixed(1)}</span>
                          {isFavorite && <Heart className="h-[42px] w-[42px] fill-rose-500 text-rose-500 drop-shadow-[0_0_20px_rgba(244,63,94,0.8)]" />}
                        </div>
                      )}
                      {lastWatched && (
                        <div className="mt-[50px]">
                          <p className="text-[24px] font-bold uppercase tracking-[0.2em] text-white/50">Last Watched</p>
                          <p className="mt-[16px] text-[40px] font-semibold text-white/90">{lastWatched}</p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-[30px] mt-[80px]">
                      {userAvatar ? (
                        <img src={userAvatar} crossOrigin="anonymous" alt="" className="w-[120px] h-[120px] rounded-full object-cover border-[4px] border-white/20 shadow-xl" />
                      ) : (
                        <div className="w-[120px] h-[120px] rounded-full bg-white/10 flex items-center justify-center text-[48px] font-bold shadow-xl">{userName?.charAt(0) || 'U'}</div>
                      )}
                      <div>
                        <p className="text-[44px] font-bold text-white">{userName || 'User'}</p>
                        <p className="text-[32px] text-white/50">@{handle}</p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : theme === 'cinematic' ? (
                <div ref={cardRef} className="relative h-[1920px] w-[1080px] overflow-hidden bg-black text-white font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text',sans-serif]">
                  <img src={artwork.backdrop} crossOrigin="anonymous" alt="" className="absolute inset-0 w-full h-full object-cover opacity-50 blur-[80px]" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-black/30" />

                  <div className="relative z-10 flex flex-col h-full p-[80px] items-center justify-between">
                    <div className="w-full flex justify-between items-center mb-[80px]">
                      <div className="flex items-center gap-[16px] rounded-full bg-white/10 px-[40px] py-[20px] backdrop-blur-md border border-white/20">
                        <MediumIcon className="h-[36px] w-[36px] text-white" />
                        <span className="text-[28px] font-bold text-white tracking-widest uppercase">{mediaType === 'tv' ? 'TV Show' : 'Movie'}</span>
                      </div>
                      <div className="flex items-center gap-[20px] opacity-90">
                        <img src="/Cinescape_Logo.svg" alt="Logo" className="h-[60px] w-[60px] object-contain" />
                        <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-[40px] object-contain brightness-0 invert" />
                      </div>
                    </div>

                    <div className="flex-1 flex flex-col items-center justify-start w-full mt-[40px]">
                      <img src={artwork.poster} crossOrigin="anonymous" alt="" className="w-[500px] aspect-[2/3] rounded-[40px] shadow-[0_60px_120px_rgba(0,0,0,0.9)] border-[3px] border-white/20" />
                      <h1 className="text-[80px] font-black text-white mt-[30px] text-center line-clamp-2 leading-[1.1]">{title}</h1>
                      <p className="text-[32px] text-white/60 font-medium mt-[20px] text-center">{releaseDate?.slice(0, 4)} · {genres.slice(0, 2).join(', ') || (mediaType === 'tv' ? 'TV Show' : 'Movie')}</p>

                      {hasUserRating && (
                        <div className="mt-[30px] flex items-center gap-[12px] rounded-full bg-white/10 px-[30px] py-[12px] border border-white/20 backdrop-blur-md">
                          <Star className="h-[32px] w-[32px] text-amber-400 fill-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.8)]" />
                          <span className="text-[32px] font-bold text-white">{userRating!.toFixed(1)}/10</span>
                          {isFavorite && <Heart className="h-[28px] w-[28px] fill-rose-500 text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.8)]" />}
                        </div>
                      )}
                    </div>

                    <div className="w-full flex items-center justify-between mt-[80px]">
                      <div className="flex items-center gap-[30px]">
                        {userAvatar ? (
                          <img src={userAvatar} crossOrigin="anonymous" alt="" className="w-[120px] h-[120px] rounded-full border-[4px] border-white/20 object-cover" />
                        ) : (
                          <div className="w-[120px] h-[120px] rounded-full bg-white/10 flex items-center justify-center text-[48px] font-bold text-white">{userName?.charAt(0) || 'U'}</div>
                        )}
                        <div>
                          <p className="text-[40px] font-bold text-white">{userName || 'User'}</p>
                          <p className="text-[28px] text-white/50">@{handle}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-[24px] font-bold text-white/40 uppercase tracking-[0.2em]">Last Watched</p>
                        <p className="text-[36px] font-bold text-white/90">{lastWatched || 'Today'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : theme === 'poster' ? (
                <div ref={cardRef} className="relative h-[1920px] w-[1080px] overflow-hidden bg-black text-white font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text',sans-serif]">
                  {artwork.poster ? <img src={artwork.poster} crossOrigin="anonymous" alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
                  <div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-transparent" />

                  <div className="absolute inset-0 flex flex-col justify-between p-[90px]">
                    <div className="flex justify-between items-start w-full">
                      <div className="bg-black/60 p-[16px] rounded-[24px] backdrop-blur-md border border-white/10 shadow-xl">
                        <img src="/Cinescape_Logo.svg" alt="Logo" className="h-[80px] w-[80px] object-contain" />
                      </div>
                      <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-[40px] object-contain opacity-80 brightness-0 invert mt-[20px]" />
                    </div>

                    <div className="bg-white/[0.06] backdrop-blur-[60px] border border-white/20 p-[60px] rounded-[40px] shadow-[inset_0_2px_2px_rgba(255,255,255,0.3),0_20px_60px_rgba(0,0,0,0.5)]">
                      <h1 className="text-[90px] font-black leading-[1.05] text-white line-clamp-3 tracking-tight drop-shadow-md">{title}</h1>
                      <p className="mt-[20px] text-[36px] font-medium text-white/60">
                        {releaseDate?.slice(0, 4)} · {genres[0] || (mediaType === 'tv' ? 'TV Show' : 'Movie')}
                      </p>

                      {hasUserRating && (
                        <div className="mt-[30px] flex items-center gap-4">
                          <Star className="h-[48px] w-[48px] fill-amber-400 text-amber-400 drop-shadow-[0_0_20px_rgba(251,191,36,1)]" />
                          <span className="text-[48px] font-bold text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]">{userRating!.toFixed(1)}/10</span>
                          {isFavorite && <Heart className="h-[42px] w-[42px] fill-rose-500 text-rose-500 drop-shadow-[0_0_20px_rgba(244,63,94,0.8)]" />}
                        </div>
                      )}

                      <div className="mt-[50px] flex items-center justify-between border-t border-white/20 pt-[40px]">
                        <div className="flex items-center gap-[24px]">
                          {userAvatar ? (
                            <img src={userAvatar} crossOrigin="anonymous" alt="" className="w-[100px] h-[100px] rounded-full object-cover border-[3px] border-white/20 shadow-xl" />
                          ) : (
                            <div className="w-[100px] h-[100px] rounded-full bg-white/10 flex items-center justify-center text-[40px] font-bold shadow-xl">{userName?.charAt(0) || 'U'}</div>
                          )}
                          <div>
                            <p className="text-[36px] font-bold text-white">{userName || 'User'}</p>
                            <p className="text-[24px] text-white/50">@{handle}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-[24px] font-bold text-white/40 uppercase tracking-[0.2em]">Watched</p>
                          <p className="text-[32px] font-bold text-white/90">{lastWatched || 'Today'}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div ref={cardRef} className="relative h-[1920px] w-[1080px] overflow-hidden bg-[#0a0a0a] text-white font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text',sans-serif] flex flex-col">
                  <div className="relative h-[45%] w-full shrink-0">
                    {artwork.backdrop ? <img src={artwork.backdrop} crossOrigin="anonymous" alt="" className="absolute inset-0 w-full h-full object-cover" /> : null}
                    <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-[#0a0a0a]" />

                    <div className="absolute top-[80px] left-[80px] right-[80px] flex justify-between items-center">
                      <div className="bg-black/60 p-[16px] rounded-[24px] backdrop-blur-md border border-white/10 shadow-xl">
                        <img src="/Cinescape_Logo.svg" alt="Logo" className="h-[80px] w-[80px] object-contain" />
                      </div>
                      <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-[40px] object-contain opacity-80 brightness-0 invert" />
                    </div>
                  </div>

                  <div className="relative flex-1 flex flex-col items-center px-[80px] pb-[80px] -mt-[180px] z-10">
                    {artwork.poster ? <img src={artwork.poster} crossOrigin="anonymous" alt="" className="w-[360px] aspect-[2/3] rounded-[30px] object-cover shadow-[0_40px_80px_rgba(0,0,0,0.9)] border border-white/20" /> : null}

                    <h1 className="text-[80px] font-black text-white mt-[50px] text-center line-clamp-3 leading-[1.05]">{title}</h1>
                    <p className="text-[32px] text-white/60 font-medium mt-[24px] text-center">{releaseDate?.slice(0, 4)} · {genres.slice(0, 2).join(', ') || (mediaType === 'tv' ? 'TV Show' : 'Movie')}</p>

                    {hasUserRating && (
                      <div className="mt-[30px] flex items-center gap-[12px] rounded-full bg-white/10 px-[30px] py-[12px] border border-white/20 backdrop-blur-md">
                        <Star className="h-[32px] w-[32px] text-amber-400 fill-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.8)]" />
                        <span className="text-[32px] font-bold text-white">{userRating!.toFixed(1)}/10</span>
                        {isFavorite && <Heart className="h-[28px] w-[28px] fill-rose-500 text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.8)]" />}
                      </div>
                    )}

                    <div className="mt-auto w-full flex items-center justify-between border-t border-white/10 pt-[50px]">
                      <div className="flex items-center gap-[24px]">
                        {userAvatar ? (
                          <img src={userAvatar} crossOrigin="anonymous" alt="" className="w-[120px] h-[120px] rounded-full object-cover border-[3px] border-white/20 shadow-xl" />
                        ) : (
                          <div className="w-[120px] h-[120px] rounded-full bg-white/10 flex items-center justify-center text-[48px] font-bold shadow-xl">{userName?.charAt(0) || 'U'}</div>
                        )}
                        <div>
                          <p className="text-[40px] font-bold text-white">{userName || 'User'}</p>
                          <p className="text-[28px] text-white/50">@{handle}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-[24px] font-bold text-white/40 uppercase tracking-[0.2em]">Last Watched</p>
                        <p className="text-[36px] font-bold text-white/90">{lastWatched || 'Today'}</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>,
        document.body,
      )}

      <ArtworkPickerModal
        open={artworkSelector === 'poster'}
        onClose={() => setArtworkSelector(null)}
        tab="poster"
        choices={artwork.posterChoices}
        currentUrl={artwork.poster}
        onSelect={artwork.setPoster}
        onRandomize={artwork.randomize}
        onReset={artwork.reset}
        loading={artwork.loading}
      />
      <ArtworkPickerModal
        open={artworkSelector === 'backdrop'}
        onClose={() => setArtworkSelector(null)}
        tab="backdrop"
        choices={artwork.backdropChoices}
        currentUrl={artwork.backdrop}
        onSelect={artwork.setBackdrop}
        onRandomize={artwork.randomize}
        onReset={artwork.reset}
        loading={artwork.loading}
      />
    </>
  );
};

const ShareSheet = ({ payload, onClose }: { payload: SharePayload | null; onClose: () => void }) => {
  const [userPhoto, setUserPhoto] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [userHandle, setUserHandle] = useState<string | null>(null);
  const [lastWatched, setLastWatched] = useState<string | null>(null);

  useEffect(() => {
    if (!payload) return;
    const auth = getAuth();
    let unsubscribeUser: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubscribeUser?.();
      unsubscribeUser = null;

      if (!currentUser) {
        setUserPhoto(null);
        setUserName("Cinescape User");
        setUserHandle(null);
        return;
      }

      const fallbackUsername = currentUser.displayName?.trim() || currentUser.email?.split("@")[0] || "Cinescape User";
      const fallbackPhoto = currentUser.photoURL || null;

      setUserName(fallbackUsername);
      setUserPhoto(fallbackPhoto);

      unsubscribeUser = onSnapshot(
        doc(db, "users", currentUser.uid),
        (snapshot) => {
          const data = snapshot.exists() ? snapshot.data() : {};
          const username = String(data.username ?? data.displayName ?? data.name ?? fallbackUsername).trim();
          const photo = data.photoDataUrl ?? data.photoURL ?? fallbackPhoto;
          setUserName(username || fallbackUsername);
          setUserPhoto(typeof photo === "string" && photo.trim() ? photo : fallbackPhoto);
          setUserHandle(data.handle ?? null);
        },
        () => {
          setUserName(fallbackUsername);
          setUserPhoto(fallbackPhoto);
        },
      );
    });
    const fetchHistory = async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      try {
        const item = payload.item;
        const mediaType = getMediaType(item);
        const tmdbId = getTmdbId(item);

        const historyRef = collection(db, `users/${currentUser.uid}/history`);
        const q = query(historyRef, where("movieId", "==", Number(tmdbId)));
        const snapshot = await getDocs(q);
        const match = snapshot.docs.find(doc => (doc.data().mediaType ?? 'movie') === mediaType);

        if (match) {
          const data = match.data();
          const dates = data.watchedDates || (data.watchedDate ? [data.watchedDate] : []);
          if (dates.length > 0) {
            const latest = dates[dates.length - 1];
            const dateObj = latest.toDate ? latest.toDate() : new Date(latest);
            if (!isNaN(dateObj.getTime())) {
              setLastWatched(dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }));
            }
          }
        }
      } catch (err) {
        console.error("Failed to fetch watch history:", err);
      }
    };
    fetchHistory();

    return () => {
      unsubscribeAuth();
      unsubscribeUser?.();
    };
  }, [payload]);

  if (!payload) return null;

  const item = payload.item;
  const mediaType = getMediaType(item);

  return (
    <UserRatingShareSheet
      open={!!payload}
      onClose={onClose}
      movieId={Number(getTmdbId(item))}
      title={getDisplayTitle(item)}
      posterPath={item.posterPath}
      backdropPath={undefined}
      genres={[]}
      releaseDate={payload.year || ""}
      userRating={Number(item.rating)}
      userName={userName || undefined}
      userAvatar={userPhoto}
      userHandle={userHandle || undefined}
      lastWatched={lastWatched}
      isFavorite={item.favorite}
      mediaType={mediaType}
    />
  );
};

export const UserRatingSection = ({
  ratedMovies,
  onMediaClick,
}: {
  ratedMovies: RatedMovie[];
  onMediaClick: (id: string, mediaType: string) => void;
}) => {
  const [activeFilter, setActiveFilter] = useState<MediaTypeFilter>("movie");
  const [releaseYears, setReleaseYears] = useState<Map<string, string>>(new Map());
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("highest");
  const [showSorts, setShowSorts] = useState(false);
  const [ratingRange, setRatingRange] = useState<RatingRange>("all");
  const [decade, setDecade] = useState<DecadeFilter>("all");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [editedRatings, setEditedRatings] = useState<Record<string, number>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<RatedMovieExt | null>(null);
  const [ratingEditorPosition, setRatingEditorPosition] = useState({ top: 0, left: 0 });
  const [savingRatingKey, setSavingRatingKey] = useState<string | null>(null);
  const [deletingRatingKey, setDeletingRatingKey] = useState<string | null>(null);
  const [deletedRatingKeys, setDeletedRatingKeys] = useState<Set<string>>(new Set());
  const [ratingSaveError, setRatingSaveError] = useState<string | null>(null);
  const [favoriteKeys, setFavoriteKeys] = useState<Record<string, boolean>>({});
  const [favoriteBusyKey, setFavoriteBusyKey] = useState<string | null>(null);
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<HTMLDivElement[]>([]);
  const [focusedIndex, setFocusedIndex] = useState(0);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    const auth = getAuth();
    let unsubscribeFavorites: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      unsubscribeFavorites?.();
      unsubscribeFavorites = null;
      setFavoriteKeys({});

      if (!currentUser) return;

      const favoritesRef = collection(db, `users/${currentUser.uid}/favouriteMedia`);
      unsubscribeFavorites = onSnapshot(
        favoritesRef,
        (snapshot) => {
          const next: Record<string, boolean> = {};
          snapshot.docs.forEach((favoriteDoc) => {
            const data = favoriteDoc.data();
            const mediaType = data.mediaType === "tv" ? "tv" : "movie";
            const mediaId = data.mediaId ?? data.movieId ?? favoriteDoc.id.replace(/^(movie|tv)-/, "");
            next[`${mediaType}-${mediaId}`] = true;
          });
          setFavoriteKeys(next);
        },
        () => setFavoriteKeys({}),
      );
    });

    return () => {
      unsubscribeAuth();
      unsubscribeFavorites?.();
    };
  }, []);

  const typedRatedMovies = ratedMovies as RatedMovieExt[];
  const visibleRatedMovies = typedRatedMovies.filter((item) => !deletedRatingKeys.has(mediaKey(item)));
  const movieItems = visibleRatedMovies.filter((item) => getMediaType(item) === "movie");
  const seriesItems = visibleRatedMovies.filter((item) => getMediaType(item) === "tv");
  const activeBaseList = activeFilter === "movie" ? movieItems : seriesItems;

  useEffect(() => {
    let cancelled = false;

    const loadReleaseYears = async () => {
      const initial = new Map<string, string>();
      const missing: RatedMovieExt[] = [];

      visibleRatedMovies.forEach((item) => {
        const key = mediaKey(item);
        const localYear = getYearFromDate(extractRawDate(item)) || (item.year ? getYearFromDate(item.year) : null);
        const cachedYear = releaseYearCache.get(key);

        if (localYear) {
          releaseYearCache.set(key, localYear);
          initial.set(key, localYear);
        } else if (cachedYear) {
          initial.set(key, cachedYear);
        } else {
          missing.push(item);
        }
      });

      if (!cancelled && initial.size) {
        setReleaseYears((current) => new Map([...current, ...initial]));
      }

      for (let index = 0; index < missing.length; index += 5) {
        const batch = missing.slice(index, index + 5);
        const results = await Promise.all(
          batch.map(async (item) => [mediaKey(item), await fetchReleaseYearFromTmdb(item)] as const),
        );

        if (cancelled) return;

        setReleaseYears((current) => {
          const updated = new Map(current);
          results.forEach(([key, year]) => {
            if (year) {
              releaseYearCache.set(key, year);
              updated.set(key, year);
            } else {
              updated.set(key, "TBD");
            }
          });
          return updated;
        });
      }
    };

    loadReleaseYears();

    return () => {
      cancelled = true;
    };
  }, [ratedMovies, deletedRatingKeys]);

  const getReleaseYear = (item: RatedMovieExt) => {
    const direct = getYearFromDate(extractRawDate(item)) || (item.year ? getYearFromDate(item.year) : null);
    return direct || releaseYears.get(mediaKey(item)) || releaseYearCache.get(mediaKey(item)) || "…";
  };

  const withComputedRating = (item: RatedMovieExt) => editedRatings[mediaKey(item)] ?? item.rating;

  const filteredList = useMemo(() => {
    return activeBaseList.filter((item) => {
      const title = getDisplayTitle(item).toLowerCase();
      const year = getReleaseYear(item);
      return title.includes(searchTerm.trim().toLowerCase()) && ratingRangeMatch(withComputedRating(item), ratingRange) && decadeMatch(year, decade);
    });
  }, [activeBaseList, searchTerm, ratingRange, decade, releaseYears, editedRatings]);

  const sortedList = useMemo(() => {
    const list = [...filteredList];
    if (sortKey === "highest") list.sort((a, b) => withComputedRating(b) - withComputedRating(a));
    if (sortKey === "lowest") list.sort((a, b) => withComputedRating(a) - withComputedRating(b));
    if (sortKey === "year") list.sort((a, b) => extractYearNumber(getReleaseYear(b)) - extractYearNumber(getReleaseYear(a)));
    if (sortKey === "az") list.sort((a, b) => (a.title || "").localeCompare(b.title || ""));
    if (sortKey === "recent") list.sort((a, b) => new Date(extractRatedAt(b)).getTime() - new Date(extractRatedAt(a)).getTime());
    return list;
  }, [filteredList, sortKey, releaseYears, editedRatings]);

  const avgRating = sortedList.length ? (sortedList.reduce((acc, item) => acc + withComputedRating(item), 0) / sortedList.length).toFixed(1) : "0.0";

  const spotlightMovie = useMemo(() => {
    if (!sortedList.length) return null;
    return [...sortedList].sort((a, b) => {
      const ra = withComputedRating(a);
      const rb = withComputedRating(b);
      if (rb !== ra) return rb - ra;
      const ya = extractYearNumber(getReleaseYear(a));
      const yb = extractYearNumber(getReleaseYear(b));
      if (yb !== ya) return yb - ya;
      return new Date(extractRatedAt(b)).getTime() - new Date(extractRatedAt(a)).getTime();
    })[0];
  }, [sortedList, releaseYears, editedRatings]);

  const remainingMovies = spotlightMovie ? sortedList.filter((item) => item.id !== spotlightMovie.id) : sortedList;

  useEffect(() => {
    setFocusedIndex(0);
    cardRefs.current = [];
  }, [activeFilter, sortKey, searchTerm, ratingRange, decade, density]);

  const handleGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!remainingMovies.length) return;
    const desktopCols = density === "compact" ? 6 : 5;
    let next = focusedIndex;
    if (event.key === "ArrowRight") next = Math.min(remainingMovies.length - 1, focusedIndex + 1);
    if (event.key === "ArrowLeft") next = Math.max(0, focusedIndex - 1);
    if (event.key === "ArrowDown") next = Math.min(remainingMovies.length - 1, focusedIndex + desktopCols);
    if (event.key === "ArrowUp") next = Math.max(0, focusedIndex - desktopCols);
    if (event.key === "Enter") {
      const item = remainingMovies[focusedIndex];
      if (item) onMediaClick(item.id, activeFilter);
      return;
    }
    if (next !== focusedIndex) {
      event.preventDefault();
      setFocusedIndex(next);
      cardRefs.current[next]?.focus();
    }
  };

  const toggleFavorite = async (item: RatedMovieExt) => {
    const currentUser = getAuth().currentUser;
    if (!currentUser) return;

    const key = mediaKey(item);
    if (favoriteBusyKey === key) return;

    const wasFavorite = Boolean(favoriteKeys[key]);
    const favoriteRef = doc(db, `users/${currentUser.uid}/favouriteMedia`, key);

    setFavoriteBusyKey(key);
    setFavoriteKeys((prev) => ({ ...prev, [key]: !wasFavorite }));

    try {
      if (wasFavorite) {
        await deleteDoc(favoriteRef);
      } else {
        await setDoc(favoriteRef, {
          mediaId: String(item.id),
          movieId: Number.isFinite(Number(item.id)) ? Number(item.id) : item.id,
          title: getDisplayTitle(item),
          posterPath: item.posterPath ?? null,
          mediaType: item.mediaType === "tv" ? "tv" : "movie",
          rating: withComputedRating(item),
          releaseYear: getReleaseYear(item),
          addedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      setFavoriteKeys((prev) => ({ ...prev, [key]: wasFavorite }));
      console.error("Failed to update favourite:", error);
    } finally {
      setFavoriteBusyKey(null);
    }
  };

  const openShare = (item: RatedMovieExt) => {
    setSharePayload({
      item: { ...item, title: getDisplayTitle(item), rating: withComputedRating(item), favorite: favoriteKeys[mediaKey(item)] },
      year: getReleaseYear(item),
      posterUrl: getPosterUrl(item.posterPath),
    });
  };

  const openRatingEditor = (item: RatedMovieExt, target: HTMLButtonElement) => {
    const key = mediaKey(item);
    const rect = target.getBoundingClientRect();
    const editorWidth = 204;
    const editorHeight = 236;
    const left = Math.min(window.innerWidth - editorWidth - 12, Math.max(12, rect.right - editorWidth));
    const top = rect.bottom + editorHeight + 12 <= window.innerHeight
      ? rect.bottom + 8
      : Math.max(12, rect.top - editorHeight - 8);
    setRatingSaveError(null);
    setEditingItem(item);
    setEditingKey(key);
    setRatingEditorPosition({ top, left });
  };

  const saveQuickRating = async (item: RatedMovieExt, score: number) => {
    const key = mediaKey(item);
    const currentUser = getAuth().currentUser;
    if (!currentUser) {
      setRatingSaveError("Sign in to edit your rating");
      return;
    }

    setSavingRatingKey(key);
    setRatingSaveError(null);

    try {
      const tmdbId = getTmdbId(item);
      await setDoc(
        doc(db, `users/${currentUser.uid}/ratings`, tmdbId),
        {
          movieId: Number.isFinite(Number(tmdbId)) ? Number(tmdbId) : tmdbId,
          title: getDisplayTitle(item),
          posterPath: item.posterPath ?? null,
          rating: score,
          mediaType: getMediaType(item),
          timestamp: new Date(),
        },
        { merge: true },
      );

      setEditedRatings((prev) => ({ ...prev, [key]: score }));
      setEditingKey(null);
      setEditingItem(null);
    } catch (error) {
      console.error("Failed to update rating:", error);
      setRatingSaveError("Couldn’t save rating");
    } finally {
      setSavingRatingKey(null);
    }
  };

  const deleteRating = async (item: RatedMovieExt) => {
    const key = mediaKey(item);
    const currentUser = getAuth().currentUser;
    if (!currentUser) {
      setRatingSaveError("Sign in to delete your rating");
      return;
    }

    if (deletingRatingKey === key) return;
    setDeletingRatingKey(key);
    setRatingSaveError(null);

    try {
      const tmdbId = getTmdbId(item);
      const mediaType = getMediaType(item);
      const ratingsRef = collection(db, `users/${currentUser.uid}/ratings`);
      const refs = new Map<string, any>();

      const addMatchingDocs = async (value: string | number) => {
        const snapshot = await getDocs(query(ratingsRef, where("movieId", "==", value)));
        snapshot.docs.forEach((ratingDoc) => {
          const data = ratingDoc.data();
          const storedType = data.mediaType === "tv" ? "tv" : "movie";
          if (storedType === mediaType) refs.set(ratingDoc.ref.path, ratingDoc.ref);
        });
      };

      if (/^\d+$/.test(tmdbId)) {
        await Promise.all([addMatchingDocs(Number(tmdbId)), addMatchingDocs(tmdbId)]);
      } else {
        await addMatchingDocs(tmdbId);
      }

      const directIds = new Set([
        String(item.id || "").trim(),
        String(item.id || "").replace(/^(movie|tv)[-_]/i, "").trim(),
        tmdbId,
      ].filter(Boolean));

      directIds.forEach((directId) => {
        const directRef = doc(db, `users/${currentUser.uid}/ratings`, directId);
        refs.set(directRef.path, directRef);
      });

      await Promise.all([...refs.values()].map((ratingRef) => deleteDoc(ratingRef)));

      setDeletedRatingKeys((current) => {
        const next = new Set(current);
        next.add(key);
        return next;
      });
      setEditedRatings((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      setEditingKey(null);
      setEditingItem(null);
    } catch (error) {
      console.error("Failed to delete rating:", error);
      setRatingSaveError("Couldn’t delete rating");
    } finally {
      setDeletingRatingKey(null);
    }
  };

  useEffect(() => {
    if (!editingKey) return;

    const closeEditor = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest("[data-rating-editor]") && !target.closest("[data-rating-trigger]")) {
        setEditingKey(null);
        setEditingItem(null);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setEditingKey(null);
        setEditingItem(null);
      }
    };

    const closeOnViewportChange = () => {
      setEditingKey(null);
      setEditingItem(null);
    };

    document.addEventListener("pointerdown", closeEditor);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", closeOnViewportChange);
    window.addEventListener("scroll", closeOnViewportChange, true);

    return () => {
      document.removeEventListener("pointerdown", closeEditor);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", closeOnViewportChange);
      window.removeEventListener("scroll", closeOnViewportChange, true);
    };
  }, [editingKey]);

  const gridClass = density === "compact"
    ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-4"
    : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-4";

  return (
    <motion.div key="ratings" variants={tabVariants} initial="initial" animate="animate" exit="exit" className="w-full max-w-6xl mx-auto px-3 sm:px-4 space-y-4 sm:space-y-6 font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Helvetica_Neue',Helvetica,Arial,sans-serif] tracking-tight antialiased">
      <div className="sticky top-[84px] sm:top-[82px] lg:top-[86px] z-40 -mx-0.5 px-0.5 sm:mx-0 sm:px-0">
        <div className="relative isolate space-y-3 overflow-visible rounded-[26px] border border-white/[0.06] bg-black/85 px-2.5 py-2.5 shadow-[0_18px_40px_rgba(0,0,0,0.35)] backdrop-blur-xl transform-gpu">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="relative flex w-full min-w-0 items-center overflow-hidden rounded-xl border border-white/[0.04] bg-white/5 p-1 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)] backdrop-blur-xl sm:w-auto sm:min-w-[220px]">
              <button onClick={() => setActiveFilter("movie")} className={`relative z-10 flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 sm:px-5 py-2 font-bold text-xs tracking-wide transition-all duration-300 rounded-lg ${activeFilter === "movie" ? "text-white" : "text-zinc-400 hover:text-zinc-200"}`}>
                <Clapperboard className={`w-3.5 h-3.5 ${activeFilter === "movie" ? "text-red-400" : ""}`} />
                <span>Movies</span>
                <span className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${activeFilter === "movie" ? "bg-white/10 text-white" : "bg-white/[0.05] text-zinc-400"}`}>{movieItems.length}</span>
                {activeFilter === "movie" && <motion.div layoutId="liquid-pill" className="absolute inset-0 -z-10 bg-gradient-to-b from-white/[0.08] to-white/[0.01] border border-white/[0.12] rounded-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]" transition={{ type: "spring", stiffness: 320, damping: 26 }} />}
              </button>
              <button onClick={() => setActiveFilter("tv")} className={`relative z-10 flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 sm:px-5 py-2 font-bold text-xs tracking-wide transition-all duration-300 rounded-lg ${activeFilter === "tv" ? "text-white" : "text-zinc-400 hover:text-zinc-200"}`}>
                <Tv className={`w-3.5 h-3.5 ${activeFilter === "tv" ? "text-cyan-400" : ""}`} />
                <span>Series</span>
                <span className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold ${activeFilter === "tv" ? "bg-white/10 text-white" : "bg-white/[0.05] text-zinc-400"}`}>{seriesItems.length}</span>
                {activeFilter === "tv" && <motion.div layoutId="liquid-pill" className="absolute inset-0 -z-10 bg-gradient-to-b from-white/[0.08] to-white/[0.01] border border-white/[0.12] rounded-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]" transition={{ type: "spring", stiffness: 320, damping: 26 }} />}
              </button>
            </div>

            <div className="flex w-full min-w-0 items-center justify-end gap-2 sm:ml-auto sm:w-auto">
              <button onClick={() => setSearchOpen((prev) => !prev)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:text-white">
                {searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              </button>
              <div className={`min-w-0 overflow-hidden transition-all duration-300 ${searchOpen ? "flex-1 opacity-100 sm:w-[240px] sm:flex-none" : "w-0 flex-none opacity-0"}`}>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                  <input ref={searchRef} value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder={`Search ${activeFilter === "movie" ? "movies" : "series"}...`} className="w-full rounded-xl border border-white/10 bg-white/5 pl-9 pr-3 py-2 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-white/20" />
                </div>
              </div>
              <button onClick={() => setDensity((prev) => (prev === "comfortable" ? "compact" : "comfortable"))} className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-300 hover:text-white">{density === "comfortable" ? "Comfortable" : "Compact"}</button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <button onClick={() => setShowSorts((prev) => !prev)} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-white">
                <span>{sortOptions.find((s) => s.key === sortKey)?.label}</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showSorts ? "rotate-180" : ""}`} />
              </button>
              <AnimatePresence>
                {showSorts && (
                  <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="absolute left-0 top-full mt-2 w-48 rounded-2xl border border-white/10 bg-[#0c0c0d] p-1.5 shadow-2xl">
                    {sortOptions.map((option) => (
                      <button key={option.key} onClick={() => { setSortKey(option.key); setShowSorts(false); }} className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-xs font-semibold ${sortKey === option.key ? "bg-white/10 text-white" : "text-zinc-400 hover:bg-white/5 hover:text-white"}`}>{option.label}</button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {ratingOptions.map((option) => (
                <button key={option} onClick={() => setRatingRange(option)} className={`rounded-xl px-3 py-2 text-[11px] font-bold whitespace-nowrap border ${ratingRange === option ? "border-amber-400/40 bg-amber-400/10 text-amber-300" : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"}`}>{option === "all" ? "All ratings" : option}</button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {decadeOptions.map((option) => (
                <button key={option.key} onClick={() => setDecade(option.key)} className={`rounded-xl px-3 py-2 text-[11px] font-bold whitespace-nowrap border ${decade === option.key ? "border-white/20 bg-white/10 text-white" : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"}`}>{option.label}</button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={activeFilter} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3 }}>
          {sortedList.length === 0 ? (
            <div className="relative overflow-hidden rounded-[28px] border border-amber-500/20 bg-black p-8 sm:p-12 text-center shadow-2xl">
              <div className="relative z-10 flex flex-col items-center max-w-sm mx-auto">
                <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-600 text-black shadow-lg shadow-amber-500/30 mb-4">
                  {activeFilter === "movie" ? <Clapperboard className="w-6 h-6 stroke-[2]" /> : <Tv className="w-6 h-6 stroke-[2]" />}
                </div>
                <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">No Rated {activeFilter === "movie" ? "Movies" : "Series"} Found</h3>
                <p className="text-xs text-amber-200/60 mt-1.5 leading-relaxed font-medium">Start rating {activeFilter === "movie" ? "movies" : "series"} and build your personalized gallery.</p>
                <Link to="/explore" className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-400/10 px-4 py-2 text-xs font-bold text-amber-300">Start rating {activeFilter === "movie" ? "movies" : "series"}</Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4 sm:space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
                <div className="relative overflow-hidden rounded-[28px] border border-amber-500/30 bg-black p-5 sm:p-6 flex flex-col justify-between shadow-2xl min-h-[180px] sm:min-h-[220px]">
                  <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_22%_18%,rgba(251,191,36,0.16),transparent_30%),radial-gradient(circle_at_78%_78%,rgba(251,191,36,0.08),transparent_35%)]" />
                  <div className="relative z-10">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-xl bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-600 text-black shadow-md shadow-amber-500/30 shrink-0">
                        <Star className="w-5 h-5 fill-current" />
                      </div>
                      <div>
                        <h2 className="text-sm font-bold tracking-tight text-white">Curated</h2>
                        <span className="text-[10px] font-medium tracking-wider text-amber-400 uppercase block">Rated {activeFilter === "movie" ? "Movies" : "Series"}</span>
                      </div>
                    </div>
                    <div className="mt-6 sm:mt-8 space-y-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">{sortedList.length}</span>
                        <span className="text-xs font-semibold text-amber-200/70">{activeFilter === "movie" ? "Movies Rated" : "Series Rated"}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-zinc-300 font-medium pt-1">
                        <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                        <span>Average rating: <strong className="text-amber-300 font-bold">{avgRating}</strong></span>
                      </div>
                    </div>
                  </div>
                </div>

                {spotlightMovie && (
                  <div onClick={() => onMediaClick(spotlightMovie.id, activeFilter)} className="group relative min-h-[248px] cursor-pointer overflow-hidden rounded-[28px] border border-amber-500/30 bg-black p-3.5 shadow-2xl transition-all duration-300 active:scale-[0.99] sm:min-h-[220px] sm:p-5 md:col-span-2">
                    {spotlightMovie.posterPath && (
                      <div className="absolute inset-0 z-0">
                        <img src={getPosterUrl(spotlightMovie.posterPath)} alt={getDisplayTitle(spotlightMovie)} className="h-full w-full scale-[1.02] object-cover opacity-25 transition-all duration-500 pointer-events-none sm:opacity-35 sm:group-hover:scale-105 sm:group-hover:opacity-45" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-black/30 sm:via-black/70 sm:to-transparent" />
                      </div>
                    )}
                    <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_20%_24%,rgba(245,158,11,0.18),transparent_28%)]" />
                    <div className="relative z-10 flex h-full flex-col justify-between gap-4 sm:flex-row sm:items-center sm:gap-4">
                      <div className="flex min-w-0 items-start gap-3.5 sm:items-center sm:gap-4">
                        <div className="relative h-32 w-[86px] shrink-0 overflow-hidden rounded-2xl border border-amber-500/40 shadow-xl sm:h-36 sm:w-24">
                          {spotlightMovie.posterPath ? <img src={getPosterUrl(spotlightMovie.posterPath)} alt={getDisplayTitle(spotlightMovie)} className="h-full w-full object-cover" loading="lazy" decoding="async" /> : <div className="flex h-full w-full items-center justify-center bg-zinc-900">{activeFilter === "movie" ? <Clapperboard className="w-6 h-6 text-red-400/70" /> : <Tv className="w-6 h-6 text-sky-400/70" />}</div>}
                          <div className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-lg border backdrop-blur-md ${activeFilter === "movie" ? "border-red-400/30 bg-red-500/15 text-red-400" : "border-sky-400/30 bg-sky-500/15 text-sky-400"}`}>{activeFilter === "movie" ? <Clapperboard className="w-3 h-3" /> : <Tv className="w-3 h-3" />}</div>
                        </div>
                        <div className="min-w-0 flex-1 pt-1 sm:pt-0">
                          <div className="mb-2 inline-flex items-center gap-1 rounded-full bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-600 px-2.5 py-0.5 text-[10px] font-bold text-black shadow-sm shadow-amber-500/30"><Award className="w-3 h-3 fill-current" /><span>Top Choice</span></div>
                          <h3 className="line-clamp-2 text-xl font-extrabold leading-tight tracking-tight text-white transition-colors duration-200 sm:text-2xl sm:group-hover:text-amber-300">{getDisplayTitle(spotlightMovie)}</h3>
                          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-white/60"><Calendar className="h-3.5 w-3.5 text-green-500" />{getReleaseYear(spotlightMovie)}</p>
                          <div className="mt-3 flex items-center gap-1.5 text-[10px] font-semibold text-white/45 sm:hidden"><Star className="h-3 w-3 fill-amber-400 text-amber-400" /><span>Your highest-rated pick</span></div>
                        </div>
                      </div>
                      <div className="flex w-full items-center justify-between gap-2 border-t border-white/[0.08] pt-3 sm:w-auto sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openShare(spotlightMovie);
                            }}
                            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-zinc-100 transition-all duration-200 hover:bg-white/15 active:scale-95 touch-manipulation"
                            aria-label="Share spotlight item"
                          >
                            <Share2 className="h-4 w-4" />
                          </button>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(spotlightMovie);
                            }}
                            className="transition-all duration-200 active:scale-90 touch-manipulation"
                            aria-label="Toggle favorite for spotlight item"
                          >
                            {favoriteKeys[mediaKey(spotlightMovie)] ? (
                              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-md shadow-rose-500/30">
                                <Heart className="h-4 w-4 fill-current" />
                              </div>
                            ) : (
                              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-zinc-100 backdrop-blur-md transition-colors hover:bg-white/15">
                                <Heart className="h-4 w-4" />
                              </div>
                            )}
                          </button>
                        </div>
                        <button
                          data-rating-trigger
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openRatingEditor(spotlightMovie, e.currentTarget);
                          }}
                          className="flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-600 px-3 py-2 text-xs font-extrabold text-black shadow-md shadow-amber-500/30 transition-transform active:scale-95"
                          aria-label={`Edit rating for ${getDisplayTitle(spotlightMovie)}`}
                        >
                          <Star className="w-3.5 h-3.5 fill-current" />
                          <span>{withComputedRating(spotlightMovie).toFixed(1)}</span>
                          <Pencil className="h-3 w-3 opacity-55" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {remainingMovies.length > 0 && (
                  <motion.div ref={gridRef} onKeyDown={handleGridKeyDown} tabIndex={0} className={`md:col-span-3 w-full pt-1 outline-none ${gridClass}`}>
                    {remainingMovies.map((item, index) => (
                      <motion.div key={mediaKey(item)} variants={gridItemVariants} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.15 }}>
                        <div ref={(el) => { if (el) cardRefs.current[index] = el; }} onFocus={() => setFocusedIndex(index)} onClick={() => onMediaClick(item.id, activeFilter)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onMediaClick(item.id, activeFilter); } }} className="group block w-full text-left cursor-pointer min-w-0 active:scale-[0.98] transition-transform duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 rounded-[24px]">
                          <div className="relative pb-0">
                            <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[22px] border border-amber-500/25 bg-black shadow-xl">
                              {!item.posterPath && <LoadingPoster />}
                              {item.posterPath ? (
                                <img
                                  src={getPosterUrl(item.posterPath)}
                                  alt={getDisplayTitle(item)}
                                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-zinc-950">
                                  {activeFilter === "movie" ? (
                                    <Clapperboard className="h-7 w-7 text-red-400/50" />
                                  ) : (
                                    <Tv className="h-7 w-7 text-sky-400/50" />
                                  )}
                                </div>
                              )}

                              <div className={`absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-lg border bg-black/65 backdrop-blur-md ${activeFilter === "movie" ? "border-red-400/30 text-red-400" : "border-sky-400/30 text-sky-400"}`}>
                                {activeFilter === "movie" ? <Clapperboard className="h-3.5 w-3.5" /> : <Tv className="h-3.5 w-3.5" />}
                              </div>

                              <button
                                data-rating-trigger
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  openRatingEditor(item, e.currentTarget);
                                }}
                                className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-gradient-to-br from-amber-400 via-amber-500 to-yellow-600 px-2 py-1 text-[10px] font-extrabold text-black shadow-md shadow-amber-500/30 active:scale-95 transition-transform touch-manipulation"
                                aria-label={`Edit rating for ${getDisplayTitle(item)}`}
                              >
                                <Star className="h-2.5 w-2.5 fill-current" />
                                <span>{withComputedRating(item).toFixed(1)}</span>
                                <Pencil className="h-2.5 w-2.5 opacity-55" />
                              </button>

                              <button
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  openShare(item);
                                }}
                                className="absolute right-2 bottom-2 z-10 hidden sm:flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/45 text-white/85 opacity-0 transition-all duration-200 group-hover:opacity-100 active:scale-95 touch-manipulation"
                                aria-label="Share"
                              >
                                <Share2 className="h-3.5 w-3.5" />
                              </button>

                              <button
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  toggleFavorite(item);
                                }}
                                className="absolute left-2 bottom-2 z-10 transition-all duration-200 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 active:scale-90 touch-manipulation"
                                aria-label="Toggle favorite"
                              >
                                {favoriteKeys[mediaKey(item)] ? (
                                  <div className="p-1.5 sm:p-2 rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-md shadow-rose-500/30">
                                    <Heart className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                                  </div>
                                ) : (
                                  <div className="p-1.5 sm:p-2 rounded-xl border border-white/10 bg-black/65 text-white/85 backdrop-blur-md hover:text-white">
                                    <Heart className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                  </div>
                                )}
                              </button>
                            </div>
                          </div>
                          <div className="px-1 pt-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h4 className="line-clamp-2 text-xs font-bold text-white transition-colors group-hover:text-amber-300 sm:text-sm">{getDisplayTitle(item)}</h4>
                                <span className="mt-1 flex items-center gap-1 text-[10px] font-medium text-zinc-500 sm:text-[11px]"><Calendar className="h-3 w-3 text-green-500" />{getReleaseYear(item)}</span>
                              </div>
                              <button onClick={(e) => { e.preventDefault(); e.stopPropagation(); openShare(item); }} className="lg:hidden flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300"><Share2 className="h-3.5 w-3.5" /></button>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>
        {editingKey && editingItem && (
          <motion.div
            data-rating-editor
            initial={{ opacity: 0, scale: 0.96, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="fixed z-[140] w-[204px] rounded-2xl border border-white/10 bg-[#0b0b0d]/95 p-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-2xl"
            style={{ top: ratingEditorPosition.top, left: ratingEditorPosition.left }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <span className="text-[10px] font-semibold text-zinc-400">Your rating</span>
              <span className="text-xs font-extrabold text-amber-300">{withComputedRating(editingItem).toFixed(1)}</span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {Array.from({ length: 20 }, (_, i) => (i + 1) * 0.5).map((score) => {
                const active = Math.abs(withComputedRating(editingItem) - score) < 0.001;
                const saving = savingRatingKey === editingKey;
                return (
                  <button
                    key={score}
                    type="button"
                    disabled={saving}
                    onClick={() => saveQuickRating(editingItem, score)}
                    className={`h-7 rounded-lg text-[10px] font-black transition-all active:scale-95 disabled:cursor-wait disabled:opacity-60 ${active
                      ? "bg-gradient-to-b from-amber-300 to-amber-500 text-black shadow-[0_3px_10px_rgba(245,158,11,0.25)]"
                      : "border border-white/[0.06] bg-white/[0.05] text-zinc-200 hover:bg-white/10"
                      }`}
                    aria-label={`Rate ${getDisplayTitle(editingItem)} ${score} out of 10`}
                  >
                    {Number.isInteger(score) ? score : score.toFixed(1)}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={deletingRatingKey === editingKey || savingRatingKey === editingKey}
              onClick={() => deleteRating(editingItem)}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-[10px] font-bold text-rose-400 transition-all hover:bg-rose-500/15 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{deletingRatingKey === editingKey ? "Deleting…" : "Delete rating"}</span>
            </button>
            <div className="mt-2 min-h-4 px-1 text-[9px] font-medium">
              {savingRatingKey === editingKey ? (
                <span className="text-zinc-400">Saving rating…</span>
              ) : deletingRatingKey === editingKey ? (
                <span className="text-rose-400">Removing rating…</span>
              ) : ratingSaveError ? (
                <span className="text-red-400">{ratingSaveError}</span>
              ) : (
                <span className="text-zinc-600">0.5–10 in half-point steps</span>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ShareSheet payload={sharePayload} onClose={() => setSharePayload(null)} />
      <style>{`@keyframes shimmer{100%{transform:translateX(200%)}}`}</style>
    </motion.div>
  );
};

export default UserRatingSection;