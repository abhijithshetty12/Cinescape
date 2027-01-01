import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Bookmark, BookmarkMinus, Check, ChevronRight, Clapperboard, Eye, Tv, Heart, ListChecks, MoreHorizontal, Play, Search, X, } from 'lucide-react';
import { HiStar } from 'react-icons/hi2';
import { BooksIcon, SparkleIcon } from '@phosphor-icons/react';
import { TMDB_API_KEY } from '../config/env.ts';
import { db } from '../config/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { collection as firestoreCollection, deleteDoc, doc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc, } from 'firebase/firestore';
import { franchisePath, mediaRoutePath, slugify } from '../utils/routes.ts';
import { getWatchRegion } from '../services/region.ts';
import {
    FranchiseCollection,
    FranchisePart,
    WatchOrderMode,
    franchiseBackdrop,
    getCollectionById,
    getCollectionBySlug,
    getCollectionForMovie,
    getPopularFranchises,
    orderFranchiseParts,
    storyOrderNote,
} from '../services/franchises.ts';

const API_BASE = 'https://api.themoviedb.org/3';
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const partTitle = (part: FranchisePart) => part.title || part.name || 'Untitled';
const partYear = (part: FranchisePart) => (part.release_date || part.first_air_date || '').slice(0, 4) || 'TBA';
const partMediaType = (part: FranchisePart): 'movie' | 'tv' => (part.media_type === 'tv' ? 'tv' : 'movie');
const partKey = (part: FranchisePart) => `${partMediaType(part)}-${part.id}`;
const partDate = (part: FranchisePart) => part.release_date || part.first_air_date || '';
const formatRuntime = (minutes?: number) => {
    const total = Math.round(Number(minutes) || 0);
    if (!total) return '';
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    return `${hours ? `${hours}h ` : ''}${mins ? `${mins}m` : ''}`.trim();
};

type PartProvider = { id: number; name: string; logoPath: string };
type PartDetails = { runtimeMinutes: number; genres: string[]; providers: PartProvider[] };
const partDetailsCache = new Map<string, Promise<PartDetails>>();

const fetchPartDetails = (part: FranchisePart): Promise<PartDetails> => {
    const key = partKey(part);
    if (!partDetailsCache.has(key)) partDetailsCache.set(key, (async () => {
        try {
            const type = partMediaType(part);
            const response = await fetch(`${API_BASE}/${type}/${part.id}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=watch/providers`);
            if (!response.ok) throw new Error('TMDB request failed');
            const data = await response.json();
            const region = data?.['watch/providers']?.results?.[getWatchRegion()] || {};
            const source = region.flatrate || region.free || region.ads || region.rent || [];
            const seen = new Set<number>();
            const providers: PartProvider[] = source
                .filter((provider: any) => {
                    const providerId = Number(provider.provider_id);
                    if (!providerId || seen.has(providerId) || !provider.logo_path) return false;
                    seen.add(providerId);
                    return true;
                })
                .map((provider: any) => ({ id: Number(provider.provider_id), name: provider.provider_name || '', logoPath: provider.logo_path || '' }));
            return {
                runtimeMinutes: type === 'movie' ? Number(data.runtime) || 0 : Number(data.episode_run_time?.[0] || data.last_episode_to_air?.runtime) || 0,
                genres: Array.isArray(data.genres) ? (data.genres as { name?: string }[]).map((genre) => genre.name).filter((name): name is string => Boolean(name)) : [],
                providers,
            };
        } catch {
            return { runtimeMinutes: Number(part.runtime) || 0, genres: [], providers: [] };
        }
    })());
    return partDetailsCache.get(key)!;
};

const ProviderRow = ({ providers }: { providers?: PartProvider[] }) => {
    const items = (providers || []).slice(0, 3);
    if (!items.length) return <span className="text-[9px] text-zinc-600">No provider</span>;
    return (
        <div className="flex items-center gap-1 opacity-100 transition-opacity duration-200 [@media(hover:hover)]:opacity-55 [@media(hover:hover)]:group-hover:opacity-100">
            {items.map((provider) => (
                <span key={provider.id} title={provider.name}>
                    <img
                        src={`https://image.tmdb.org/t/p/w92${provider.logoPath.startsWith('/') ? provider.logoPath : `/${provider.logoPath}`}`}
                        alt={provider.name}
                        className="h-[18px] w-[18px] rounded-[5px] object-cover ring-1 ring-white/10"
                        loading="lazy"
                    />
                </span>
            ))}
        </div>
    );
};

const storedMediaKey = (data: any, fallbackId?: string) => {
    const fallbackMatch = typeof fallbackId === 'string' ? fallbackId.match(/^(movie|tv)[-_](\d+)$/i) : null;
    const rawId = data?.movieId ?? data?.mediaId ?? data?.id ?? fallbackMatch?.[2];
    const numericId = Number(rawId);
    if (!Number.isFinite(numericId) || numericId <= 0) return null;
    const rawType = data?.mediaType ?? data?.type ?? fallbackMatch?.[1];
    return `${rawType === 'tv' ? 'tv' : 'movie'}-${numericId}`;
};

const franchiseTypeLabel = (collection: FranchiseCollection) => (
    collection.parts.some((part) => part.media_type === 'tv') ? 'Film & TV' : 'Film'
);

const franchiseSummary = (collection: FranchiseCollection) => {
    const overview = (collection.overview || '').trim();
    if (overview) return overview;
    return collection.parts.slice(0, 3).map(partTitle).join(' · ');
};

const franchisePoster = (collection: FranchiseCollection) => {
    const withPoster = [...collection.parts].reverse().find((part) => part.poster_path);
    return withPoster?.poster_path || collection.poster_path || null;
};

