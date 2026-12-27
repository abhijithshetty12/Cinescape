import { TMDB_API_KEY } from '../config/env.ts';
import { mediaRoutePath } from '../utils/routes.ts';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Compass, Shuffle, X } from "lucide-react";
import { HiCheck, HiOutlineHandThumbDown, HiOutlineHandThumbUp, HiPlus, HiStar } from "react-icons/hi2";
import { CompassIcon, PopcornIcon, SparkleIcon } from "@phosphor-icons/react";
import { Link } from "react-router-dom";
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    onSnapshot,
    serverTimestamp,
    setDoc,
} from "firebase/firestore";
import { useAuth } from "../context/AuthContext.tsx";
import { db } from "../config/firebase.ts";
import { TasteSignal, buildTasteProfile, normalizeGenre } from "../services/tasteModel.ts";
import {
    LibraryItem,
    MediaType,
    PickCandidate,
    RecommendationFeedback,
    ScoredPick,
    buildInterestProfile,
    dayStartTimestamp,
    pickKey,
    rankPicks,
    rankingWeightsFor,
    selectDailyPicks,
} from "../services/dailyPicks.ts";

type FavouriteTalentSignal = {
    id: string;
    name: string;
};

type LoadedState = {
    history: boolean;
    ratings: boolean;
    watchlist: boolean;
    favourites: boolean;
    talents: boolean;
};

type DailyPick = ScoredPick;

type PendingCandidate = {
    raw: any;
    mediaType: MediaType;
    talentName?: string;
};

const TMDB_BASE = "https://api.themoviedb.org/3";
const IMAGE_BASE = "https://image.tmdb.org/t/p/w500";
const TARGET_PICKS = 30;
const SKIPPED_GENRE_OPTIONS = ["Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama", "Fantasy", "Horror", "Romance", "Sci-Fi", "Thriller"];
const GROUP_MODES: { key: "solo" | "family" | "friends"; label: string }[] = [
    { key: "solo", label: "Just me" },
    { key: "family", label: "Family" },
    { key: "friends", label: "Friends" },
];
const FAMILY_BLOCKED_GENRES = new Set(["horror", "thriller", "crime", "war"]);
const isFamilySafePick = (pick: DailyPick) => pick.genres.length > 0
    && !pick.genres.some((genre) => FAMILY_BLOCKED_GENRES.has(normalizeGenre(genre)));

