import { TMDB_API_KEY } from '../config/env.ts';
import React, { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../config/firebase.ts";
import PosterImage from './PosterImage.tsx';

interface FilmCardProps {
  id: number;
  title?: string;
  name?: string;
  vote_average?: number;
  backdrop_path?: string | null;
  poster_path?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  genre_ids?: number[];
  genres?: { id: number; name: string }[];
  media_type?: "movie" | "tv";
}

const genreMapping: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action",
  10762: "Kids",
  10763: "News",
  10764: "Reality",
  10765: "Sci-Fi",
  10766: "Soap",
  10767: "Talk",
  10768: "War",
};

const shortGenreNames: Record<string, string> = {
  "Action & Adventure": "Action",
  "Sci-Fi & Fantasy": "Sci-Fi",
  "Science Fiction": "Sci-Fi",
  "War & Politics": "War",
};

const formatGenreLabel = (raw: string): string => shortGenreNames[raw] || raw;

const API_KEY = TMDB_API_KEY;

const canPreview = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const GENRE_CHIP_CLASS =
  "relative inline-flex max-w-full items-center overflow-hidden truncate rounded-[8px] border border-white/[0.16] bg-white/[0.11] px-2 py-1 text-[11px] font-semibold leading-none tracking-[-0.005em] text-zinc-100 shadow-[inset_0_0.5px_0_rgba(255,255,255,0.22),0_1px_3px_rgba(0,0,0,0.25)] backdrop-blur-md transition-colors duration-200 group-hover:border-white/[0.24] group-hover:bg-white/[0.16] group-hover:text-white sm:px-2.5 sm:py-[5px] sm:text-[11.5px]";

const resolveAmbientUrl = (src: string): string => {
  const value = src.trim();
  if (!value) return '';
  if (/^(https?:|data:|blob:)/i.test(value)) return value;
  return `https://image.tmdb.org/t/p/w300/${value.replace(/^\/+/, '')}`;
};

