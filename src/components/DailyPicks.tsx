import { TMDB_API_KEY } from '../config/env.ts';
import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import { Star, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { collection, onSnapshot } from "firebase/firestore";
import { useAuth } from "../context/AuthContext.tsx";
import { db } from "../config/firebase.ts";
import {
    TasteSignal,
    buildTasteProfile,
    explainCandidate,
    scoreCandidate,
} from "../services/tasteModel.ts";

type MediaType = "movie" | "tv";

type HistorySignal = {
    id: string;
    mediaType: MediaType;
    genres: string[];
    watchedAt?: unknown;
};

const readGenres = (data: Record<string, any>): string[] =>
    Array.isArray(data.genres)
        ? data.genres.filter(
            (genre: unknown): genre is string =>
                typeof genre === "string" && Boolean(genre.trim()),
        )
        : [];

type FavouriteTalentSignal = {
    id: string;
    name: string;
};

type DailyPick = {
    id: number;
    title: string;
    mediaType: MediaType;
    posterPath: string;
    releaseDate: string;
    voteAverage: number;
    voteCount: number;
    popularity: number;
    genreIds: number[];
    sourceGenres: string[];
    talentNames: string[];
};

type GenreMaps = {
    movie: Map<string, number>;
    tv: Map<string, number>;
};

const TMDB_BASE = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

const normalizeGenre = (value: string) => value.trim().toLowerCase();

const daySeed = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
        now.getDate(),
    ).padStart(2, "0")}`;
};

const hashString = (value: string) => {
    let hash = 2166136261;

    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }

    return hash >>> 0;
};

const seededShuffle = <T,>(items: T[], seedValue: string) => {
    const result = [...items];
    let seed = hashString(seedValue) || 1;

    const random = () => {
        seed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        seed ^= seed + Math.imul(seed ^ (seed >>> 7), 61 | seed);
        return ((seed ^ (seed >>> 14)) >>> 0) / 4294967296;
    };

    for (let index = result.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(random() * (index + 1));
        [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }

    return result;
};

const mergePick = (
    target: Map<string, DailyPick>,
    incoming: DailyPick,
) => {
    const key = `${incoming.mediaType}-${incoming.id}`;
    const existing = target.get(key);

    if (!existing) {
        target.set(key, incoming);
        return;
    }

    target.set(key, {
        ...existing,
        posterPath: existing.posterPath || incoming.posterPath,
        releaseDate: existing.releaseDate || incoming.releaseDate,
        voteAverage: Math.max(existing.voteAverage, incoming.voteAverage),
        voteCount: Math.max(existing.voteCount, incoming.voteCount),
        popularity: Math.max(existing.popularity, incoming.popularity),
        genreIds: Array.from(new Set([...existing.genreIds, ...incoming.genreIds])),
        sourceGenres: Array.from(
            new Set([...existing.sourceGenres, ...incoming.sourceGenres]),
        ),
        talentNames: Array.from(
            new Set([...existing.talentNames, ...incoming.talentNames]),
        ),
    });
};

const toPick = (
    raw: any,
    mediaType: MediaType,
    sourceGenres: string[] = [],
    talentNames: string[] = [],
): DailyPick | null => {
    const id = Number(raw?.id);

    if (!Number.isFinite(id) || id <= 0) return null;

    return {
        id,
        title: raw.title || raw.name || "Untitled",
        mediaType,
        posterPath: raw.poster_path ? `${IMAGE_BASE}${raw.poster_path}` : "",
        releaseDate: raw.release_date || raw.first_air_date || "",
        voteAverage: Number(raw.vote_average) || 0,
        voteCount: Number(raw.vote_count) || 0,
        popularity: Number(raw.popularity) || 0,
        genreIds: Array.isArray(raw.genre_ids)
            ? raw.genre_ids.map(Number).filter(Number.isFinite)
            : [],
        sourceGenres,
        talentNames,
    };
};

const DailyPicks: React.FC = () => {
    const { user } = useAuth();

    const [history, setHistory] = useState<HistorySignal[]>([]);
    const [watchlistSignals, setWatchlistSignals] = useState<TasteSignal[]>([]);
    const [ratingSignals, setRatingSignals] = useState<TasteSignal[]>([]);
    const [favouriteTalents, setFavouriteTalents] = useState<
        FavouriteTalentSignal[]
    >([]);
    const [items, setItems] = useState<DailyPick[]>([]);
    const [loading, setLoading] = useState(true);
    const [visibleCount, setVisibleCount] = useState(16);

    useEffect(() => {
        if (!user?.uid) {
            setHistory([]);
            setFavouriteTalents([]);
            return;
        }

        const historyUnsubscribe = onSnapshot(
            collection(db, `users/${user.uid}/history`),
            (snapshot) => {
                const nextHistory = snapshot.docs.map((historyDoc) => {
                    const data = historyDoc.data();
                    const rawType = data.mediaType;
                    const mediaType: MediaType = rawType === "tv" ? "tv" : "movie";

                    return {
                        id: String(data.movieId ?? data.id ?? historyDoc.id),
                        mediaType,
                        genres: readGenres(data),
                        watchedAt: data.watchedDate ?? data.addedAt ?? null,
                    };
                });

                setHistory(nextHistory);
            },
            () => setHistory([]),
        );

        const talentsUnsubscribe = onSnapshot(
            collection(db, `users/${user.uid}/favouriteTalents`),
            (snapshot) => {
                const nextTalents = snapshot.docs
                    .map((talentDoc) => {
                        const data = talentDoc.data();
                        const id = String(data.talentId ?? data.id ?? "");

                        if (!id) return null;

                        return {
                            id,
                            name: String(data.name || "Favourite talent"),
                        };
                    })
                    .filter(
                        (
                            talent,
                        ): talent is FavouriteTalentSignal => talent !== null,
                    );

                setFavouriteTalents(nextTalents);
            },
            () => setFavouriteTalents([]),
        );

        const watchlistUnsubscribe = onSnapshot(
            collection(db, `users/${user.uid}/watchlist`),
            (snapshot) => {
                setWatchlistSignals(
                    snapshot.docs.map((entry) => {
                        const data = entry.data();
                        return {
                            id: String(data.movieId ?? data.id ?? entry.id),
                            mediaType: (data.mediaType === "tv" ? "tv" : "movie") as MediaType,
                            genres: readGenres(data),
                            watchedAt: data.addedAt ?? null,
                            source: "watchlist" as const,
                        };
                    }),
                );
            },
            () => setWatchlistSignals([]),
        );

        const ratingsUnsubscribe = onSnapshot(
            collection(db, `users/${user.uid}/ratings`),
            (snapshot) => {
                setRatingSignals(
                    snapshot.docs
                        .map((entry) => {
                            const data = entry.data();
                            const rating = Number(data.rating);
                            if (!Number.isFinite(rating) || rating <= 0) return null;
                            return {
                                id: String(data.movieId ?? data.id ?? entry.id),
                                mediaType: (data.mediaType === "tv" ? "tv" : "movie") as MediaType,
                                genres: readGenres(data),
                                rating,
                                watchedAt: data.ratedAt ?? data.updatedAt ?? null,
                                source: "rating" as const,
                            };
                        })
                        .filter((signal): signal is TasteSignal => signal !== null),
                );
            },
            () => setRatingSignals([]),
        );

        return () => {
            historyUnsubscribe();
            talentsUnsubscribe();
            watchlistUnsubscribe();
            ratingsUnsubscribe();
        };
    }, [user?.uid]);

    // Live taste signals: watching, rating and queueing all change the model.
    const signals = useMemo<TasteSignal[]>(() => [
        ...history.map((item) => ({
            id: item.id,
            mediaType: item.mediaType,
            genres: item.genres,
            watchedAt: item.watchedAt,
            source: "history" as const,
        })),
        ...ratingSignals,
        ...watchlistSignals,
    ], [history, ratingSignals, watchlistSignals]);

    const tasteProfile = useMemo(() => buildTasteProfile(signals), [signals]);

    const topGenres = useMemo(() => tasteProfile.topGenres, [tasteProfile]);

    useEffect(() => {
        let cancelled = false;

        const fetchDailyPicks = async () => {
            setLoading(true);
            setVisibleCount(16);

            try {
                const genreResponses = await Promise.all([
                    axios
                        .get(`${TMDB_BASE}/genre/movie/list`, {
                            params: {
                                api_key: TMDB_API_KEY,
                                language: "en-US",
                            },
                        })
                        .catch(() => ({ data: { genres: [] } })),
                    axios
                        .get(`${TMDB_BASE}/genre/tv/list`, {
                            params: {
                                api_key: TMDB_API_KEY,
                                language: "en-US",
                            },
                        })
                        .catch(() => ({ data: { genres: [] } })),
                ]);

                const genreMaps: GenreMaps = {
                    movie: new Map<string, number>(),
                    tv: new Map<string, number>(),
                };

                (genreResponses[0].data.genres || []).forEach((genre: any) => {
                    if (genre?.name && genre?.id) {
                        genreMaps.movie.set(normalizeGenre(genre.name), Number(genre.id));
                    }
                });

                (genreResponses[1].data.genres || []).forEach((genre: any) => {
                    if (genre?.name && genre?.id) {
                        genreMaps.tv.set(normalizeGenre(genre.name), Number(genre.id));
                    }
                });

                const topGenreIds = {
                    movie: new Map<number, string>(),
                    tv: new Map<number, string>(),
                };

                topGenres.forEach((genreName) => {
                    const normalized = normalizeGenre(genreName);
                    const movieGenreId = genreMaps.movie.get(normalized);
                    const tvGenreId = genreMaps.tv.get(normalized);

                    if (movieGenreId) topGenreIds.movie.set(movieGenreId, genreName);
                    if (tvGenreId) topGenreIds.tv.set(tvGenreId, genreName);
                });

                const candidates = new Map<string, DailyPick>();
                const watchedKeys = new Set(
                    history.map((item) => `${item.mediaType}-${item.id}`),
                );

                const addPick = (pick: DailyPick | null) => {
                    if (!pick || !pick.posterPath) return;
                    if (watchedKeys.has(`${pick.mediaType}-${pick.id}`)) return;
                    mergePick(candidates, pick);
                };

                const trendingRequests: Promise<void>[] = (
                    ["movie", "tv"] as MediaType[]
                ).map(async (mediaType) => {
                    try {
                        const response = await axios.get(
                            `${TMDB_BASE}/trending/${mediaType}/day`,
                            {
                                params: {
                                    api_key: TMDB_API_KEY,
                                    language: "en-US",
                                },
                            },
                        );

                        (response.data.results || []).forEach((raw: any) => {
                            const rawGenreIds = Array.isArray(raw.genre_ids)
                                ? raw.genre_ids.map(Number)
                                : [];

                            const matchedGenres = rawGenreIds
                                .map((genreId: number) => topGenreIds[mediaType].get(genreId))
                                .filter(
                                    (genreName: string | undefined): genreName is string =>
                                        Boolean(genreName),
                                );

                            if (topGenres.length > 0 && matchedGenres.length === 0) return;

                            addPick(toPick(raw, mediaType, matchedGenres));
                        });
                    } catch {
                        return;
                    }
                });

                const discoverRequests: Promise<void>[] = (
                    ["movie", "tv"] as MediaType[]
                ).map(async (mediaType) => {
                    const ids = [...topGenreIds[mediaType].keys()];
                    if (!ids.length) return;

                    try {
                        const response = await axios.get(
                            `${TMDB_BASE}/discover/${mediaType}`,
                            {
                                params: {
                                    api_key: TMDB_API_KEY,
                                    language: "en-US",
                                    sort_by: "popularity.desc",
                                    with_genres: ids.join("|"),
                                    "vote_count.gte": mediaType === "movie" ? 100 : 50,
                                    page: 1,
                                },
                            },
                        );

                        (response.data.results || []).slice(0, 14).forEach((raw: any) => {
                            const rawGenreIds = Array.isArray(raw.genre_ids)
                                ? raw.genre_ids.map(Number)
                                : [];

                            const matchedGenres = rawGenreIds
                                .map((genreId: number) => topGenreIds[mediaType].get(genreId))
                                .filter(
                                    (genreName: string | undefined): genreName is string =>
                                        Boolean(genreName),
                                );

                            addPick(toPick(raw, mediaType, matchedGenres));
                        });
                    } catch {
                        return;
                    }
                });

                const talentRequests = favouriteTalents
                    .slice(0, 8)
                    .map(async (talent) => {
                        try {
                            const response = await axios.get(
                                `${TMDB_BASE}/person/${talent.id}/combined_credits`,
                                {
                                    params: {
                                        api_key: TMDB_API_KEY,
                                        language: "en-US",
                                    },
                                },
                            );

                            (response.data.cast || [])
                                .filter(
                                    (raw: any) =>
                                        raw.media_type === "movie" || raw.media_type === "tv",
                                )
                                .sort(
                                    (a: any, b: any) =>
                                        Number(b.popularity || 0) - Number(a.popularity || 0),
                                )
                                .slice(0, 18)
                                .forEach((raw: any) => {
                                    const mediaType: MediaType =
                                        raw.media_type === "tv" ? "tv" : "movie";

                                    const matchedGenres = Array.isArray(raw.genre_ids)
                                        ? raw.genre_ids
                                            .map((genreId: number) =>
                                                topGenreIds[mediaType].get(Number(genreId)),
                                            )
                                            .filter(
                                                (
                                                    genreName: string | undefined,
                                                ): genreName is string => Boolean(genreName),
                                            )
                                        : [];

                                    addPick(
                                        toPick(
                                            raw,
                                            mediaType,
                                            matchedGenres,
                                            [talent.name],
                                        ),
                                    );
                                });
                        } catch {
                            return;
                        }
                    });

                await Promise.allSettled([
                    ...trendingRequests,
                    ...discoverRequests,
                    ...talentRequests,
                ]);

                if (candidates.size < 8) {
                    const fallbackResponses = await Promise.all([
                        axios
                            .get(`${TMDB_BASE}/trending/movie/day`, {
                                params: { api_key: TMDB_API_KEY },
                            })
                            .catch(() => ({ data: { results: [] } })),
                        axios
                            .get(`${TMDB_BASE}/trending/tv/day`, {
                                params: { api_key: TMDB_API_KEY },
                            })
                            .catch(() => ({ data: { results: [] } })),
                    ]);

                    (fallbackResponses[0].data.results || []).forEach((raw: any) =>
                        addPick(toPick(raw, "movie")),
                    );
                    (fallbackResponses[1].data.results || []).forEach((raw: any) =>
                        addPick(toPick(raw, "tv")),
                    );
                }

                const ranked = [...candidates.values()]
                    .map((pick) => {
                        // Learned score: genre affinity from the live taste
                        // profile, plus quality, popularity and favourite talent.
                        const modelScore = scoreCandidate(
                            {
                                genres: pick.sourceGenres,
                                voteAverage: pick.voteAverage,
                                voteCount: pick.voteCount,
                                popularity: pick.popularity,
                                talentMatch: Math.min(1, pick.talentNames.length / 2),
                            },
                            tasteProfile,
                        );
                        const freshnessTieBreak =
                            (hashString(`${daySeed()}-${pick.mediaType}-${pick.id}`) % 1000) /
                            1000;

                        return {
                            pick,
                            score: modelScore * 10 + freshnessTieBreak * 0.8,
                        };
                    })
                    .sort((a, b) => b.score - a.score);

                const topBand = seededShuffle(
                    ranked.slice(0, 12),
                    `${daySeed()}-top`,
                );
                const discoveryBand = seededShuffle(
                    ranked.slice(12),
                    `${daySeed()}-discovery`,
                );
                const selected = [...topBand, ...discoveryBand]
                    .slice(0, 40) 
                    .map((entry) => entry.pick);

                if (!cancelled) {
                    setItems(selected);
                }
            } catch {
                if (!cancelled) {
                    setItems([]);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        fetchDailyPicks();

        return () => {
            cancelled = true;
        };
    }, [history, signals, tasteProfile, favouriteTalents, topGenres]);

    if (!user) return null;

    return (
        <section className="relative mb-8 font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Helvetica_Neue',Helvetica,Arial,sans-serif] tracking-tight antialiased sm:mb-12 bg-[#050505] -mx-4 px-4 py-6 sm:mx-0 sm:rounded-2xl sm:px-6">
            <div className="relative z-10 mb-5 flex items-center gap-3">
                <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                    For You
                </h2>
            </div>

            <div className="relative z-10">
                {loading ? (
                    <div className="flex min-h-[220px] items-center gap-3 overflow-hidden py-2">
                        {Array.from({ length: 6 }).map((_, index) => (
                            <div key={index} className="w-32 shrink-0 sm:w-36 md:w-40">
                                <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-white/[0.03] animate-pulse" />
                                <div className="mt-2.5 h-3.5 w-4/5 rounded-full bg-white/[0.03] animate-pulse" />
                                <div className="mt-1.5 h-2.5 w-2/5 rounded-full bg-white/[0.03] animate-pulse" />
                            </div>
                        ))}
                    </div>
                ) : items.length > 0 ? (
                    <>
                        <div className="-mx-2 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-2 pb-4 pt-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-4">
                            {items.slice(0, visibleCount).map((item, index) => {
                                const year = item.releaseDate
                                    ? new Date(item.releaseDate).getFullYear()
                                    : null;
                                const primaryReason = explainCandidate(
                                    item.sourceGenres,
                                    tasteProfile,
                                    item.talentNames[0],
                                );

                                return (
                                    <motion.div
                                        key={`${item.mediaType}-${item.id}`}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{
                                            duration: 0.4,
                                            delay: Math.min(index * 0.035, 0.3),
                                            ease: [0.16, 1, 0.3, 1],
                                        }}
                                        className="group w-32 shrink-0 snap-start sm:w-36 md:w-40"
                                    >
                                        <Link to={`/${item.mediaType}/${item.id}`} className="block">
                                            <div className="relative aspect-[2/3] overflow-hidden rounded-lg bg-zinc-900">
                                                <img
                                                    src={item.posterPath}
                                                    alt={item.title}
                                                    loading="lazy"
                                                    className="h-full w-full object-cover transition-opacity duration-300 group-hover:opacity-80"
                                                />
                                            </div>
                                            <div className="px-0.5 pt-2.5">
                                                <h3 className="truncate text-sm font-bold text-white group-hover:text-zinc-300 transition-colors">
                                                    {item.title}
                                                </h3>
                                                
                                                <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                                                    {item.voteAverage > 0 && (
                                                        <>
                                                            <span className="flex items-center gap-0.5">
                                                                {/* Shiny Gold Star */}
                                                                <Star className="h-3 w-3 fill-amber-400 text-amber-400 drop-shadow-[0_0_4px_rgba(251,191,36,0.8)]" />
                                                                {item.voteAverage.toFixed(1)}
                                                            </span>
                                                            <span className="text-zinc-600">•</span>
                                                        </>
                                                    )}
                                                    <span>{year || "—"}</span>
                                                    <span className="text-zinc-600">•</span>
                                                    <span>{item.mediaType === "tv" ? "Series" : "Movie"}</span>
                                                </div>
                                                {primaryReason && (
                                                    <p className="mt-1 truncate text-[10px] text-zinc-500 font-medium">
                                                        {primaryReason}
                                                    </p>
                                                )}
                                            </div>
                                        </Link>
                                    </motion.div>
                                );
                            })}
                            
                            {/* Load More Button */}
                            {items.length > visibleCount && (
                                <div className="flex w-32 shrink-0 items-center justify-center sm:w-36 md:w-40 h-[192px] sm:h-[216px] md:h-[240px]">
                                    <button 
                                        onClick={() => setVisibleCount(prev => prev + 10)} 
                                        className="flex flex-col items-center gap-2 text-zinc-500 hover:text-white transition-colors group"
                                    >
                                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/5 border border-white/10 group-hover:bg-white/10 transition-colors">
                                            <Plus className="h-6 w-6" />
                                        </div>
                                        <span className="text-xs font-semibold">Load More</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    </>
                ) : (
                    <div className="flex min-h-[220px] flex-col items-center justify-center px-4 text-center">
                        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
                            <Star className="h-5 w-5 text-zinc-400" />
                        </div>
                        <h3 className="text-sm font-bold text-white">
                            Your Daily Picks are warming up
                        </h3>
                        <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-400">
                            Watch a few titles or follow your favourite talents and this section will become more personal.
                        </p>
                    </div>
                )}
            </div>
        </section>
    );
};

export default DailyPicks;