const todayKey = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
        now.getDate(),
    ).padStart(2, "0")}`;
};

const readGenres = (data: Record<string, any>): string[] =>
    Array.isArray(data.genres)
        ? data.genres.filter(
            (genre: unknown): genre is string =>
                typeof genre === "string" && Boolean(genre.trim()),
        )
        : [];

const readMediaType = (data: Record<string, any>, docId: string): MediaType =>
    data.mediaType === "tv" || data.type === "tv" || docId.startsWith("tv-") ? "tv" : "movie";

const readMediaId = (data: Record<string, any>, docId: string): string =>
    String(data.movieId ?? data.mediaId ?? data.id ?? docId.replace(/^(movie|tv)-/, ""));

const readTitle = (data: Record<string, any>): string =>
    String(data.title || data.name || "Untitled").slice(0, 160);

const readStoredPick = (raw: any): DailyPick | null => {
    const id = Number(raw?.id);
    if (!Number.isFinite(id) || id <= 0) return null;
    const mediaType: MediaType = raw?.mediaType === "tv" ? "tv" : "movie";
    return {
        id,
        title: String(raw?.title || "Untitled"),
        mediaType,
        posterPath: String(raw?.posterPath || ""),
        releaseDate: String(raw?.releaseDate || ""),
        voteAverage: Number(raw?.voteAverage) || 0,
        voteCount: Number(raw?.voteCount) || 0,
        popularity: Number(raw?.popularity) || 0,
        genres: Array.isArray(raw?.genres)
            ? raw.genres.filter((genre: unknown): genre is string => typeof genre === "string")
            : [],
        originalLanguage: String(raw?.originalLanguage || ""),
        talentNames: Array.isArray(raw?.talentNames)
            ? raw.talentNames.filter((name: unknown): name is string => typeof name === "string")
            : [],
        score: Number(raw?.score) || 0,
        tasteScore: Number(raw?.tasteScore) || 0,
        interestScore: Number(raw?.interestScore) || 0,
        discoveryScore: Number(raw?.discoveryScore) || 0,
        qualityRating: Number(raw?.qualityRating) || 0,
        isDiscovery: raw?.isDiscovery === true,
        reason: String(raw?.reason || ""),
    };
};

const dedupePicks = (picks: DailyPick[]): DailyPick[] => {
    const seen = new Set<string>();
    return picks.filter((pick) => {
        const key = pickKey(pick);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

const toFeedback = (key: string, data: Record<string, any>): RecommendationFeedback | null => {
    const action = data?.action === "not_interested"
        ? "not_interested"
        : data?.action === "more_like_this"
            ? "more_like_this"
            : null;
    if (!action) return null;
    return {
        mediaKey: String(data?.mediaKey || key),
        action,
        genres: Array.isArray(data?.genres)
            ? data.genres.filter((genre: unknown): genre is string => typeof genre === "string")
            : [],
        title: typeof data?.title === "string" ? data.title : "",
    };
};

const formatDayLabel = (dayKey: string) => {
    const parsed = new Date(`${dayKey}T00:00:00`);
    if (!Number.isFinite(parsed.getTime())) return dayKey;
    return parsed.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

const DailyPicks: React.FC = () => {
    const { user } = useAuth();
    const reduceMotion = useReducedMotion();
    const [dayKey] = useState(() => todayKey());
    const [historyItems, setHistoryItems] = useState<LibraryItem[]>([]);
    const [ratingItems, setRatingItems] = useState<LibraryItem[]>([]);
    const [watchlistItems, setWatchlistItems] = useState<LibraryItem[]>([]);
    const [favouriteItems, setFavouriteItems] = useState<LibraryItem[]>([]);
    const [favouriteTalents, setFavouriteTalents] = useState<FavouriteTalentSignal[]>([]);
    const [libraryLoaded, setLibraryLoaded] = useState<LoadedState>({
        history: false,
        ratings: false,
        watchlist: false,
        favourites: false,
        talents: false,
    });
    const [feedback, setFeedback] = useState<RecommendationFeedback[]>([]);
    const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(new Set());
    const [boostedKeys, setBoostedKeys] = useState<Set<string>>(new Set());
    const [pendingKeys, setPendingKeys] = useState<Set<string>>(new Set());
    const [items, setItems] = useState<DailyPick[]>([]);
    const [phase, setPhase] = useState<"idle" | "loading" | "generating" | "ready">("loading");
    const [visibleCount, setVisibleCount] = useState(16);
    const [skippedGenres, setSkippedGenres] = useState<string[]>(() => {
        try {
            const raw = window.localStorage.getItem(`cinescape:daily:skip:${todayKey()}`);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed.filter((genre): genre is string => typeof genre === "string") : [];
        } catch {
            return [];
        }
    });
    const [groupMode, setGroupMode] = useState<"solo" | "family" | "friends">(() => {
        try {
            const raw = window.localStorage.getItem("cinescape:daily:group");
            return raw === "family" || raw === "friends" ? raw : "solo";
        } catch {
            return "solo";
        }
    });
    const [showSkipMenu, setShowSkipMenu] = useState(false);
    const [surpriseOrder, setSurpriseOrder] = useState<string[]>([]);
    const startedRef = useRef("");
    const mountedRef = useRef(true);
    const runIdRef = useRef(0);
    const abortRef = useRef<AbortController | null>(null);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            runIdRef.current += 1;
            abortRef.current?.abort();
        };
    }, []);

    useEffect(() => {
        if (!user?.uid) {
            setHistoryItems([]);
            setRatingItems([]);
            setWatchlistItems([]);
            setFavouriteItems([]);
            setFavouriteTalents([]);
            setLibraryLoaded({ history: false, ratings: false, watchlist: false, favourites: false, talents: false });
            return;
        }
        const uid = user.uid;
        setLibraryLoaded({ history: false, ratings: false, watchlist: false, favourites: false, talents: false });
        const mark = (key: keyof LoadedState) =>
            setLibraryLoaded((previous) => (previous[key] ? previous : { ...previous, [key]: true }));

        const historyStop = onSnapshot(
            collection(db, `users/${uid}/history`),
            (snapshot) => {
                setHistoryItems(snapshot.docs.map((entry) => {
                    const data = entry.data();
                    const mediaType = readMediaType(data, entry.id);
                    const id = readMediaId(data, entry.id);
                    return {
                        mediaKey: `${mediaType}-${id}`,
                        id,
                        mediaType,
                        title: readTitle(data),
                        genres: readGenres(data),
                        addedAt: data.watchedDate ?? data.timestamp ?? null,
                        source: "history" as const,
                    };
                }).filter((item) => Boolean(item.id) && item.id !== "undefined"));
                mark("history");
            },
            () => {
                setHistoryItems([]);
                mark("history");
            },
        );

        const ratingsStop = onSnapshot(
            collection(db, `users/${uid}/ratings`),
            (snapshot) => {
                const next: LibraryItem[] = [];
                snapshot.docs.forEach((entry) => {
                    const data = entry.data();
                    const rating = Number(data.rating ?? data.value);
                    if (!Number.isFinite(rating) || rating <= 0) return;
                    const mediaType = readMediaType(data, entry.id);
                    const id = readMediaId(data, entry.id);
                    if (!id) return;
                    next.push({
                        mediaKey: `${mediaType}-${id}`,
                        id,
                        mediaType,
                        title: readTitle(data),
                        genres: readGenres(data),
                        rating,
                        addedAt: data.ratedAt ?? data.updatedAt ?? data.timestamp ?? null,
                        source: "rating",
                    });
                });
                setRatingItems(next);
                mark("ratings");
            },
            () => {
                setRatingItems([]);
                mark("ratings");
            },
        );

        const watchlistStop = onSnapshot(
            collection(db, `users/${uid}/watchlist`),
            (snapshot) => {
                setWatchlistItems(snapshot.docs.map((entry) => {
                    const data = entry.data();
                    const mediaType = readMediaType(data, entry.id);
                    const id = readMediaId(data, entry.id);
                    return {
                        mediaKey: `${mediaType}-${id}`,
                        id,
                        mediaType,
                        title: readTitle(data),
                        genres: readGenres(data),
                        addedAt: data.addedAt ?? null,
                        source: "watchlist" as const,
                    };
                }).filter((item) => Boolean(item.id)));
                mark("watchlist");
            },
            () => {
                setWatchlistItems([]);
                mark("watchlist");
            },
        );

        const favouritesStop = onSnapshot(
            collection(db, `users/${uid}/favouriteMedia`),
            (snapshot) => {
                setFavouriteItems(snapshot.docs.map((entry) => {
                    const data = entry.data();
                    const mediaType = readMediaType(data, entry.id);
                    const id = readMediaId(data, entry.id);
                    return {
                        mediaKey: `${mediaType}-${id}`,
                        id,
                        mediaType,
                        title: readTitle(data),
                        genres: readGenres(data),
                        addedAt: data.addedAt ?? data.createdAt ?? null,
                        source: "favourite" as const,
                    };
                }).filter((item) => Boolean(item.id)));
                mark("favourites");
            },
            () => {
                setFavouriteItems([]);
                mark("favourites");
            },
        );

        const talentsStop = onSnapshot(
            collection(db, `users/${uid}/favouriteTalents`),
            (snapshot) => {
                setFavouriteTalents(snapshot.docs.map((entry) => {
                    const data = entry.data();
                    const id = String(data.talentId ?? data.id ?? "").replace(/^talent-/, "");
                    if (!id) return null;
                    return { id, name: String(data.name || "Favourite talent") };
                }).filter((talent): talent is FavouriteTalentSignal => talent !== null));
                mark("talents");
            },
            () => {
                setFavouriteTalents([]);
                mark("talents");
            },
        );

        return () => {
            historyStop();
            ratingsStop();
            watchlistStop();
            favouritesStop();
            talentsStop();
        };
    }, [user?.uid]);

    useEffect(() => {
        startedRef.current = "";
        abortRef.current?.abort();
        abortRef.current = null;
        if (!user?.uid) {
            runIdRef.current += 1;
            setItems([]);
            setFeedback([]);
            setDismissedKeys(new Set());
            setBoostedKeys(new Set());
            setPhase("loading");
            return;
        }
        const runId = ++runIdRef.current;
        let active = true;
        const uid = user.uid;
        setPhase("loading");
        setItems([]);
        void (async () => {
            let saved: DailyPick[] = [];
            try {
                const snapshot = await getDoc(doc(db, "users", uid, "dailyPicks", dayKey));
                const rawItems = snapshot.exists() && Array.isArray(snapshot.data().items) ? snapshot.data().items : [];
                saved = dedupePicks(rawItems.map(readStoredPick).filter((item: DailyPick | null): item is DailyPick => item !== null));
            } catch {
                saved = [];
            }
            let entries: RecommendationFeedback[] = [];
            try {
                const snapshot = await getDocs(collection(db, "users", uid, "recommendationFeedback"));
                entries = snapshot.docs
                    .map((entry) => toFeedback(entry.id, entry.data()))
                    .filter((entry): entry is RecommendationFeedback => entry !== null);
            } catch {
                entries = [];
            }
            if (!active || runIdRef.current !== runId || !mountedRef.current) return;
            setFeedback(entries);
            setDismissedKeys(new Set(entries.filter((entry) => entry.action === "not_interested").map((entry) => entry.mediaKey)));
            setBoostedKeys(new Set(entries.filter((entry) => entry.action === "more_like_this").map((entry) => entry.mediaKey)));
            if (saved.length) {
                setItems(dedupePicks(saved));
                setPhase("ready");
            } else {
                setPhase("generating");
            }
        })();
        return () => {
            active = false;
            if (runIdRef.current === runId) runIdRef.current += 1;
            abortRef.current?.abort();
            abortRef.current = null;
        };
    }, [user?.uid, dayKey]);

    const libraryItems = useMemo<LibraryItem[]>(() => {
        const base = [...historyItems, ...ratingItems, ...watchlistItems, ...favouriteItems];
        const genreLookup = new Map<string, string[]>();
        base.forEach((item) => {
            if (item.genres.length && !genreLookup.has(item.mediaKey)) genreLookup.set(item.mediaKey, item.genres);
        });
        return base.map((item) => (item.genres.length ? item : { ...item, genres: genreLookup.get(item.mediaKey) ?? [] }));
    }, [historyItems, ratingItems, watchlistItems, favouriteItems]);

    const tasteSignals = useMemo<TasteSignal[]>(() => libraryItems.map((item) => ({
        id: item.id,
        mediaType: item.mediaType,
        genres: item.genres,
        rating: item.rating,
        watchedAt: item.addedAt,
        source: item.source,
    })), [libraryItems]);

    const tasteProfile = useMemo(() => buildTasteProfile(tasteSignals), [tasteSignals]);
    const interestProfile = useMemo(
        () => buildInterestProfile(libraryItems, feedback, dayStartTimestamp(dayKey)),
        [libraryItems, feedback, dayKey],
    );
    const librarySize = useMemo(() => new Set(libraryItems.map((item) => item.mediaKey)).size, [libraryItems]);

    const likedTitles = useMemo(() => libraryItems
        .filter((item) => item.title && item.title !== "Untitled" && (
            item.source === "favourite"
            || (item.source === "rating" && (item.rating ?? 0) >= 7)
            || item.source === "history"
        ))
        .map((item) => ({
            title: item.title,
            genres: item.genres,
            strength: item.source === "favourite" ? 3 : item.source === "rating" ? 2 + (item.rating ?? 0) / 10 : 1,
        }))
        .filter((item) => item.genres.length > 0), [libraryItems]);

    const excludedKeys = useMemo(() => new Set<string>([
        ...libraryItems.map((item) => item.mediaKey),
        ...feedback.filter((entry) => entry.action === "not_interested").map((entry) => entry.mediaKey),
    ].filter(Boolean)), [libraryItems, feedback]);

    const libraryReady = libraryLoaded.history && libraryLoaded.ratings && libraryLoaded.watchlist
        && libraryLoaded.favourites && libraryLoaded.talents;

    const generatePicks = useCallback(async (uid: string) => {
        const runId = ++runIdRef.current;
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        const isCurrent = () => mountedRef.current && runIdRef.current === runId && !controller.signal.aborted;
        const topGenres = tasteProfile.topGenres;
        const context = {
            profile: tasteProfile,
            interest: interestProfile,
            weights: rankingWeightsFor(tasteProfile.interactions, librarySize),
            topGenres,
            likedTitles,
            dayKey,
        };
        try {
            const [movieGenreResponse, tvGenreResponse] = await Promise.all([
                axios.get(`${TMDB_BASE}/genre/movie/list`, {
                    params: { api_key: TMDB_API_KEY, language: "en-US" },
                    signal: controller.signal,
                }).catch(() => ({ data: { genres: [] } })),
                axios.get(`${TMDB_BASE}/genre/tv/list`, {
                    params: { api_key: TMDB_API_KEY, language: "en-US" },
                    signal: controller.signal,
                }).catch(() => ({ data: { genres: [] } })),
            ]);
            if (!isCurrent()) return;

            const genreNames: Record<MediaType, Map<number, string>> = {
                movie: new Map(),
                tv: new Map(),
            };
            (movieGenreResponse.data.genres || []).forEach((genre: any) => {
                if (genre?.id && genre?.name) genreNames.movie.set(Number(genre.id), String(genre.name));
            });
            (tvGenreResponse.data.genres || []).forEach((genre: any) => {
                if (genre?.id && genre?.name) genreNames.tv.set(Number(genre.id), String(genre.name));
            });

            const topGenreIds: Record<MediaType, number[]> = { movie: [], tv: [] };
            (["movie", "tv"] as MediaType[]).forEach((mediaType) => {
                genreNames[mediaType].forEach((name, genreId) => {
                    if (topGenres.some((genre) => normalizeGenre(genre) === normalizeGenre(name))) {
                        topGenreIds[mediaType].push(genreId);
                    }
                });
            });

            const candidates = new Map<string, PickCandidate>();
            const addCandidate = (raw: any, mediaType: MediaType, talentNames: string[] = []) => {
                const id = Number(raw?.id);
                if (!Number.isFinite(id) || id <= 0) return;
                const posterPath = raw?.poster_path ? `${IMAGE_BASE}${raw.poster_path}` : "";
                if (!posterPath) return;
                const key = `${mediaType}-${id}`;
                if (excludedKeys.has(key)) return;
                if (skippedGenres.length && Array.isArray(raw?.genre_ids)) {
                    const skipSet = new Set(skippedGenres.map((genre) => normalizeGenre(genre)));
                    const blocked = raw.genre_ids.some((genreId: number) => {
                        const genreName = genreNames[mediaType].get(Number(genreId));
                        return genreName ? skipSet.has(normalizeGenre(genreName)) : false;
                    });
                    if (blocked) return;
                }
                const genreIds: number[] = Array.isArray(raw?.genre_ids)
                    ? raw.genre_ids.map(Number).filter(Number.isFinite)
                    : [];
                const genres = genreIds
                    .map((genreId) => genreNames[mediaType].get(genreId))
                    .filter((genre): genre is string => Boolean(genre));
                const incoming: PickCandidate = {
                    id,
                    title: String(raw?.title || raw?.name || "Untitled").slice(0, 160),
                    mediaType,
                    posterPath,
                    releaseDate: String(raw?.release_date || raw?.first_air_date || ""),
                    voteAverage: Number(raw?.vote_average) || 0,
                    voteCount: Number(raw?.vote_count) || 0,
                    popularity: Number(raw?.popularity) || 0,
                    genres,
                    originalLanguage: String(raw?.original_language || ""),
                    talentNames,
                };
                const existing = candidates.get(key);
                if (!existing) {
                    candidates.set(key, incoming);
                    return;
                }
                candidates.set(key, {
                    ...existing,
                    posterPath: existing.posterPath || incoming.posterPath,
                    releaseDate: existing.releaseDate || incoming.releaseDate,
                    voteAverage: Math.max(existing.voteAverage, incoming.voteAverage),
                    voteCount: Math.max(existing.voteCount, incoming.voteCount),
                    popularity: Math.max(existing.popularity, incoming.popularity),
                    genres: Array.from(new Set([...existing.genres, ...incoming.genres])),
                    originalLanguage: existing.originalLanguage || incoming.originalLanguage,
                    talentNames: Array.from(new Set([...existing.talentNames, ...incoming.talentNames])),
                });
            };

            const fetchResults = async (
                url: string,
                params: Record<string, unknown>,
                limit?: number,
            ): Promise<any[]> => {
                try {
                    const response = await axios.get(url, { params, signal: controller.signal });
                    const list = Array.isArray(response.data?.results) ? response.data.results : [];
                    return limit ? list.slice(0, limit) : list;
                } catch {
                    return [];
                }
            };

            const requests: Array<() => Promise<PendingCandidate[]>> = [];
            (["movie", "tv"] as MediaType[]).forEach((mediaType) => {
                requests.push(async () => (await fetchResults(`${TMDB_BASE}/trending/${mediaType}/day`, {
                    api_key: TMDB_API_KEY,
                    language: "en-US",
                })).map((raw) => ({ raw, mediaType })));

                const ids = topGenreIds[mediaType];
                if (ids.length) {
                    [1, 2].forEach((page) => {
                        requests.push(async () => (await fetchResults(`${TMDB_BASE}/discover/${mediaType}`, {
                            api_key: TMDB_API_KEY,
                            language: "en-US",
                            sort_by: "popularity.desc",
                            with_genres: ids.join("|"),
                            "vote_count.gte": mediaType === "movie" ? 100 : 50,
                            page,
                        })).map((raw) => ({ raw, mediaType })));
                    });
                }

                requests.push(async () => {
                    const params: Record<string, unknown> = {
                        api_key: TMDB_API_KEY,
                        language: "en-US",
                        sort_by: "popularity.desc",
                        "vote_count.gte": mediaType === "movie" ? 250 : 100,
                        "vote_average.gte": 6.5,
                        page: 1,
                    };
                    if (ids.length) params.without_genres = ids.join("|");
                    return (await fetchResults(`${TMDB_BASE}/discover/${mediaType}`, params, 16))
                        .map((raw) => ({ raw, mediaType }));
                });

                requests.push(async () => (await fetchResults(`${TMDB_BASE}/discover/${mediaType}`, {
                    api_key: TMDB_API_KEY,
                    language: "en-US",
                    sort_by: "vote_average.desc",
                    "vote_count.gte": mediaType === "movie" ? 500 : 200,
                    "vote_average.gte": 7.5,
                    page: 1,
                }, 14)).map((raw) => ({ raw, mediaType })));
            });

            [...favouriteTalents]
                .sort((left, right) => left.id.localeCompare(right.id))
                .slice(0, 8)
                .forEach((talent) => {
                    requests.push(async () => {
                        try {
                            const response = await axios.get(`${TMDB_BASE}/person/${talent.id}/combined_credits`, {
                                params: { api_key: TMDB_API_KEY, language: "en-US" },
                                signal: controller.signal,
                            });
                            const cast = Array.isArray(response.data?.cast) ? response.data.cast : [];
                            return cast
                                .filter((raw: any) => raw.media_type === "movie" || raw.media_type === "tv")
                                .sort((a: any, b: any) => Number(b.popularity || 0) - Number(a.popularity || 0))
                                .slice(0, 16)
                                .map((raw: any) => ({
                                    raw,
                                    mediaType: (raw.media_type === "tv" ? "tv" : "movie") as MediaType,
                                    talentName: talent.name,
                                }));
                        } catch {
                            return [];
                        }
                    });
                });

            const results = await Promise.allSettled(requests.map((request) => request()));
            if (!isCurrent()) return;
            results.forEach((result) => {
                if (result.status !== "fulfilled") return;
                result.value.forEach((pending) => addCandidate(
                    pending.raw,
                    pending.mediaType,
                    pending.talentName ? [pending.talentName] : [],
                ));
            });

            const ranked = rankPicks([...candidates.values()], context);
            const selected = dedupePicks(selectDailyPicks(ranked, TARGET_PICKS, dayKey));
            if (!isCurrent()) return;
            setItems(selected);
            setPhase("ready");
            try {
                await setDoc(doc(db, "users", uid, "dailyPicks", dayKey), {
                    date: dayKey,
                    items: selected,
                    weights: context.weights,
                    updatedAt: serverTimestamp(),
                });
            } catch {
                return;
            }
        } catch {
            if (isCurrent()) {
                setItems([]);
                setPhase("ready");
            }
        }
    }, [dayKey, excludedKeys, favouriteTalents, interestProfile, librarySize, likedTitles, skippedGenres, tasteProfile]);

    useEffect(() => {
        if (!user?.uid || phase !== "generating" || !libraryReady) return;
        const runKey = `${user.uid}-${dayKey}`;
        if (startedRef.current === runKey) return;
        startedRef.current = runKey;
        void generatePicks(user.uid);
    }, [phase, libraryReady, user?.uid, dayKey, generatePicks]);

    const markPending = (key: string, pending: boolean) => setPendingKeys((previous) => {
        const next = new Set(previous);
        if (pending) next.add(key);
        else next.delete(key);
        return next;
    });

    const dismissPick = async (pick: DailyPick) => {
        if (!user?.uid) return;
        const key = pickKey(pick);
        const previousFeedback = feedback;
        const entry: RecommendationFeedback = {
            mediaKey: key,
            action: "not_interested",
            genres: pick.genres,
            title: pick.title,
        };
        setDismissedKeys((previous) => new Set(previous).add(key));
        setFeedback((previous) => [...previous.filter((item) => item.mediaKey !== key), entry]);
        markPending(key, true);
        try {
            await setDoc(doc(db, "users", user.uid, "recommendationFeedback", key), {
                mediaKey: key,
                action: "not_interested",
                mediaType: pick.mediaType,
                movieId: pick.id,
                title: pick.title,
                genres: pick.genres.slice(0, 12),
                updatedAt: serverTimestamp(),
            });
        } catch {
            setDismissedKeys((previous) => {
                const next = new Set(previous);
                next.delete(key);
                return next;
            });
            setFeedback(previousFeedback);
        } finally {
            markPending(key, false);
        }
    };

    const toggleMoreLikeThis = async (pick: DailyPick) => {
        if (!user?.uid) return;
        const key = pickKey(pick);
        const alreadyBoosted = boostedKeys.has(key);
        const previousFeedback = feedback;
        const entry: RecommendationFeedback = {
            mediaKey: key,
            action: "more_like_this",
            genres: pick.genres,
            title: pick.title,
        };
        setBoostedKeys((previous) => {
            const next = new Set(previous);
            if (alreadyBoosted) next.delete(key);
            else next.add(key);
            return next;
        });
        setFeedback((previous) => {
            const rest = previous.filter((item) => item.mediaKey !== key);
            return alreadyBoosted ? rest : [...rest, entry];
        });
        markPending(key, true);
        try {
            if (alreadyBoosted) {
                await deleteDoc(doc(db, "users", user.uid, "recommendationFeedback", key));
            } else {
                await setDoc(doc(db, "users", user.uid, "recommendationFeedback", key), {
                    mediaKey: key,
                    action: "more_like_this",
                    mediaType: pick.mediaType,
                    movieId: pick.id,
                    title: pick.title,
                    genres: pick.genres.slice(0, 12),
                    updatedAt: serverTimestamp(),
                });
            }
        } catch {
            setBoostedKeys((previous) => {
                const next = new Set(previous);
                if (alreadyBoosted) next.add(key);
                else next.delete(key);
                return next;
            });
            setFeedback(previousFeedback);
        } finally {
            markPending(key, false);
        }
    };

    useEffect(() => {
        try {
            window.localStorage.setItem(`cinescape:daily:skip:${dayKey}`, JSON.stringify(skippedGenres));
        } catch {
            return;
        }
    }, [skippedGenres, dayKey]);

    useEffect(() => {
        try {
            window.localStorage.setItem("cinescape:daily:group", groupMode);
        } catch {
            return;
        }
    }, [groupMode]);

    const visibleItems = useMemo(() => {
        const skipSet = new Set(skippedGenres.map((genre) => normalizeGenre(genre)));
        const base = items.filter((item) => !dismissedKeys.has(pickKey(item))
            && !item.genres.some((genre) => skipSet.has(normalizeGenre(genre))));
        const grouped = groupMode === "family"
            ? [...base].sort((left, right) => Number(isFamilySafePick(right)) - Number(isFamilySafePick(left))
                || right.voteAverage - left.voteAverage)
            : groupMode === "friends"
                ? [...base].sort((left, right) => right.popularity - left.popularity
                    || right.voteAverage - left.voteAverage)
                : base;
        if (!surpriseOrder.length) return grouped;
        const rank = new Map(surpriseOrder.map((key, index) => [key, index]));
        return [...grouped].sort((left, right) => (rank.get(pickKey(left)) ?? 9999) - (rank.get(pickKey(right)) ?? 9999));
    }, [items, dismissedKeys, skippedGenres, groupMode, surpriseOrder]);

    const surpriseMe = () => {
        const keys = items
            .filter((item) => !dismissedKeys.has(pickKey(item)))
            .map(pickKey);
        for (let index = keys.length - 1; index > 0; index -= 1) {
            const swapIndex = Math.floor(Math.random() * (index + 1));
            [keys[index], keys[swapIndex]] = [keys[swapIndex], keys[index]];
        }
        setSurpriseOrder(keys);
        setVisibleCount(TARGET_PICKS);
    };

    if (!user) return null;

    const loading = phase === "loading" || phase === "generating";
    const clearedToday = !loading && items.length > 0 && visibleItems.length === 0;
    const cardWidth = "w-[132px] xs:w-[148px] sm:w-[168px] md:w-[176px]";
    const iconButton = "glass-bar focus-ring inline-flex h-11 flex-1 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-zinc-300 transition-[transform,background-color,border-color,color,opacity] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:border-white/20 hover:bg-white/[0.12] hover:text-white active:scale-[0.95] disabled:opacity-40 sm:h-9";

    return (
        <motion.section
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduceMotion ? { duration: 0.2 } : { type: "spring", bounce: 0, duration: 0.45 }}
            className="relative mb-8 sm:mb-12"
        >
            <div className="relative z-10 mb-4 flex items-center justify-between gap-3 sm:mb-5">
                <div className="flex min-w-0 items-center gap-3">
                    <img
                        src="/dailypicks.png"
                        alt=""
                        width={44}
                        height={44}
                        draggable={false}
                        className="h-11 w-11 shrink-0 rounded-[12px] object-cover shadow-[0_6px_18px_rgba(0,0,0,0.45)] ring-1 ring-white/10"
                    />
                    <div className="min-w-0">
                        <h2 className="text-[22px] font-bold leading-[1.15] tracking-[-0.03em] text-white sm:text-[26px]">
                            Daily Picks
                        </h2>
                        <p className="mt-0.5 truncate text-xs font-medium tracking-[0.01em] text-zinc-400">
                            Fresh for {formatDayLabel(dayKey)} · {groupMode === "family" ? "Family night picks" : groupMode === "friends" ? "Crowd-pleasing picks" : "Picked for your taste"}
                        </p>
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setShowSkipMenu((previous) => !previous)}
                        aria-expanded={showSkipMenu}
                        aria-label="Skip a genre"
                        className={`focus-ring inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition active:scale-95 ${showSkipMenu || skippedGenres.length ? "border-white/25 bg-white/[0.12] text-white" : "border-white/10 bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white"}`}
                    >
                        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Skip genre</span>
                        <span className="sm:hidden">Skip</span>
                        {skippedGenres.length > 0 && <span className="rounded-full bg-white/15 px-1.5 text-[9px] font-bold">{skippedGenres.length}</span>}
                    </button>
                    <button
                        type="button"
                        onClick={surpriseMe}
                        aria-label="Shuffle picks with a new order"
                        className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-gradient-to-b from-white/[0.16] to-white/[0.06] px-3 text-[11px] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] transition hover:from-white/[0.22] hover:to-white/[0.1] active:scale-95"
                    >
                        <Shuffle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        Shuffle
                    </button>
                </div>
            </div>

            {showSkipMenu && (
                <motion.div
                    initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="relative z-10 mb-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl"
                >
                    <p className="text-[10px] font-bold uppercase tracking-[.14em] text-zinc-500">Hide titles with these genres today</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        {SKIPPED_GENRE_OPTIONS.map((genre) => {
                            const active = skippedGenres.includes(genre);
                            return (
                                <button
                                    key={genre}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setSkippedGenres((previous) => active ? previous.filter((entry) => entry !== genre) : [...previous, genre])}
                                    className={`min-h-9 rounded-full border px-3 text-[10px] font-semibold transition active:scale-[0.97] ${active ? "border-white/30 bg-white text-zinc-950" : "border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/20 hover:text-white"}`}
                                >
                                    {genre}
                                </button>
                            );
                        })}
                    </div>
                </motion.div>
            )}

            <div className="relative z-10 mb-3 flex flex-wrap items-center gap-1.5">
                <div className="flex rounded-full border border-white/[0.08] bg-white/[0.035] p-0.5" role="group" aria-label="Who is watching">
                    {GROUP_MODES.map((mode) => {
                        const active = groupMode === mode.key;
                        return (
                            <button
                                key={mode.key}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setGroupMode(mode.key)}
                                className={`min-h-8 rounded-full px-3 text-[10px] font-bold transition ${active ? "bg-white text-zinc-950 shadow-[inset_0_-1px_0_rgba(0,0,0,0.12)]" : "text-zinc-400 hover:text-white"}`}
                            >
                                {mode.label}
                            </button>
                        );
                    })}
                </div>
                {skippedGenres.map((genre) => (
                    <button
                        key={genre}
                        type="button"
                        onClick={() => setSkippedGenres((previous) => previous.filter((entry) => entry !== genre))}
                        className="inline-flex min-h-8 items-center gap-1 rounded-full border border-white/15 bg-white/[0.07] px-2.5 text-[10px] font-semibold text-zinc-300 transition hover:bg-white/[0.12] hover:text-white"
                        aria-label={`Stop skipping ${genre}`}
                    >
                        No {genre}
                        <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                ))}
            </div>

            <div className="relative z-10">
                {loading ? (
                    <div className="flex items-start gap-3 overflow-hidden py-1 sm:gap-4">
                        {Array.from({ length: 6 }).map((_, index) => (
                            <div key={index} className={`${cardWidth} shrink-0`}>
                                <div className="aspect-[2/3] animate-pulse rounded-[16px] bg-white/[0.05] ring-1 ring-white/[0.06] motion-reduce:animate-none" />
                                <div className="mt-3 h-3.5 w-4/5 animate-pulse rounded-full bg-white/[0.06] motion-reduce:animate-none" />
                                <div className="mt-2 h-3 w-2/5 animate-pulse rounded-full bg-white/[0.04] motion-reduce:animate-none" />
                                <div className="mt-3 h-11 animate-pulse rounded-full bg-white/[0.04] motion-reduce:animate-none sm:h-9" />
                            </div>
                        ))}
                    </div>
                ) : visibleItems.length > 0 ? (
                    <div className="-mx-3 flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto overscroll-x-contain scroll-smooth px-3 pb-2 pt-1 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:gap-4 sm:px-0">
                        <AnimatePresence initial={false}>
                            {visibleItems.slice(0, visibleCount).map((item) => {
                                const year = item.releaseDate
                                    ? new Date(item.releaseDate).getFullYear()
                                    : null;
                                const key = pickKey(item);
                                const boosted = boostedKeys.has(key);
                                const pending = pendingKeys.has(key);

                                return (
                                    <motion.div
                                        key={key}
                                        layout
                                        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                                        transition={reduceMotion
                                            ? { duration: 0.18 }
                                            : { type: "spring", bounce: 0, duration: 0.4 }}
                                        className={`group/card relative flex ${cardWidth} shrink-0 snap-start flex-col`}
                                    >
                                        <Link
                                            to={mediaRoutePath(item.mediaType, item.id)}
                                            className="focus-ring block rounded-[16px]"
                                        >
                                            <motion.div
                                                whileHover={reduceMotion ? undefined : { y: -4 }}
                                                whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                                                transition={{ type: "spring", bounce: 0, duration: 0.32 }}
                                                className="relative aspect-[2/3] overflow-hidden rounded-[16px] bg-zinc-900 shadow-[0_10px_28px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/10 transition-shadow duration-300 group-hover/card:shadow-[0_18px_38px_-14px_rgba(0,0,0,0.9)]"
                                            >
                                                <img
                                                    src={item.posterPath}
                                                    alt={item.title}
                                                    loading="lazy"
                                                    draggable={false}
                                                    className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover/card:scale-[1.045]"
                                                />
                                                <div
                                                    aria-hidden="true"
                                                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/10 opacity-0 transition-opacity duration-300 group-hover/card:opacity-100"
                                                />
                                                <div
                                                    aria-hidden="true"
                                                    className="pointer-events-none absolute inset-0 rounded-[16px] ring-1 ring-inset ring-white/0 transition-[box-shadow] duration-300 group-hover/card:ring-white/15"
                                                />
                                                {item.isDiscovery && (
                                                    <span className="glass-bar absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-1 text-[10px] font-semibold leading-none tracking-[0.01em] text-white">
                                                        <Compass className="h-3 w-3" aria-hidden="true" />
                                                        New for you
                                                    </span>
                                                )}
                                            </motion.div>
                                        </Link>

                                        <div className="px-0.5 pt-2.5">
                                            <h3 className="truncate text-[13px] font-semibold leading-[1.25] tracking-[-0.01em] text-white sm:text-sm">
                                                {item.title}
                                            </h3>
                                            <div className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                                                {item.voteAverage > 0 && (
                                                    <>
                                                        <span className="inline-flex items-center gap-1 text-zinc-300">
                                                            <HiStar size={11} className="text-[#FFD60A]" aria-hidden="true" />
                                                            {item.voteAverage.toFixed(1)}
                                                        </span>
                                                        <span className="text-zinc-500" aria-hidden="true">·</span>
                                                    </>
                                                )}
                                                <span>{year || "—"}</span>
                                                <span className="text-zinc-500" aria-hidden="true">·</span>
                                                <span>{item.mediaType === "tv" ? "Series" : "Film"}</span>
                                            </div>
                                            {(groupMode === "family" ? (isFamilySafePick(item) ? "Family night friendly" : item.reason) : groupMode === "friends" ? "Crowd favourite" : item.reason) && (
                                                <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                                                    <SparkleIcon size={11} weight="fill" className="shrink-0 text-zinc-500" aria-hidden="true" />
                                                    <span className="truncate">{groupMode === "family" ? (isFamilySafePick(item) ? "Family night friendly" : item.reason) : groupMode === "friends" ? "Crowd favourite" : item.reason}</span>
                                                </p>
                                            )}
                                        </div>

                                        <div className="mt-2.5 flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => void dismissPick(item)}
                                                disabled={pending}
                                                aria-label={`Not interested in ${item.title}`}
                                                title="Not interested"
                                                className={iconButton}
                                            >
                                                <HiOutlineHandThumbDown className="h-4 w-4" aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void toggleMoreLikeThis(item)}
                                                disabled={pending}
                                                aria-pressed={boosted}
                                                aria-label={`${boosted ? "Remove more like this" : "More like this"} for ${item.title}`}
                                                title={boosted ? "More like this saved" : "More like this"}
                                                className={boosted
                                                    ? "focus-ring inline-flex h-11 flex-1 items-center justify-center rounded-full border border-white/80 bg-white text-zinc-950 shadow-[inset_0_-1px_0_rgba(0,0,0,0.12),0_6px_16px_-8px_rgba(0,0,0,0.8)] transition-[transform,background-color,border-color,color,opacity] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:bg-white active:scale-[0.95] disabled:opacity-40 sm:h-9"
                                                    : iconButton}
                                            >
                                                {boosted
                                                    ? <HiCheck className="h-4 w-4" aria-hidden="true" />
                                                    : <HiOutlineHandThumbUp className="h-4 w-4" aria-hidden="true" />}
                                            </button>
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </AnimatePresence>

                        {visibleItems.length > visibleCount && (
                            <div className={`flex ${cardWidth} shrink-0 items-stretch self-stretch`}>
                                <button
                                    type="button"
                                    onClick={() => setVisibleCount((previous) => previous + 10)}
                                    className="glass-bar focus-ring group flex w-full flex-col items-center justify-center gap-2.5 rounded-[16px] border border-white/10 bg-white/[0.03] px-2 text-zinc-400 transition-[transform,background-color,border-color,color] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] hover:border-white/20 hover:bg-white/[0.07] hover:text-white active:scale-[0.98]"
                                >
                                    <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.07] transition-transform duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover:scale-105">
                                        <HiPlus className="h-5 w-5" aria-hidden="true" />
                                    </span>
                                    <span className="text-xs font-semibold">Show more</span>
                                </button>
                            </div>
                        )}
                    </div>
                ) : clearedToday ? (
                    <div className="flex min-h-[220px] flex-col items-center justify-center px-4 text-center">
                        <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-[15px] border border-white/10 bg-white/[0.06] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                            <CompassIcon size={22} weight="duotone" aria-hidden="true" />
                        </div>
                        <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-white">
                            You cleared today's picks
                        </h3>
                        <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-zinc-400">
                            New picks arrive tomorrow. We will avoid the titles you marked as not interested.
                        </p>
                    </div>
                ) : (
                    <div className="flex min-h-[220px] flex-col items-center justify-center px-4 text-center">
                        <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-[15px] border border-white/10 bg-white/[0.06] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                            <PopcornIcon size={22} weight="duotone" aria-hidden="true" />
                        </div>
                        <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-white">
                            Your Daily Picks are warming up
                        </h3>
                        <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-zinc-400">
                            Watch a few titles or follow your favourite talents and this section will become more personal.
                        </p>
                    </div>
                )}
            </div>
        </motion.section>
    );
};

export default DailyPicks;