const FranchiseMark = ({ className = 'h-7 w-7', iconClassName = 'h-3.5 w-3.5' }: { className?: string; iconClassName?: string }) => (
    <span className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}>
        <span aria-hidden="true" className="absolute inset-0 rounded-[inherit] bg-gradient-to-br from-[#ff4b1f]/[0.25] via-white/[0.05] to-[#ff9068]/[0.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.25),inset_0_-1px_0_rgba(0,0,0,0.3),0_6px_16px_rgba(255,75,31,0.25)]" />
        <span aria-hidden="true" className="absolute inset-[1px] rounded-[inherit] bg-gradient-to-br from-[#ff4b1f]/[0.12] via-transparent to-black/[0.3]" />
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[45%] rounded-t-[inherit] bg-gradient-to-b from-white/[0.22] via-[#ff9068]/[0.1] to-transparent" />
        <span aria-hidden="true" className="absolute inset-0 rotate-12 scale-150 rounded-[inherit] bg-gradient-to-tr from-transparent via-[#ff4b1f]/[0.12] to-transparent" />
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[35%] rounded-b-[inherit] bg-gradient-to-t from-[#ff9068]/[0.1] to-transparent" />
        <BooksIcon weight="fill" color="#ffffff" className={`relative z-10 fill-white text-white drop-shadow-[0_1px_4px_rgba(255,75,31,0.6)] ${iconClassName}`} />
    </span>
);

const UserRatingBadge = ({ rating }: { rating?: number }) => {
    if (rating === undefined || !Number.isFinite(rating)) return null;
    return (
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-black bg-gradient-to-b from-amber-400 to-orange-700 px-1.5 text-[9px] font-black leading-none text-white shadow-[0_2px_6px_rgba(245,158,11,0.28),inset_0_1px_1px_rgba(255,255,255,0.25)]" title={`Your rating: ${rating.toFixed(1)}`}>
            {rating.toFixed(1)}
        </span>
    );
};

const StatusCluster = ({ favorite, watched, inMyList, inWatchlist }: { favorite: boolean; watched: boolean; inMyList: boolean; inWatchlist: boolean }) => {
    if (!favorite && !watched && !inMyList && !inWatchlist) return null;
    return (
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
            {inWatchlist && (
                <span className="relative z-[2] flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-[1.5px] border-black/90 bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-[0_2px_7px_rgba(59,130,246,0.28),inset_0_1px_1px_rgba(255,255,255,0.32)] sm:h-5 sm:min-w-5 sm:border-2" title="In Watchlist">
                    <Bookmark className="h-2 w-2 fill-current stroke-[2.6] sm:h-2.5 sm:w-2.5" />
                </span>
            )}
            {watched && (
                <span className="relative z-[1] flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-[1.5px] border-black/90 bg-gradient-to-b from-emerald-400 to-emerald-600 text-white shadow-[0_3px_7px_rgba(16,185,129,0.28),inset_0_1px_1px_rgba(255,255,255,0.32)] sm:h-5 sm:min-w-5 sm:border-2" title="Watched">
                    <Check className="h-2 w-2 stroke-[3.5] sm:h-2.5 sm:w-2.5" />
                </span>
            )}
        </div>
    );
};

const PosterStack = ({ parts }: { parts: FranchisePart[] }) => {
    const posters = parts.map((part) => part.poster_path).filter((path): path is string => Boolean(path)).slice(0, 4);
    if (!posters.length) {
        return (
            <div className="flex h-full w-full items-center justify-center">
                <FranchiseMark className="h-12 w-12" iconClassName="h-5 w-5" />
            </div>
        );
    }
    return (
        <div className="flex h-full w-full items-center justify-center">
            {posters.map((path, index) => {
                const offset = index - (posters.length - 1) / 2;
                const zClass = index === 0 ? 'z-[1]' : index === 1 ? 'z-[2]' : index === 2 ? 'z-[3]' : 'z-[4]';
                return (
                    <img
                        key={`${path}-${index}`}
                        src={`https://image.tmdb.org/t/p/w342${path}`}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        style={{
                            ['--poster-x' as string]: `${offset * 40}%`,
                            ['--poster-y' as string]: `${Math.abs(offset) * 5}%`,
                            ['--poster-r' as string]: `${offset * 10}deg`,
                        } as React.CSSProperties}
                        className={`absolute aspect-[2/3] w-[44%] cursor-pointer rounded-xl object-cover shadow-[0_16px_34px_rgba(0,0,0,0.6)] ring-1 ring-white/15 transition-all duration-300 ease-out [transform:translateX(var(--poster-x))_translateY(var(--poster-y))_rotate(var(--poster-r))] hover:z-[60] hover:shadow-[0_26px_50px_rgba(0,0,0,0.75)] hover:ring-white/40 hover:[transform:translateX(var(--poster-x))_translateY(-14px)_rotate(0deg)_scale(1.08)] ${zClass}`}
                    />
                );
            })}
        </div>
    );
};

const FranchiseProgress = ({ segments }: { segments: { key: string; title: string; watched: boolean }[] }) => {
    if (!segments.length) return null;
    const watched = segments.filter((segment) => segment.watched).length;
    const remaining = segments.length - watched;
    const firstUnwatched = segments.findIndex((segment) => !segment.watched);
    const marker = firstUnwatched > 0 && firstUnwatched < segments.length ? (firstUnwatched / segments.length) * 100 : null;
    return (
        <div className="flex items-center gap-3 rounded-full border border-white/[0.06] bg-white/[0.06] p-1.5 sm:gap-4 sm:p-2">
            <div className="relative flex h-5 min-w-0 flex-1 items-stretch gap-[2px] overflow-hidden rounded-full sm:h-7">
                {segments.map((segment) => (
                    <span
                        key={segment.key}
                        title={`${segment.title} · ${segment.watched ? 'Watched' : 'Unwatched'}`}
                        className={`min-w-[3px] flex-1 transition-colors duration-500 ${segment.watched ? 'bg-white' : 'bg-white/[0.13]'}`}
                    />
                ))}
                {marker !== null && (
                    <span aria-hidden="true" className="pointer-events-none absolute -inset-y-[2px] w-[3px] -translate-x-1/2 rounded-full bg-gradient-to-b from-[#ff4b1f] to-[#ff9068] shadow-[0_0_10px_rgba(255,75,31,0.6)]" style={{ left: `${marker}%` }} />
                )}
            </div>
            <span className="shrink-0 whitespace-nowrap pr-2 text-[11px] font-semibold tabular-nums text-zinc-100 sm:pr-3 sm:text-[13px]">{remaining === 0 ? 'Complete' : `${remaining} left`}</span>
        </div>
    );
};

const Franchises: React.FC = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const reduceMotion = useReducedMotion();
    const routeSegment = id || '';
    const isDetail = Boolean(routeSegment);

    const [popular, setPopular] = useState<FranchiseCollection[]>([]);
    const [popularLoading, setPopularLoading] = useState(true);
    const [showAll, setShowAll] = useState(false);
    const [collection, setCollection] = useState<FranchiseCollection | null>(null);
    const [loading, setLoading] = useState(isDetail);
    const [notFound, setNotFound] = useState(false);
    const [mode, setMode] = useState<WatchOrderMode>('release');
    const [watchedKeys, setWatchedKeys] = useState<Set<string>>(new Set());
    const [historyDocIds, setHistoryDocIds] = useState<Map<string, string>>(new Map());
    const [userRatings, setUserRatings] = useState<Map<string, number>>(new Map());
    const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(new Set());
    const [favoriteDocIds, setFavoriteDocIds] = useState<Map<string, string>>(new Map());
    const [watchlistKeys, setWatchlistKeys] = useState<Set<string>>(new Set());
    const [watchlistDocIds, setWatchlistDocIds] = useState<Map<string, string>>(new Map());
    const [myListKeys, setMyListKeys] = useState<Set<string>>(new Set());
    const [myListFolders, setMyListFolders] = useState<{ id: string; name: string }[]>([]);
    const [actionPart, setActionPart] = useState<FranchisePart | null>(null);
    const [folderPickerPart, setFolderPickerPart] = useState<FranchisePart | null>(null);
    const [findText, setFindText] = useState('');
    const [finding, setFinding] = useState(false);
    const [findError, setFindError] = useState('');
    const [partDetails, setPartDetails] = useState<Record<string, PartDetails>>({});
    const requestRef = useRef(0);

    useEffect(() => {
        if (isDetail) return;
        let active = true;
        setPopularLoading(true);
        void getPopularFranchises().then((items) => {
            if (active) {
                setPopular(items);
                setPopularLoading(false);
            }
        });
        return () => { active = false; };
    }, [isDetail]);

    useEffect(() => {
        if (!isDetail) {
            setCollection(null);
            setNotFound(false);
            setLoading(false);
            return;
        }
        let active = true;
        setLoading(true);
        setNotFound(false);
        setCollection(null);
        window.scrollTo({ top: 0, behavior: 'auto' });
        const request = /^\d+$/.test(routeSegment) ? getCollectionById(Number(routeSegment)) : getCollectionBySlug(routeSegment);
        void request.then((result) => {
            if (!active) return;
            if (result) {
                setCollection(result);
                const canonical = franchisePath(result.name);
                if (canonical && `/franchise/${slugify(decodeURIComponent(routeSegment))}` !== canonical) {
                    navigate(canonical, { replace: true });
                }
            } else setNotFound(true);
            setLoading(false);
        });
        return () => { active = false; };
    }, [routeSegment, isDetail, navigate]);

    useEffect(() => {
        if (!user?.uid) {
            setWatchedKeys(new Set());
            setHistoryDocIds(new Map());
            return;
        }
        return onSnapshot(firestoreCollection(db, `users/${user.uid}/history`), (snapshot) => {
            const keys = new Set<string>();
            const docIds = new Map<string, string>();
            snapshot.docs.forEach((entry) => {
                const key = storedMediaKey(entry.data(), entry.id);
                if (key) {
                    keys.add(key);
                    docIds.set(key, entry.id);
                }
            });
            setWatchedKeys(keys);
            setHistoryDocIds(docIds);
        }, () => {
            setWatchedKeys(new Set());
            setHistoryDocIds(new Map());
        });
    }, [user?.uid]);

    useEffect(() => {
        if (!user?.uid) {
            setUserRatings(new Map());
            return;
        }
        return onSnapshot(firestoreCollection(db, `users/${user.uid}/ratings`), (snapshot) => {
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
        return onSnapshot(firestoreCollection(db, `users/${user.uid}/favouriteMedia`), (snapshot) => {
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
            setWatchlistKeys(new Set());
            setWatchlistDocIds(new Map());
            return;
        }
        return onSnapshot(firestoreCollection(db, `users/${user.uid}/watchlist`), (snapshot) => {
            const keys = new Set<string>();
            const docIds = new Map<string, string>();
            snapshot.docs.forEach((watchDoc) => {
                const key = storedMediaKey(watchDoc.data(), watchDoc.id);
                if (key) {
                    keys.add(key);
                    docIds.set(key, watchDoc.id);
                }
            });
            setWatchlistKeys(keys);
            setWatchlistDocIds(docIds);
        }, () => {
            setWatchlistKeys(new Set());
            setWatchlistDocIds(new Map());
        });
    }, [user?.uid]);

    useEffect(() => {
        if (!user?.uid) {
            setMyListKeys(new Set());
            setMyListFolders([]);
            return;
        }
        const legacyKeysByFolder = new Map<string, Set<string>>();
        const itemKeysByFolder = new Map<string, Set<string>>();
        const itemUnsubscribes = new Map<string, () => void>();
        const emit = () => {
            const keys = new Set<string>();
            legacyKeysByFolder.forEach((folderKeys) => folderKeys.forEach((key) => keys.add(key)));
            itemKeysByFolder.forEach((folderKeys) => folderKeys.forEach((key) => keys.add(key)));
            setMyListKeys(keys);
        };
        const rootRef = firestoreCollection(db, `users/${user.uid}/customWatchlists`);
        const rootUnsubscribe = onSnapshot(rootRef, (snapshot) => {
            const liveFolderIds = new Set<string>();
            const folders: { id: string; name: string }[] = [];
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
                    const itemsRef = firestoreCollection(db, `users/${user.uid}/customWatchlists/${folderId}/items`);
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
        });
        return () => {
            rootUnsubscribe();
            itemUnsubscribes.forEach((unsubscribeItems) => unsubscribeItems());
        };
    }, [user?.uid]);

    const orderedParts = useMemo(
        () => (collection ? orderFranchiseParts(collection.parts, collection.name, mode) : []),
        [collection, mode],
    );

    const releasedParts = useMemo(() => {
        const now = Date.now();
        return orderedParts.filter((part) => {
            const date = partDate(part);
            return !date || new Date(`${date}T12:00:00`).getTime() <= now;
        });
    }, [orderedParts]);

    useEffect(() => {
        if (!collection || !orderedParts.length) {
            setPartDetails({});
            return;
        }
        let active = true;
        setPartDetails({});
        void Promise.all(
            orderedParts.map(async (part) => [partKey(part), await fetchPartDetails(part)] as const),
        ).then((entries) => {
            if (active) setPartDetails(Object.fromEntries(entries));
        });
        return () => { active = false; };
    }, [collection, orderedParts]);

    const watchedCount = useMemo(
        () => releasedParts.filter((part) => watchedKeys.has(partKey(part))).length,
        [releasedParts, watchedKeys],
    );
    const nextPart = releasedParts.find((part) => !watchedKeys.has(partKey(part)));

    const toggleFavorite = async (part: FranchisePart) => {
        if (!user?.uid) {
            navigate('/login');
            return;
        }
        const key = partKey(part);
        const existing = favoriteDocIds.get(key);
        if (existing) {
            await deleteDoc(doc(db, `users/${user.uid}/favouriteMedia/${existing}`));
            return;
        }
        await setDoc(doc(db, `users/${user.uid}/favouriteMedia/${key}`), {
            movieId: part.id,
            mediaId: part.id,
            mediaType: partMediaType(part),
            title: partTitle(part),
            posterPath: part.poster_path || '',
            addedAt: serverTimestamp(),
        }, { merge: true });
    };

    const toggleWatched = async (part: FranchisePart) => {
        if (!user?.uid) {
            navigate('/login');
            return;
        }
        const key = partKey(part);
        const existing = historyDocIds.get(key);
        if (existing) {
            await deleteDoc(doc(db, `users/${user.uid}/history/${existing}`));
            return;
        }
        const now = new Date().toISOString();
        await setDoc(doc(db, `users/${user.uid}/history/${key}`), {
            movieId: part.id,
            mediaId: part.id,
            mediaType: partMediaType(part),
            title: partTitle(part),
            posterPath: part.poster_path || '',
            releaseDate: part.release_date || '',
            first_air_date: part.first_air_date || '',
            genres: [],
            watchedDate: now,
            watchedDates: [now],
            timestamp: serverTimestamp(),
        }, { merge: true });
    };

    const toggleWatchlist = async (part: FranchisePart) => {
        if (!user?.uid) {
            navigate('/login');
            return;
        }
        const key = partKey(part);
        const existing = watchlistDocIds.get(key);
        if (existing) {
            await deleteDoc(doc(db, `users/${user.uid}/watchlist/${existing}`));
            return;
        }
        const date = partDate(part);
        await setDoc(doc(db, `users/${user.uid}/watchlist/${key}`), {
            movieId: part.id,
            mediaId: part.id,
            mediaType: partMediaType(part),
            title: partTitle(part),
            name: part.name || '',
            posterPath: part.poster_path || '',
            releaseDate: date,
            first_air_date: date,
            genres: [],
            addedAt: serverTimestamp(),
            priority: null,
            addedReason: null,
        }, { merge: true });
    };

    const addPartToFolder = async (part: FranchisePart, folderId: string) => {
        if (!user?.uid || !folderId) return;
        const key = partKey(part);
        const year = partYear(part);
        await setDoc(doc(db, `users/${user.uid}/customWatchlists/${folderId}/items/${key}`), {
            id: part.id,
            movieId: part.id,
            mediaId: part.id,
            type: partMediaType(part),
            mediaType: partMediaType(part),
            title: partTitle(part),
            poster: part.poster_path || '',
            posterPath: part.poster_path || '',
            releaseYear: year === 'TBA' ? '' : year,
            voteAverage: Number(part.vote_average) || 0,
            runtimeMinutes: Number(part.runtime) || 0,
            genres: [],
            addedAt: serverTimestamp(),
        }, { merge: true });
        setFolderPickerPart(null);
    };

    const removePartFromMyList = async (part: FranchisePart) => {
        if (!user?.uid) return;
        const key = partKey(part);
        const foldersSnapshot = await getDocs(firestoreCollection(db, `users/${user.uid}/customWatchlists`));
        await Promise.all(foldersSnapshot.docs.map(async (folderDoc) => {
            const folderData = folderDoc.data();
            const tasks: Promise<unknown>[] = [];
            if (Array.isArray(folderData.items)) {
                const filteredItems = folderData.items.filter((storedItem: any) => storedMediaKey(storedItem) !== key);
                if (filteredItems.length !== folderData.items.length) {
                    tasks.push(updateDoc(doc(db, `users/${user.uid}/customWatchlists/${folderDoc.id}`), { items: filteredItems }));
                }
            }
            const itemsSnapshot = await getDocs(firestoreCollection(db, `users/${user.uid}/customWatchlists/${folderDoc.id}/items`));
            itemsSnapshot.docs.forEach((itemDoc) => {
                if (storedMediaKey(itemDoc.data(), itemDoc.id) === key) {
                    tasks.push(deleteDoc(doc(db, `users/${user.uid}/customWatchlists/${folderDoc.id}/items/${itemDoc.id}`)));
                }
            });
            await Promise.all(tasks);
        }));
    };

    const toggleMyList = (part: FranchisePart) => {
        if (!user?.uid) {
            navigate('/login');
            return;
        }
        if (myListKeys.has(partKey(part))) {
            void removePartFromMyList(part);
            return;
        }
        setFolderPickerPart(part);
    };

    const findFranchise = async (event: React.FormEvent) => {
        event.preventDefault();
        const term = findText.trim();
        if (!term || finding) return;
        const current = ++requestRef.current;
        setFinding(true);
        setFindError('');
        try {
            const response = await fetch(`${API_BASE}/search/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&query=${encodeURIComponent(term)}&page=1`);
            const data = response.ok ? await response.json() : { results: [] };
            const candidates = Array.isArray(data.results) ? data.results.slice(0, 5) : [];
            for (const candidate of candidates) {
                const result = await getCollectionForMovie(Number(candidate.id));
                if (current !== requestRef.current) return;
                if (result && result.parts.length > 1) {
                    setFindText('');
                    navigate(franchisePath(result.name) || `/franchise/${result.id}`);
                    setFinding(false);
                    return;
                }
            }
            setFindError('No franchise found for that title yet.');
        } catch {
            setFindError('Could not search right now. Try again.');
        } finally {
            if (current === requestRef.current) setFinding(false);
        }
    };

    if (isDetail) {
        if (loading) {
            return (
                <main className="min-h-[100dvh] bg-[#060607] px-4 pb-24 pt-28 text-white sm:px-6">
                    <div className="mx-auto max-w-6xl space-y-5">
                        <div className="media-skeleton h-[260px] rounded-[32px]" />
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                            {Array.from({ length: 5 }).map((_, index) => <div key={index} className="media-skeleton aspect-[2/3] rounded-2xl" />)}
                        </div>
                    </div>
                </main>
            );
        }
        if (notFound || !collection) {
            return (
                <main className="flex min-h-[100dvh] items-center justify-center bg-[#060607] px-4 text-white">
                    <div className="max-w-sm rounded-[28px] border border-white/[0.08] bg-white/[0.03] p-8 text-center backdrop-blur-2xl">
                        <FranchiseMark className="mx-auto h-11 w-11" iconClassName="h-5 w-5" />
                        <h1 className="mt-3 text-lg font-bold">Franchise not found</h1>
                        <p className="mt-1 text-xs text-zinc-500">This franchise does not exist or could not be loaded.</p>
                        <Link to="/franchises" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.06] px-4 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1]">
                            <ArrowLeft className="h-4 w-4" /> Back to Franchises
                        </Link>
                    </div>
                </main>
            );
        }

        const backdrop = franchiseBackdrop(collection);
        const sheetKey = actionPart ? partKey(actionPart) : '';
        const sheetWatched = actionPart ? watchedKeys.has(sheetKey) : false;
        const sheetFavorite = actionPart ? favoriteKeys.has(sheetKey) : false;
        const sheetInWatchlist = actionPart ? watchlistKeys.has(sheetKey) : false;
        const sheetInMyList = actionPart ? myListKeys.has(sheetKey) : false;

        return (
            <>
                <main className="relative min-h-[100dvh] overflow-x-clip bg-[#060607] pb-24 text-white">
                    <div className="relative h-[330px] w-full overflow-hidden sm:h-[440px]">
                        {backdrop && (
                            <img
                                src={`https://image.tmdb.org/t/p/original${backdrop}`}
                                alt=""
                                className="h-full w-full object-cover object-center opacity-60"
                                fetchPriority="high"
                            />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#060607] via-[#060607]/55 to-[#060607]/35" />
                        <div className="absolute inset-0 bg-gradient-to-r from-[#060607] via-transparent to-transparent" />
                        <div className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-gradient-to-br from-[#ff4b1f]/[0.12] via-[#ff9068]/[0.06] to-transparent blur-3xl" />
                        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-6 sm:px-6 sm:pb-8">
                            <Link to="/franchises" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/[0.12] bg-black/45 px-3.5 text-[11px] font-semibold text-zinc-200 backdrop-blur-2xl transition hover:bg-black/65 hover:text-white">
                                <ArrowLeft className="h-3.5 w-3.5" /> All Franchises
                            </Link>
                            <p className="mt-4 flex items-center gap-2.5 text-[10px] font-black uppercase tracking-[.22em] text-[#ff9068]">
                                <FranchiseMark /> Franchise / Universe
                            </p>
                            <h1 className="mt-1.5 text-3xl font-bold leading-tight tracking-[-0.035em] text-white sm:text-5xl">{collection.name}</h1>
                            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-medium text-zinc-300">
                                <span className="rounded-full border border-white/[0.1] bg-white/[0.06] px-3 py-1 backdrop-blur-xl">{collection.parts.length} titles</span>
                                {collection.overview && <span className="line-clamp-2 max-w-2xl text-zinc-400">{collection.overview}</span>}
                            </div>
                        </div>
                    </div>

                    <div className="mx-auto max-w-6xl px-4 sm:px-6">
                        <motion.section
                            initial={reduceMotion ? undefined : { opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.45, ease: EASE_OUT }}
                            className="relative mb-6 overflow-hidden rounded-[26px] border border-white/[0.07] bg-zinc-950/60 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-3xl sm:p-5"
                        >
                            <div aria-hidden="true" className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-3 text-xs font-semibold text-zinc-300 sm:justify-start sm:gap-4">
                                        <span className="inline-flex items-center gap-2"><SparkleIcon size={14} weight="fill" className="text-[#ff9068]" /> Watch progress</span>
                                        <span className="text-zinc-400 tabular-nums">{watchedCount}/{releasedParts.length} watched</span>
                                    </div>
                                    <div className="mt-3 w-full sm:max-w-[440px]">
                                        <FranchiseProgress segments={orderedParts.map((part) => ({ key: partKey(part), title: partTitle(part), watched: watchedKeys.has(partKey(part)) }))} />
                                    </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {nextPart && (
                                        <Link
                                            to={mediaRoutePath(partMediaType(nextPart), nextPart.id)}
                                            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.12] bg-gradient-to-b from-[#17171a] via-[#0c0c0e] to-[#050506] px-4 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),inset_0_-1px_0_rgba(0,0,0,0.85),0_8px_20px_rgba(0,0,0,0.5)] transition hover:border-white/[0.22] hover:from-[#1e1e22] hover:via-[#101012] hover:to-[#070708] active:scale-[0.97]"
                                        >
                                            <Play className="h-3.5 w-3.5 fill-[#ff9068] text-[#ff9068]" />
                                            {watchedCount === 0 ? 'Start with' : 'Continue with'} {partTitle(nextPart)}
                                        </Link>
                                    )}
                                    <div className="inline-flex rounded-full border border-white/[0.08] bg-[#0b0b0c] p-1 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.06)]">
                                        {(['release', 'story'] as WatchOrderMode[]).map((option) => (
                                            <button
                                                key={option}
                                                type="button"
                                                onClick={() => setMode(option)}
                                                aria-pressed={mode === option}
                                                className={`relative min-h-9 rounded-full px-3.5 text-[11px] font-semibold capitalize transition ${mode === option ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
                                            >
                                                {mode === option && (
                                                    <motion.span
                                                        layoutId="franchise-order-pill"
                                                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                                        className="absolute inset-0 overflow-hidden rounded-full border border-white/[0.14] bg-gradient-to-b from-[#3a3a3f] via-[#232326] to-[#161618] shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.4),inset_0_-1px_2px_rgba(0,0,0,0.6),0_4px_12px_rgba(0,0,0,0.65)]"
                                                    >
                                                        <span aria-hidden="true" className="pointer-events-none absolute inset-x-1.5 top-0 h-[45%] rounded-full bg-gradient-to-b from-white/25 to-transparent" />
                                                    </motion.span>
                                                )}
                                                <span className="relative z-10">{option} order</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                            <AnimatePresence mode="wait">
                                <motion.p
                                    key={mode}
                                    initial={{ opacity: 0, y: 4 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -4 }}
                                    transition={{ duration: 0.2 }}
                                    className="mt-3 text-[11px] font-medium text-zinc-500"
                                >
                                    {mode === 'release' ? 'Release order follows the original theatrical dates.' : storyOrderNote(collection.name)}
                                </motion.p>
                            </AnimatePresence>
                        </motion.section>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5">
                            {orderedParts.map((part, index) => {
                                const key = partKey(part);
                                const watched = watchedKeys.has(key);
                                const favorite = favoriteKeys.has(key);
                                const inMyList = myListKeys.has(key);
                                const inWatchlist = watchlistKeys.has(key);
                                const userRating = userRatings.get(key);
                                const date = partDate(part);
                                const upcoming = Boolean(date && new Date(`${date}T12:00:00`).getTime() > Date.now());
                                const orderNumber = orderedParts.indexOf(part) + 1;
                                const rating = Number(part.vote_average) || 0;
                                return (
                                    <motion.article
                                        key={part.id}
                                        initial={reduceMotion ? undefined : { opacity: 0, y: 12 }}
                                        whileInView={{ opacity: 1, y: 0 }}
                                        viewport={{ once: true, margin: '-40px' }}
                                        transition={{ duration: 0.4, delay: Math.min(index * 0.035, 0.3), ease: EASE_OUT }}
                                        className="group relative min-w-0 rounded-2xl border border-zinc-900 bg-zinc-950 shadow-md transition duration-300 hover:-translate-y-1 hover:border-zinc-800 hover:shadow-[0_14px_34px_rgba(0,0,0,0.42)]"
                                    >
                                        <div className="relative mb-3">
                                            <div className="relative aspect-[2/3] overflow-hidden rounded-t-2xl bg-zinc-900">
                                                {part.poster_path ? (
                                                    <img
                                                        src={`https://image.tmdb.org/t/p/w500${part.poster_path}`}
                                                        alt={partTitle(part)}
                                                        loading="lazy"
                                                        decoding="async"
                                                        className={`h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] ${watched ? 'opacity-70' : ''}`}
                                                    />
                                                ) : (
                                                    <div className="flex h-full w-full items-center justify-center text-zinc-700"><BooksIcon weight="fill" className="h-6 w-6" /></div>
                                                )}
                                                <Link to={mediaRoutePath(partMediaType(part), part.id)} className="absolute inset-0 z-10" aria-label={`Open ${partTitle(part)}`} />
                                                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-20 bg-gradient-to-t from-black/55 to-transparent" />
                                                <div className="pointer-events-none absolute inset-0 z-20 hidden items-center justify-center transition group-hover:bg-black/15 [@media(hover:hover)]:flex">
                                                    <span className="translate-y-2 rounded-full border border-white/10 bg-black/65 p-2 text-white/80 opacity-0 backdrop-blur-xl transition-all group-hover:translate-y-0 group-hover:opacity-100"><Eye className="h-4 w-4" /></span>
                                                </div>
                                                <span className="pointer-events-none absolute left-2 top-2 z-30 flex items-center gap-1 rounded-lg border border-white/10 bg-black/70 px-2 py-1 text-[9px] font-black text-white backdrop-blur-md">
                                                    <HiStar size={11} className="text-[#FFD60A]" aria-hidden="true" />
                                                    {rating > 0 ? rating.toFixed(1) : '—'}
                                                </span>
                                                <span className="pointer-events-none absolute right-2 top-2 z-30 rounded-lg border border-white/10 bg-black/70 p-1.5 backdrop-blur-md">
                                                    {partMediaType(part) === 'tv' ? <Tv className="h-3 w-3 text-cyan-300" /> : <Clapperboard className="h-3 w-3 text-red-500" />}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={(event) => { event.preventDefault(); event.stopPropagation(); setActionPart(part); }}
                                                    className="focus-ring absolute bottom-2 left-2 z-40 flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/70 text-white shadow-lg backdrop-blur-md active:scale-95 [@media(hover:hover)]:hidden"
                                                    aria-label={`More actions for ${partTitle(part)}`}
                                                    title="More actions"
                                                >
                                                    <MoreHorizontal className="h-4 w-4" />
                                                </button>
                                                <div className="absolute inset-x-2 bottom-2 z-40 hidden translate-y-3 items-center justify-center gap-1 rounded-2xl border border-white/10 bg-black/70 p-1.5 opacity-0 shadow-xl backdrop-blur-xl transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 [@media(hover:hover)]:flex">
                                                    <button
                                                        type="button"
                                                        onClick={(event) => { event.preventDefault(); event.stopPropagation(); void toggleFavorite(part); }}
                                                        className={`focus-ring flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${favorite ? 'text-rose-400' : 'text-white/80'}`}
                                                        title={favorite ? 'Remove Favorite' : 'Favorite'}
                                                        aria-label={favorite ? `Remove ${partTitle(part)} from Favorites` : `Favorite ${partTitle(part)}`}
                                                    >
                                                        <Heart className={`h-3.5 w-3.5 ${favorite ? 'fill-current' : ''}`} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(event) => { event.preventDefault(); event.stopPropagation(); void toggleWatched(part); }}
                                                        className={`focus-ring flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${watched ? 'text-emerald-400' : 'text-white/80 hover:text-emerald-300'}`}
                                                        title={watched ? 'Remove from History' : 'Mark Watched'}
                                                        aria-label={watched ? `Remove ${partTitle(part)} from History` : `Mark ${partTitle(part)} watched`}
                                                    >
                                                        <Check className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(event) => { event.preventDefault(); event.stopPropagation(); toggleMyList(part); }}
                                                        className={`focus-ring flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${inMyList ? 'text-violet-400' : 'text-white/80 hover:text-violet-300'}`}
                                                        title={inMyList ? 'Remove from My List' : 'Add to My List'}
                                                        aria-label={inMyList ? `Remove ${partTitle(part)} from My List` : `Add ${partTitle(part)} to My List`}
                                                    >
                                                        <ListChecks className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(event) => { event.preventDefault(); event.stopPropagation(); void toggleWatchlist(part); }}
                                                        className={`focus-ring flex h-8 w-8 items-center justify-center rounded-xl hover:bg-white/10 ${inWatchlist ? 'text-blue-400' : 'text-white/80 hover:text-blue-300'}`}
                                                        title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
                                                        aria-label={inWatchlist ? `Remove ${partTitle(part)} from Watchlist` : `Add ${partTitle(part)} to Watchlist`}
                                                    >
                                                        {inWatchlist ? <BookmarkMinus className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setActionPart(part); }}
                                                        className="focus-ring flex h-8 w-8 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white active:scale-95"
                                                        title="More"
                                                        aria-label={`More actions for ${partTitle(part)}`}
                                                    >
                                                        <MoreHorizontal className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            </div>
                                            <div className="pointer-events-none absolute bottom-0 right-2 z-50 translate-y-1/2">
                                                <StatusCluster favorite={favorite} watched={watched} inMyList={inMyList} inWatchlist={inWatchlist} />
                                            </div>
                                            {userRating !== undefined && (
                                                <div className="pointer-events-none absolute bottom-0 left-2 z-50 translate-y-1/2">
                                                    <UserRatingBadge rating={userRating} />
                                                </div>
                                            )}
                                        </div>
                                        <div className="px-3 pb-3 pt-0.5">
                                            <Link to={mediaRoutePath(partMediaType(part), part.id)} className="block w-full text-left">
                                                <h2 className="line-clamp-2 text-xs font-bold leading-snug tracking-tight text-zinc-200 transition group-hover:text-white sm:text-sm">{partTitle(part)}</h2>
                                            </Link>
                                            {(() => {
                                                const info = partDetails[key];
                                                const runtime = info?.runtimeMinutes || Number(part.runtime) || 0;
                                                const genres = info?.genres ?? [];
                                                return (
                                                    <>
                                                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-500">
                                                            <span>{partYear(part)}</span>
                                                            {runtime > 0 && (<><span>·</span><span>{formatRuntime(runtime)}</span></>)}
                                                            {upcoming && (<><span>·</span><span className="text-sky-400">Upcoming</span></>)}
                                                        </div>
                                                        <div className="mt-2 flex min-h-[20px] flex-wrap gap-1">
                                                            {genres.slice(0, 2).map((genre) => <span key={genre} className="rounded-md border border-zinc-800/70 bg-zinc-900 px-2 py-0.5 text-[9px] font-medium text-zinc-500">{genre}</span>)}
                                                        </div>
                                                        <div className="mt-2 flex min-h-[22px] items-center justify-between gap-2">
                                                            <ProviderRow providers={info?.providers} />
                                                            <div className="flex shrink-0 flex-wrap justify-end gap-1">
                                                                {mode === 'release' && <span className="rounded-md border border-[#ff9068]/25 bg-[#ff4b1f]/[0.12] px-2 py-0.5 text-[9px] font-bold text-[#ffb499]">{`#${orderNumber}`}</span>}
                                                                <span className="rounded-md border border-zinc-800/70 bg-zinc-900 px-2 py-0.5 text-[9px] font-medium text-zinc-500">{partMediaType(part) === 'tv' ? 'Series' : 'Film'}</span>
                                                            </div>
                                                        </div>
                                                    </>
                                                );
                                            })()}
                                        </div>
                                    </motion.article>
                                );
                            })}
                        </div>
                    </div>
                </main>

                {actionPart && createPortal(
                    <div className="fixed inset-0 z-[10020] flex items-end justify-center sm:items-center sm:p-5">
                        <button type="button" className="absolute inset-0 bg-black/72 backdrop-blur-md" onClick={() => setActionPart(null)} aria-label="Close actions" />
                        <motion.div initial={{ y: 70, opacity: 0, scale: 0.985 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[32px] border border-white/10 bg-zinc-950 p-4 shadow-2xl sm:rounded-[32px] sm:p-5">
                            <div className="mb-4 flex items-center gap-3">
                                <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-900">
                                    {actionPart.poster_path ? (
                                        <img src={`https://image.tmdb.org/t/p/w185${actionPart.poster_path}`} alt="" className="h-full w-full object-cover" />
                                    ) : (
                                        <div className="flex h-full w-full items-center justify-center text-zinc-700"><BooksIcon weight="fill" className="h-4 w-4" /></div>
                                    )}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <h3 className="truncate text-base font-black text-white">{partTitle(actionPart)}</h3>
                                    <p className="mt-1 text-[10px] text-zinc-500">{partMediaType(actionPart) === 'tv' ? 'Series' : 'Film'} · {partYear(actionPart)}</p>
                                </div>
                                <button type="button" onClick={() => setActionPart(null)} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-400 hover:text-white active:scale-95" aria-label="Close actions"><X className="h-4 w-4" /></button>
                            </div>
                            <div className="space-y-5">
                                <section>
                                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Library status</p>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        <button type="button" onClick={() => void toggleWatchlist(actionPart)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] ${sheetInWatchlist ? 'border-blue-500/20 bg-blue-500/10 text-blue-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'}`}>
                                            {sheetInWatchlist ? <BookmarkMinus className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                                            <span>{sheetInWatchlist ? 'Remove Watchlist' : 'Add Watchlist'}</span>
                                        </button>
                                        <button type="button" onClick={() => void toggleWatched(actionPart)} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] ${sheetWatched ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'}`}>
                                            <Check className="h-4 w-4" />
                                            <span>{sheetWatched ? 'Remove Watched' : 'Mark Watched'}</span>
                                        </button>
                                        <button type="button" onClick={() => { toggleMyList(actionPart); setActionPart(null); }} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-[10px] font-bold active:scale-[0.98] ${sheetInMyList ? 'border-violet-500/20 bg-violet-500/10 text-violet-300' : 'border-white/10 bg-white/[0.04] text-zinc-300'}`}>
                                            <ListChecks className="h-4 w-4" />
                                            <span>{sheetInMyList ? 'Remove My List' : 'Add My List'}</span>
                                        </button>
                                    </div>
                                </section>
                                <button type="button" onClick={() => void toggleFavorite(actionPart)} className={`flex w-full items-center justify-center gap-2 rounded-2xl border py-3 text-xs font-bold ${sheetFavorite ? 'border-rose-500/20 bg-rose-500/10 text-rose-300' : 'border-white/10 bg-white/[0.05] text-white'}`}>
                                    <Heart className={`h-4 w-4 ${sheetFavorite ? 'fill-current' : ''}`} />
                                    {sheetFavorite ? 'Remove Favorite' : 'Favorite'}
                                </button>
                            </div>
                        </motion.div>
                    </div>,
                    document.body,
                )}

                {folderPickerPart && createPortal(
                    <div className="fixed inset-0 z-[10030] flex items-end justify-center sm:items-center sm:p-5">
                        <button type="button" className="absolute inset-0 bg-black/72 backdrop-blur-md" onClick={() => setFolderPickerPart(null)} aria-label="Close My List chooser" />
                        <motion.div initial={{ y: 50, opacity: 0, scale: 0.985 }} animate={{ y: 0, opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className="relative z-10 w-full max-w-md rounded-t-[30px] border border-white/10 bg-zinc-950 p-4 shadow-2xl sm:rounded-[30px]">
                            <div className="mb-3 flex items-center justify-between">
                                <div>
                                    <h3 className="text-sm font-black text-white">Add to My List</h3>
                                    <p className="text-[10px] text-zinc-500">Choose a custom list for {partTitle(folderPickerPart)}.</p>
                                </div>
                                <button type="button" onClick={() => setFolderPickerPart(null)} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-zinc-400 hover:text-white" aria-label="Close My List chooser"><X className="h-4 w-4" /></button>
                            </div>
                            {myListFolders.length ? (
                                <div className="space-y-1.5">
                                    {myListFolders.map((folder) => (
                                        <button type="button" key={folder.id} onClick={() => void addPartToFolder(folderPickerPart, folder.id)} className="flex w-full items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-3 text-left text-xs font-semibold text-zinc-200 hover:bg-white/[0.06] active:scale-[0.99]">
                                            <span className="truncate">{folder.name}</span>
                                            <ListChecks className="h-4 w-4 text-violet-400" />
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-4 text-center text-xs text-zinc-500">Create a My List folder first.</div>
                            )}
                        </motion.div>
                    </div>,
                    document.body,
                )}
            </>
        );
    }

    return (
        <main className="relative min-h-[100dvh] overflow-x-clip bg-[#060607] px-4 pb-24 pt-28 text-white sm:px-6 sm:pt-32">
            <div className="pointer-events-none absolute left-1/2 top-[-180px] h-[430px] w-[85vw] max-w-5xl -translate-x-1/2 rounded-full bg-gradient-to-br from-[#ff4b1f]/[0.12] via-[#ff9068]/[0.05] to-transparent blur-[130px]" />
            <div className="relative mx-auto max-w-6xl">
                <Link to="/home" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 text-[11px] font-semibold text-zinc-300 backdrop-blur-2xl transition hover:bg-white/[0.09] hover:text-white">
                    <ArrowLeft className="h-3.5 w-3.5" /> Home
                </Link>
                <motion.header
                    initial={reduceMotion ? undefined : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.42, ease: EASE_OUT }}
                    className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
                >
                    <div>
                        <p className="flex items-center gap-2.5 text-[10px] font-black uppercase tracking-[.22em] text-[#ff9068]">
                            <FranchiseMark /> Franchises & Universes
                        </p>
                        <h1 className="mt-1.5 text-3xl font-semibold tracking-[-0.035em] text-white sm:text-4xl">Franchises</h1>
                        <p className="mt-2 max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
                            Follow each series in release order or story order. Your progress is tracked for every title.
                        </p>
                    </div>
                    <form onSubmit={(event) => void findFranchise(event)} className="flex w-full max-w-sm items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] pl-4 pr-1.5 backdrop-blur-2xl focus-within:border-white/25 sm:w-[320px]">
                        <Search className="h-4 w-4 shrink-0 text-zinc-500" />
                        <input
                            value={findText}
                            onChange={(event) => setFindText(event.target.value)}
                            placeholder="Find a franchise by film title"
                            aria-label="Find a franchise by film title"
                            className="min-h-11 min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-zinc-600"
                        />
                        <button type="submit" disabled={!findText.trim() || finding} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 text-[10px] font-bold text-zinc-950 transition active:scale-95 disabled:opacity-40">
                            {finding ? 'Finding' : 'Find'}
                            <ChevronRight className="h-3 w-3" />
                        </button>
                    </form>
                </motion.header>
                {findError && <p className="mt-2 text-xs font-medium text-[#ffb499]">{findError}</p>}

                {popularLoading ? (
                    <div className="mt-8">
                        <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 lg:grid-cols-4">
                            {Array.from({ length: 4 }).map((_, index) => (
                                <div key={index}>
                                    <div className="media-skeleton h-[168px] rounded-[24px] sm:h-[216px]" />
                                    <div className="media-skeleton mt-3 h-4 w-2/3 rounded-md" />
                                    <div className="media-skeleton mt-2 h-3 w-1/2 rounded-md" />
                                </div>
                            ))}
                        </div>
                        <div className="mt-10 space-y-2">
                            {Array.from({ length: 5 }).map((_, index) => <div key={index} className="media-skeleton h-16 rounded-2xl" />)}
                        </div>
                    </div>
                ) : popular.length > 0 ? (
                    (() => {
                        const featured = popular.slice(0, 4);
                        const rest = popular.slice(4);
                        const visibleRest = showAll ? rest : rest.slice(0, 8);
                        return (
                            <>
                                <section className="mt-8" aria-labelledby="top-franchises-heading">
                                    <div className="mb-4 flex items-end justify-between gap-3">
                                        <div>
                                            <h2 id="top-franchises-heading" className="text-base font-bold tracking-[-0.02em] text-white sm:text-lg">Top franchises</h2>
                                            <p className="mt-0.5 text-[11px] text-zinc-500">Pick a franchise and follow it in release or story order.</p>
                                        </div>
                                        <span className="shrink-0 text-[11px] font-medium text-zinc-500">{popular.length} franchises</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 lg:grid-cols-4">
                                        {featured.map((item, index) => (
                                            <motion.div
                                                key={item.id}
                                                initial={reduceMotion ? undefined : { opacity: 0, y: 16 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{ duration: 0.4, delay: Math.min(index * 0.05, 0.25), ease: EASE_OUT }}
                                            >
                                                <Link to={franchisePath(item.name) || `/franchise/${item.id}`} className="group block">
                                                    <div className="relative h-[176px] px-2 py-3 sm:h-[224px]">
                                                        <PosterStack parts={item.parts} />
                                                    </div>
                                                    <h3 className="mt-3 truncate text-sm font-bold tracking-[-0.01em] text-white sm:text-base">{item.name}</h3>
                                                    <div className="mt-1.5 flex items-center gap-2 text-[10px] font-medium text-zinc-500 sm:text-[11px]">
                                                        <span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[.1em] text-zinc-300">{franchiseTypeLabel(item)}</span>
                                                        <span>{item.parts.length} titles</span>
                                                    </div>
                                                </Link>
                                            </motion.div>
                                        ))}
                                    </div>
                                </section>

                                {rest.length > 0 && (
                                    <section className="mt-10 border-t border-white/[0.07] pt-5" aria-labelledby="more-franchises-heading">
                                        <div className="mb-2 flex items-end justify-between gap-3 px-2 sm:px-3">
                                            <h2 id="more-franchises-heading" className="text-base font-bold tracking-[-0.02em] text-white sm:text-lg">More franchises</h2>
                                            <span className="shrink-0 text-[11px] font-medium text-zinc-500">{rest.length} more</span>
                                        </div>
                                        <div className="space-y-1">
                                            {visibleRest.map((item, index) => {
                                                const poster = franchisePoster(item);
                                                return (
                                                    <motion.div
                                                        key={item.id}
                                                        initial={reduceMotion ? undefined : { opacity: 0, y: 10 }}
                                                        whileInView={{ opacity: 1, y: 0 }}
                                                        viewport={{ once: true, margin: '-30px' }}
                                                        transition={{ duration: 0.32, delay: Math.min(index * 0.025, 0.2), ease: EASE_OUT }}
                                                    >
                                                        <Link
                                                            to={franchisePath(item.name) || `/franchise/${item.id}`}
                                                            className="group flex items-center gap-3 rounded-2xl border border-transparent px-2 py-2.5 transition duration-200 hover:border-white/[0.08] hover:bg-white/[0.035] sm:gap-4 sm:px-3"
                                                        >
                                                            <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-xl bg-zinc-900 shadow-[0_8px_20px_rgba(0,0,0,0.45)] ring-1 ring-white/10 sm:h-16 sm:w-11">
                                                                {poster ? (
                                                                    <img
                                                                        src={`https://image.tmdb.org/t/p/w185${poster}`}
                                                                        alt=""
                                                                        loading="lazy"
                                                                        decoding="async"
                                                                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                                                    />
                                                                ) : (
                                                                    <div className="flex h-full w-full items-center justify-center text-zinc-700"><BooksIcon weight="fill" className="h-4 w-4" /></div>
                                                                )}
                                                            </div>
                                                            <div className="min-w-0 flex-1">
                                                                <h3 className="truncate text-sm font-bold text-white">{item.name}</h3>
                                                                <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-500 sm:text-xs">{franchiseSummary(item)}</p>
                                                                <div className="mt-1.5 flex items-center gap-2 sm:hidden">
                                                                    <span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[.1em] text-zinc-300">{franchiseTypeLabel(item)}</span>
                                                                    <span className="text-[10px] font-medium text-zinc-500">{item.parts.length} titles</span>
                                                                </div>
                                                            </div>
                                                            <div className="hidden shrink-0 items-center gap-2 sm:flex">
                                                                <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-1 text-[9px] font-bold uppercase tracking-[.1em] text-zinc-300">{franchiseTypeLabel(item)}</span>
                                                                <span className="rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-1 text-[10px] font-semibold text-zinc-400">{item.parts.length} titles</span>
                                                            </div>
                                                            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-600 transition duration-200 group-hover:translate-x-0.5 group-hover:text-white" />
                                                        </Link>
                                                    </motion.div>
                                                );
                                            })}
                                        </div>
                                        {rest.length > visibleRest.length && !showAll && (
                                            <div className="mt-4 flex justify-center">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowAll(true)}
                                                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.05] px-5 text-xs font-semibold text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-2xl transition hover:bg-white/[0.1] active:scale-[0.97]"
                                                >
                                                    Show more franchises
                                                    <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-zinc-300">{rest.length - visibleRest.length}</span>
                                                </button>
                                            </div>
                                        )}
                                    </section>
                                )}
                            </>
                        );
                    })()
                ) : null}

                {!popularLoading && popular.length === 0 && (
                    <div className="mt-10 rounded-[28px] border border-white/[0.08] bg-white/[0.025] p-10 text-center">
                        <SparkleIcon size={26} weight="duotone" className="mx-auto text-[#ff9068]/70" />
                        <h2 className="mt-3 text-sm font-bold text-white">Franchises could not load</h2>
                        <p className="mt-1 text-xs text-zinc-500">Check your connection and try again.</p>
                    </div>
                )}
            </div>
        </main>
    );
};

export default Franchises;