const FilmCard: React.FC<FilmCardProps> = ({
  id,
  title,
  name,
  vote_average,
  backdrop_path,
  poster_path,
  release_date,
  first_air_date,
  genre_ids,
  genres,
  media_type,
}) => {
  const [trailerUrl, setTrailerUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [userRating, setUserRating] = useState<number | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    let mounted = true;
    const loadRating = async () => {
      try {
        const ref = doc(db, "ratings", String(id));
        const snap = await getDoc(ref);
        if (mounted && snap.exists()) {
          const data = snap.data();
          const r = typeof data?.rating === "number" ? data.rating : null;
          setUserRating(r);
        }
      } catch {
        if (mounted) setUserRating(null);
      }
    };
    loadRating();
    return () => {
      mounted = false;
    };
  }, [id]);

  const handleMouseEnter = async () => {
    if (!canPreview()) return;
    const token = ++requestId.current;
    setIsHovered(true);
    setIsPlaying(true);
    try {
      const type = media_type || (title ? "movie" : "tv");
      const res = await fetch(
        `https://api.themoviedb.org/3/${type}/${id}/videos?api_key=${API_KEY}`
      );
      const data = await res.json().catch(() => null);
      if (token !== requestId.current) return;
      if (data && Array.isArray(data.results) && data.results.length) {
        const trailer =
          data.results.find((v: any) => v.type === "Trailer" && v.site === "YouTube") ||
          data.results.find((v: any) => v.site === "YouTube");
        if (trailer && trailer.key) {
          setTrailerUrl(`https://www.youtube.com/embed/${trailer.key}?autoplay=1&mute=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3`);
          return;
        }
      }
      setTrailerUrl(null);
    } catch {
      if (token === requestId.current) setTrailerUrl(null);
    }
  };

  const handleMouseLeave = () => {
    requestId.current += 1;
    setIsHovered(false);
    setIsPlaying(false);
    setTrailerUrl(null);
  };

  const imagePath = backdrop_path || poster_path || "";
  const ambientSrc = resolveAmbientUrl(imagePath);
  const date = release_date || first_air_date || "";
  const parsedYear = date ? new Date(date).getFullYear() : NaN;
  const year = Number.isFinite(parsedYear) ? String(parsedYear) : "";
  const displayTitle = title || name || "Untitled";
  const rating = typeof vote_average === "number" && vote_average > 0 ? vote_average.toFixed(1) : null;

  const rawGenres: string[] =
    Array.isArray(genre_ids) && genre_ids.length
      ? genre_ids.map((gid) => genreMapping[gid]).filter(Boolean)
      : Array.isArray(genres) && genres.length
        ? genres.map((g) => genreMapping[g.id] || formatGenreLabel(g.name)).filter(Boolean)
        : [];

  const genreNames = Array.from(new Set(rawGenres));

  return (
    <article
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="group relative flex w-full flex-col overflow-hidden rounded-[18px] bg-[#0B0C0F] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.09),0_12px_32px_rgba(0,0,0,0.45)] transition-[transform,box-shadow] duration-300 ease-smooth hover:-translate-y-1 hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16),0_20px_48px_rgba(0,0,0,0.6)] active:scale-[0.985] sm:rounded-[20px]"
    >
      <div className="relative aspect-[16/10] w-full select-none overflow-hidden bg-[#0E1013]">
        <PosterImage
          src={imagePath || null}
          size="w780"
          alt={displayTitle}
          fallbackLabel="No preview image"
          imageClassName="transition-transform duration-500 ease-smooth group-hover:scale-[1.04]"
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/45 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/35 via-black/10 to-transparent"
        />

        <div
          className={`absolute inset-x-2.5 top-2.5 z-30 flex items-center justify-between gap-1.5 transition-opacity duration-300 sm:inset-x-3 sm:top-3 ${
            trailerUrl && isPlaying && isHovered ? "opacity-0" : "opacity-100"
          }`}
        >
          {rating ? (
            <span className="inline-flex items-center gap-1 rounded-[9px] border border-white/[0.14] bg-black/45 px-2 py-1 shadow-[0_2px_10px_rgba(0,0,0,0.35),inset_0_0.5px_0_rgba(255,255,255,0.18)] backdrop-blur-xl backdrop-saturate-150 sm:rounded-[10px] sm:px-2.5">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-none tabular-nums tracking-tight text-white sm:text-[12px]">
                {rating}
              </span>
            </span>
          ) : (
            <span />
          )}

          {userRating !== null && (
            <span className="inline-flex items-center rounded-[9px] border border-red-400/20 bg-red-950/55 px-2 py-1 text-[11px] font-medium leading-none tabular-nums text-red-100 shadow-[inset_0_0.5px_0_rgba(255,255,255,0.12)] backdrop-blur-xl sm:rounded-[10px] sm:px-2.5">
              You {userRating}
            </span>
          )}
        </div>

        {trailerUrl && isPlaying && (
          <div className="pointer-events-none absolute inset-0 z-0 h-full w-full">
            <iframe
              src={trailerUrl}
              className="h-full w-full scale-[1.05] object-cover"
              allow="autoplay; fullscreen"
              tabIndex={-1}
              loading="lazy"
              title={`${displayTitle} preview`}
            />
          </div>
        )}
      </div>

      <div
        className="relative isolate flex flex-1 flex-col justify-between gap-2 overflow-hidden rounded-b-[18px] border-t border-white/[0.12] px-3 pb-3 pt-2.5 sm:gap-2.5 sm:rounded-b-[20px] sm:px-3.5 sm:pb-3.5 sm:pt-2.5"
        style={{ WebkitMaskImage: '-webkit-radial-gradient(white, black)' }}
      >
        {/* Ambient blurred artwork layer echoing each title's bottom colors */}
        {ambientSrc && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-b-[inherit]">
            <img
              src={ambientSrc}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full scale-150 object-cover object-bottom blur-2xl saturate-150 brightness-[0.65]"
            />
          </div>
        )}
        {/* Frosted glass scrim for crisp readability across bright and dark art */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] rounded-b-[inherit] bg-gradient-to-b from-black/35 via-black/[0.48] to-black/[0.64] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
        />

        <div className="relative z-10 flex items-baseline justify-between gap-2">
          <h3 className="min-w-0 flex-1 truncate text-[14.5px] font-bold leading-snug tracking-[-0.015em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)] sm:text-[15.5px]">
            {displayTitle}
          </h3>
          {year && (
            <span className="shrink-0 text-[11.5px] font-semibold tabular-nums tracking-[0.03em] text-zinc-200/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)] sm:text-[12px]">
              {year}
            </span>
          )}
        </div>

        <div className="relative z-10 flex min-h-[24px] items-center gap-1.5 overflow-hidden">
          {genreNames.length > 0 ? (
            genreNames.slice(0, 2).map((genre) => (
              <span key={genre} className={GENRE_CHIP_CLASS}>
                {genre}
              </span>
            ))
          ) : (
            <span className={GENRE_CHIP_CLASS}>
              {media_type === "tv" ? "Series" : "Film"}
            </span>
          )}
        </div>
      </div>
    </article>
  );
};

export default FilmCard;