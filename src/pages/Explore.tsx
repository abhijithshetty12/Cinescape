import { TMDB_API_KEY } from '../config/env.ts';
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Star, Clapperboard, Tv, TrendingUp, Calendar, Filter, ChevronDown, Search, X, Play, Loader2, ImageOff, CheckCheck, BookmarkCheck, Heart, ListChecks } from "lucide-react";
import PosterImage from "../components/PosterImage.tsx";
import EmptyState from "../components/EmptyState.tsx";
import { PosterSkeleton } from "../components/MediaSkeleton.tsx";
import { fetchMediaByType, searchTMDB, fetchGenres, MediaItem } from "../services/tmdb.ts";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../config/firebase.ts";
import { useAuth } from "../context/AuthContext.tsx";

const LOGO_CACHE = new Map<string, string | null>();

const CircularRating = ({ rating }: { rating: number }) => {
  const percentage = Math.round((rating / 10) * 100);
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percentage / 100) * circumference;
  const color = percentage >= 70 ? "#22c55e" : percentage >= 50 ? "#eab308" : "#ef4444";

  return (
    <div className="relative w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center bg-black/60 backdrop-blur-md rounded-full border border-white/10 shadow-lg">
      <svg className="w-7 h-7 sm:w-9 sm:h-9 -rotate-90" viewBox="0 0 40 40">
        <circle cx="20" cy="20" r={radius} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="3" />
        <circle cx="20" cy="20" r={radius} fill="none" stroke={color} strokeWidth="3" strokeDasharray={circumference} strokeDashoffset={offset} strokeLinecap="round" className="transition-all duration-700 ease-out" />
      </svg>
      <span className="absolute text-[8px] sm:text-[9px] font-bold text-white tracking-tighter">{percentage}%</span>
    </div>
  );
};

const SkeletonCard = () => <PosterSkeleton className="rounded-xl border border-white/[0.05] bg-zinc-950/40 p-1.5" withCaption />;

const MovieCard = ({
  movie,
  mediaType,
  index,
  status,
}: {
  movie: MediaItem;
  mediaType: "movie" | "tv";
  index: number;
  status: { watched: boolean; watchlist: boolean; favorite: boolean; myList: boolean };
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [imageErrors, setImageErrors] = useState<{ poster?: boolean; backdrop?: boolean }>({});

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index * 0.05, 0.3), ease: "easeOut" }}
      className="group relative"
    >
      <Link aria-label={`Open ${movie.title}`} className="focus-ring block rounded-2xl" to={mediaType === "movie" ? `/movie/${movie.id}` : `/tv/${movie.id}`}>
        <div
          className="relative aspect-[2/3] overflow-hidden rounded-xl bg-zinc-900 border border-white/[0.08] shadow-[0_8px_20px_rgba(0,0,0,0.3)] transition-all duration-500 sm:rounded-2xl hover:shadow-2xl hover:shadow-red-900/10 hover:border-white/20 sm:hover:-translate-y-1"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          <PosterImage
            src={!imageErrors.poster ? movie.image : null}
            alt={movie.title}
            fallbackLabel="No image"
            onImageError={() => setImageErrors((previous) => ({ ...previous, poster: true }))}
            imageClassName={`transition-transform duration-700 ${isHovered && movie.backdrop && !imageErrors.backdrop ? 'scale-105' : 'scale-100'}`}
          />

          {movie.backdrop && !imageErrors.backdrop && (
            <PosterImage
              src={movie.backdrop}
              size="original"
              alt=""
              onImageError={() => setImageErrors((previous) => ({ ...previous, backdrop: true }))}
              className={`transition-opacity duration-700 ${isHovered ? 'opacity-100' : 'opacity-0'}`}
            />
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/10 to-transparent opacity-70 group-hover:opacity-90 transition-opacity duration-500" />

          <div className="absolute top-1.5 right-1.5 z-10 sm:top-2.5 sm:right-2.5">
            <CircularRating rating={movie.rating} />
          </div>

          {movie.year > 0 && (
            <div className="absolute top-2 left-2 z-10 bg-black/60 backdrop-blur-md border border-white/10 rounded-md px-1.5 py-0.5">
              <span className="text-[9px] sm:text-[10px] font-semibold text-white/90">{movie.year}</span>
            </div>
          )}

          <div className="absolute bottom-0 left-0 right-0 p-2 sm:p-3 z-10">
            <div className="transform transition-all duration-500 translate-y-1 group-hover:translate-y-0">
              <h3 className="text-white font-bold text-[12px] sm:text-sm md:text-base leading-tight mb-1 line-clamp-2 drop-shadow-md">
                {movie.title}
              </h3>

              {movie.videoUrl && (
                <div className="flex items-center gap-1 text-red-400 text-[10px] font-semibold opacity-0 group-hover:opacity-100 transition-opacity duration-500">
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>Watch Now</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </Link>

      {(status.watched || status.watchlist || status.favorite || status.myList) && (
        <div className="pointer-events-none absolute bottom-0 right-1.5 z-20 flex translate-y-1/2 items-center -space-x-1 sm:right-2 sm:-space-x-1">
          {status.watched && <span title="Watched" className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-zinc-950 bg-emerald-500 text-white shadow-md sm:h-5 sm:w-5"><CheckCheck className="h-2.5 w-2.5 stroke-[3]" /></span>}
          {status.myList && <span title="In My List" className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-zinc-950 bg-violet-500 text-white shadow-md sm:h-5 sm:w-5"><ListChecks className="h-2.5 w-2.5 stroke-[2.5]" /></span>}
          {status.watchlist && <span title="In Watchlist" className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-zinc-950 bg-blue-500 text-white shadow-md sm:h-5 sm:w-5"><BookmarkCheck className="h-2.5 w-2.5 stroke-[2.5]" /></span>}
          {status.favorite && <span title="Favourite" className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-zinc-950 bg-rose-500 text-white shadow-md sm:h-5 sm:w-5"><Heart className="h-2.5 w-2.5 fill-current stroke-[2]" /></span>}
        </div>
      )}
    </motion.div>
  );
};

const HeroBanner = ({
  featured,
  mediaType,
}: {
  featured: MediaItem | null;
  mediaType: "movie" | "tv";
}) => {
  const [heroImageError, setHeroImageError] = useState(false);
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [isLogoLoading, setIsLogoLoading] = useState(true);

  const current = featured;

  useEffect(() => {
    setHeroImageError(false);
  }, [current?.id]);

  useEffect(() => {
    if (!current) return;
    const cacheKey = `${mediaType}-${current.id}`;

    if (LOGO_CACHE.has(cacheKey)) {
      setLogoPath(LOGO_CACHE.get(cacheKey) || null);
      setIsLogoLoading(false);
      return;
    }

    let cancelled = false;
    setIsLogoLoading(true);
    setLogoPath(null);

    const fetchLogo = async () => {
      try {
        const res = await fetch(`https://api.themoviedb.org/3/${mediaType}/${current.id}/images?api_key=${TMDB_API_KEY}&include_image_language=en,null`);
        const data = await res.json();
        const logos = data.logos || [];
        let bestLogo = null;

        if (logos.length > 0) {
          logos.sort((a: any, b: any) => (b.vote_average || 0) - (a.vote_average || 0));
          bestLogo = `https://image.tmdb.org/t/p/w500${logos[0].file_path}`;
        }

        LOGO_CACHE.set(cacheKey, bestLogo);

        if (!cancelled) {
          setLogoPath(bestLogo);
          setIsLogoLoading(false);
        }
      } catch {
        LOGO_CACHE.set(cacheKey, null);
        if (!cancelled) {
          setLogoPath(null);
          setIsLogoLoading(false);
        }
      }
    };

    fetchLogo();

    return () => {
      cancelled = true;
    };
// eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, mediaType]);

  if (!current) return null;

  const heroImageSrc = current.backdrop || current.image?.replace("w500", "original");

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.8 }}
      className="relative w-full h-[42vh] min-h-[320px] max-h-[460px] md:h-[55vh] lg:h-[65vh] lg:max-h-[600px] overflow-hidden rounded-[20px] md:rounded-[28px] mb-4 md:mb-8 group bg-zinc-950 border border-white/[0.05] shadow-[0_16px_50px_rgba(0,0,0,0.4)]"
    >
      {heroImageSrc && !heroImageError ? (
        <img
          src={heroImageSrc}
          alt={current.title}
          onError={() => setHeroImageError(true)}
          className="absolute inset-0 w-full h-full object-cover object-top"
        />
      ) : (
        <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-zinc-900 to-zinc-950 text-zinc-500">
          <ImageOff className="w-10 h-10 text-zinc-700 stroke-[1.5]" />
          <span className="text-xs font-medium tracking-wide">No Preview Available</span>
        </div>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/50 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/20 to-transparent" />

      <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-6 md:p-10 pt-16">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="max-w-2xl drop-shadow-md"
        >
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            <span className="px-2 py-0.5 bg-red-600 rounded-md text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-white shadow-sm">
              {mediaType === "movie" ? "Featured" : "Featured Series"}
            </span>
            <div className="flex items-center gap-1 bg-black/50 backdrop-blur-md border border-white/10 px-1.5 py-0.5 rounded-md">
              <Star className="w-2.5 h-2.5 text-amber-400 fill-amber-400" />
              <span className="text-zinc-100 font-bold text-[9px] sm:text-[10px]">{current.rating.toFixed(1)}</span>
            </div>
            {current.year > 0 && (
              <span className="text-zinc-200 text-[9px] sm:text-[10px] font-bold bg-black/50 backdrop-blur-md border border-white/10 px-1.5 py-0.5 rounded-md">
                {current.year}
              </span>
            )}
          </div>

          {isLogoLoading ? (
            <div className="h-[30px] xs:h-[40px] sm:h-[60px] md:h-[80px] w-40 sm:w-56 bg-white/10 animate-pulse rounded-md mb-2 sm:mb-3" />
          ) : logoPath ? (
            <img
              src={logoPath}
              alt={current.title}
              className="max-h-[35px] xs:max-h-[45px] sm:max-h-[65px] md:max-h-[85px] w-auto max-w-[70%] sm:max-w-full object-contain object-left drop-shadow-xl mb-2 sm:mb-3"
            />
          ) : (
            <h1 className="text-lg xs:text-xl sm:text-3xl md:text-4xl font-black text-white mb-1.5 sm:mb-2 tracking-tight leading-tight uppercase drop-shadow-lg line-clamp-2">
              {current.title}
            </h1>
          )}

          {current.overview && (
            <p className="text-zinc-300 text-[10px] sm:text-xs md:text-sm line-clamp-2 mb-3 max-w-lg leading-relaxed font-medium drop-shadow-md">
              {current.overview}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={mediaType === "movie" ? `/movie/${current.id}` : `/tv/${current.id}`}
              className="hero-btn-glow group relative flex items-center justify-center gap-1.5 px-4 py-2 sm:px-5 sm:py-2.5 rounded-lg font-bold text-white text-[10px] sm:text-xs uppercase tracking-wider overflow-hidden shadow-md"
            >
              <Play className="w-3 h-3 fill-white relative z-10 group-hover:scale-110 transition-transform" />
              <span className="relative z-10">View Details</span>
            </Link>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {current.genre.slice(0, 2).map((g) => (
                <span
                  key={g}
                  className="shrink-0 px-2 py-1 bg-black/60 backdrop-blur-md border border-white/10 rounded-md text-[8px] sm:text-[9px] font-bold uppercase tracking-wider text-zinc-300"
                >
                  {g}
                </span>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
};

const Explore = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchQuery = searchParams.get("search");

  const [movies, setMovies] = useState<MediaItem[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [mediaType, setMediaType] = useState<"movie" | "tv">("movie");
  const [genres, setGenres] = useState<{ id: number; name: string }[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState("popularity.desc");
  const [sortOpen, setSortOpen] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [watchedIds, setWatchedIds] = useState<Set<number>>(new Set());
  const [watchlistIds, setWatchlistIds] = useState<Set<number>>(new Set());
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [myListIds, setMyListIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!user?.uid) {
      setWatchedIds(new Set()); setWatchlistIds(new Set()); setFavoriteIds(new Set()); setMyListIds(new Set());
      return;
    }
    const normalizeId = (data: any, fallback = "") => Number(data?.movieId ?? data?.mediaId ?? data?.id ?? fallback.replace(/^(movie|tv)-/, ""));
    const normalizeType = (data: any, fallback = "") => data?.mediaType ?? data?.type ?? (fallback.startsWith("tv-") ? "tv" : "movie");
    const wanted = (data: any, fallback = "") => normalizeType(data, fallback) === mediaType;
    const stops: Array<() => void> = [];
    stops.push(onSnapshot(collection(db, `users/${user.uid}/history`), snap => setWatchedIds(new Set(snap.docs.filter(d => wanted(d.data(), d.id)).map(d => normalizeId(d.data(), d.id)).filter(Boolean)))));
    stops.push(onSnapshot(collection(db, `users/${user.uid}/watchlist`), snap => setWatchlistIds(new Set(snap.docs.filter(d => wanted(d.data(), d.id)).map(d => normalizeId(d.data(), d.id)).filter(Boolean)))));
    stops.push(onSnapshot(collection(db, `users/${user.uid}/favouriteMedia`), snap => setFavoriteIds(new Set(snap.docs.filter(d => wanted(d.data(), d.id)).map(d => normalizeId(d.data(), d.id)).filter(Boolean)))));
    const itemStops = new Map<string, () => void>();
    stops.push(onSnapshot(collection(db, `users/${user.uid}/customWatchlists`), snap => {
      const ids = new Set<number>();
      snap.docs.forEach(folder => {
        const legacy = Array.isArray(folder.data().items) ? folder.data().items : [];
        legacy.filter((item: any) => wanted(item)).forEach((item: any) => { const id = normalizeId(item); if (id) ids.add(id); });
        if (!itemStops.has(folder.id)) {
          itemStops.set(folder.id, onSnapshot(collection(db, `users/${user.uid}/customWatchlists/${folder.id}/items`), items => {
            setMyListIds(prev => {
              const next = new Set(prev);
              items.docs.filter(d => wanted(d.data(), d.id)).forEach(d => { const id = normalizeId(d.data(), d.id); if (id) next.add(id); });
              return next;
            });
          }));
        }
      });
      setMyListIds(prev => new Set([...prev, ...ids]));
    }));
    return () => { stops.forEach(stop => stop()); itemStops.forEach(stop => stop()); };
  }, [user?.uid, mediaType]);

  const observerRef = useRef<IntersectionObserver | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const sortRef = useRef<HTMLDivElement | null>(null);

  const sortOptions = useMemo(() => [
    { value: "popularity.desc", label: "Most Popular", icon: TrendingUp },
    { value: "vote_average.desc", label: "Top Rated", icon: Star },
    { value: "release_date.desc", label: "Newest", icon: Calendar },
  ], []);

  useEffect(() => {
    const loadGenres = async () => {
      const g = await fetchGenres(mediaType);
      setGenres(g);
    };
    loadGenres();
  }, [mediaType]);

  const loadMedia = useCallback(
    async (currentPage: number, reset: boolean = false) => {
      if (loading) return;
      setLoading(true);

      let data: MediaItem[] = [];

      if (searchQuery) {
        data = await searchTMDB(searchQuery, currentPage, mediaType);
      } else {
        data = await fetchMediaByType(mediaType, currentPage, sortBy, selectedGenre ?? undefined);
      }

      if (reset) {
        setMovies(data);
        setPage(1);
        setHasMore(data.length >= 20);
      } else {
        setMovies((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const newItems = data.filter((m) => !existingIds.has(m.id));
          return [...prev, ...newItems];
        });
        setHasMore(data.length >= 20);
      }

      setLoading(false);
      setInitialLoading(false);
    },
    [mediaType, searchQuery, sortBy, selectedGenre, loading]
  );

  useEffect(() => {
    setInitialLoading(true);
    setMovies([]);
    setPage(1);
    setHasMore(true);
    loadMedia(1, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaType, searchQuery, sortBy, selectedGenre]);

  useEffect(() => {
    if (observerRef.current) observerRef.current.disconnect();

    observerRef.current = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loading) {
          const nextPage = page + 1;
          setPage(nextPage);
          loadMedia(nextPage);
        }
      },
      { rootMargin: "300px" }
    );

    if (sentinelRef.current) observerRef.current.observe(sentinelRef.current);
    return () => observerRef.current?.disconnect();
  }, [page, hasMore, loading, loadMedia]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const handleMediaTypeChange = (type: "movie" | "tv") => {
    if (type === mediaType) return;
    setMediaType(type);
    setSelectedGenre(null);
  };

  const activeSortLabel = sortOptions.find((s) => s.value === sortBy)?.label;

  const featured = useMemo(() => {
    if (movies.length === 0) return null;
    const withBackdrop = movies.filter((m) => m.backdrop);
    if (withBackdrop.length > 0) {
      return withBackdrop.reduce((best, curr) => curr.rating > best.rating ? curr : best);
    }
    return movies[0];
  }, [movies]);

  if (initialLoading && movies.length === 0) {
    return (
      <div role="status" className="min-h-screen bg-[#09090b]">
        <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-6">
          <div className="mb-4 h-[42vh] rounded-[20px] bg-white/[0.03] animate-pulse" />
          <div className="flex items-center gap-2 mb-4">
            <div className="h-8 w-32 bg-white/[0.03] rounded-lg animate-pulse" />
            <div className="h-8 w-24 bg-white/[0.03] rounded-lg animate-pulse" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-5">
            {Array.from({ length: 10 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] pb-24">
      <div className="container mx-auto px-3 sm:px-4 pt-2 sm:pt-4 md:pt-6">
        {!searchQuery && <HeroBanner featured={featured} mediaType={mediaType} />}

        {searchQuery && (
          <div className="mb-6 pt-4">
            <div className="flex items-center gap-2 text-white mb-1">
              <Search className="w-5 h-5 text-red-500" />
              <h1 className="text-xl md:text-2xl font-bold">Results for "{searchQuery}"</h1>
            </div>
            <p className="text-zinc-400 text-xs ml-7">{movies.length} {mediaType === "movie" ? "movies" : "series"} found</p>
          </div>
        )}

        <div className="sticky top-[56px] sm:top-[64px] z-30 mb-4 md:mb-6 -mx-3 sm:-mx-4 px-3 sm:px-4 py-2.5 bg-[#09090b]/95 backdrop-blur-xl border-y border-white/[0.06] shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 lg:gap-4">
            <div className="flex items-center justify-between gap-2 w-full lg:w-auto shrink-0">
              <div className="relative flex items-center p-0.5 bg-neutral-900/60 backdrop-blur-xl rounded-lg border border-white/[0.04]">
                <button
                  type="button"
                  onClick={() => handleMediaTypeChange("movie")}
                  className={`relative z-10 px-3 py-1.5 text-[11px] font-bold tracking-wide uppercase transition-colors duration-300 rounded-md flex items-center gap-1.5 ${mediaType === "movie" ? "text-neutral-950" : "text-zinc-400 hover:text-zinc-200"}`}
                >
                  <Clapperboard className="w-3 h-3" />
                  <span>Movies</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMediaTypeChange("tv")}
                  className={`relative z-10 px-3 py-1.5 text-[11px] font-bold tracking-wide uppercase transition-colors duration-300 rounded-md flex items-center gap-1.5 ${mediaType === "tv" ? "text-neutral-950" : "text-zinc-400 hover:text-zinc-200"}`}
                >
                  <Tv className="w-3 h-3" />
                  <span>Series</span>
                </button>
                <motion.div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-red-500 to-orange-500 rounded-md shadow-sm pointer-events-none"
                  animate={{ x: mediaType === "movie" ? "0%" : "100%" }}
                  transition={{ duration: 0.3, ease: "easeOut" }}
                  style={{ width: "50%", zIndex: 0 }}
                />
              </div>

              {!searchQuery && (
                <div className="relative lg:hidden" ref={sortRef}>
                  <button
                    onClick={() => setSortOpen(!sortOpen)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900/60 border border-white/5 rounded-lg text-[11px] font-medium text-zinc-300"
                  >
                    <Filter className="w-3 h-3" />
                    <span>{activeSortLabel}</span>
                    <ChevronDown className={`w-3 h-3 transition-transform ${sortOpen ? "rotate-180" : ""}`} />
                  </button>
                  <AnimatePresence>
                    {sortOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98 }}
                        className="absolute right-0 mt-1 w-40 bg-zinc-900/95 backdrop-blur-xl border border-white/10 rounded-lg shadow-xl overflow-hidden z-50"
                      >
                        {sortOptions.map((option) => (
                          <button
                            key={option.value}
                            onClick={() => { setSortBy(option.value); setSortOpen(false); }}
                            className={`w-full flex items-center gap-2 px-3 py-2 text-[11px] font-medium transition-colors ${sortBy === option.value ? "bg-red-600/10 text-red-400" : "text-zinc-300 hover:bg-white/5"}`}
                          >
                            <option.icon className="w-3 h-3" />
                            {option.label}
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>

            {!searchQuery && genres.length > 0 && (
              <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar py-0.5">
                <div className="inline-flex items-center gap-1.5">
                  <button
                    onClick={() => setSelectedGenre(null)}
                    className={`shrink-0 px-3 py-1 rounded-full text-[10px] font-medium transition-all border ${selectedGenre === null ? "bg-red-600/20 border-red-500/40 text-red-400" : "bg-zinc-900/60 border-white/5 text-zinc-400"}`}
                  >
                    All
                  </button>
                  {genres.map((g) => (
                    <button
                      key={g.id}
                      onClick={() => setSelectedGenre(selectedGenre === g.id ? null : g.id)}
                      className={`shrink-0 px-3 py-1 rounded-full text-[10px] font-medium transition-all border ${selectedGenre === g.id ? "bg-red-600/20 border-red-500/40 text-red-400" : "bg-zinc-900/60 border-white/5 text-zinc-400"}`}
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!searchQuery && (
              <div className="relative hidden lg:block shrink-0 ml-auto" ref={sortRef}>
                <button
                  onClick={() => setSortOpen(!sortOpen)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900/60 border border-white/5 rounded-lg text-[11px] font-medium text-zinc-300 hover:text-white transition-colors"
                >
                  <Filter className="w-3 h-3" />
                  <span>{activeSortLabel}</span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${sortOpen ? "rotate-180" : ""}`} />
                </button>
                <AnimatePresence>
                  {sortOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      className="absolute right-0 mt-1 w-40 bg-zinc-900/95 backdrop-blur-xl border border-white/10 rounded-lg shadow-xl overflow-hidden z-50"
                    >
                      {sortOptions.map((option) => (
                        <button
                          key={option.value}
                          onClick={() => { setSortBy(option.value); setSortOpen(false); }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-[11px] font-medium transition-colors ${sortBy === option.value ? "bg-red-600/10 text-red-400" : "text-zinc-300 hover:bg-white/5"}`}
                        >
                          <option.icon className="w-3 h-3" />
                          {option.label}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>

        {!searchQuery && (
          <div className="flex items-center gap-2 mb-3 px-1">
            {mediaType === "movie" ? <Clapperboard className="w-4 h-4 text-red-500" /> : <Tv className="w-4 h-4 text-red-500" />}
            <h2 className="text-base sm:text-lg font-bold text-white">
              {selectedGenre ? genres.find((g) => g.id === selectedGenre)?.name : mediaType === "movie" ? "Popular Movies" : "Popular Series"}
            </h2>
            {selectedGenre && (
              <button onClick={() => setSelectedGenre(null)} className="flex items-center gap-1 px-1.5 py-0.5 bg-zinc-900 border border-white/10 rounded-full text-[10px] text-zinc-400">
                <X className="w-2.5 h-2.5" /> Clear
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-2 gap-y-4 sm:gap-3 md:gap-4">
          <AnimatePresence mode="popLayout">
            {movies.map((movie, index) => (
              <MovieCard
                key={`${movie.id}-${index}`}
                movie={movie}
                mediaType={mediaType}
                index={index}
                status={{ watched: watchedIds.has(movie.id), watchlist: watchlistIds.has(movie.id), favorite: favoriteIds.has(movie.id), myList: myListIds.has(movie.id) }}
              />
            ))}
          </AnimatePresence>
        </div>

        {loading && movies.length > 0 && (
          <div className="flex justify-center mt-8">
            <Loader2 className="w-6 h-6 text-red-500 animate-spin" />
          </div>
        )}

        {!loading && movies.length === 0 && (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title="No results found"
            description="Try adjusting your filters or search query."
            action={searchQuery
              ? <button type="button" onClick={() => setSearchParams({})} className="min-h-10 rounded-lg bg-white px-4 text-xs font-semibold text-zinc-950">Clear search</button>
              : selectedGenre
                ? <button type="button" onClick={() => setSelectedGenre(null)} className="min-h-10 rounded-lg bg-white px-4 text-xs font-semibold text-zinc-950">Clear filters</button>
                : undefined}
            className="mt-4"
          />
        )}

        <div ref={sentinelRef} className="h-10 mt-4" />
      </div>

      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
};

export default Explore;