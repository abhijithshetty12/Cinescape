import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
    ArrowLeft,
    ChevronRight,
    Layers,
    Play,
    Search,
} from 'lucide-react';
import { HiCheck, HiStar } from 'react-icons/hi2';
import { SparkleIcon } from '@phosphor-icons/react';
import { TMDB_API_KEY } from '../config/env.ts';
import { db } from '../config/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { collection as firestoreCollection, onSnapshot } from 'firebase/firestore';
import {
    FranchiseCollection,
    FranchisePart,
    WatchOrderMode,
    franchiseBackdrop,
    getCollectionById,
    getCollectionForMovie,
    getPopularFranchises,
    orderFranchiseParts,
    storyOrderNote,
} from '../services/franchises.ts';

const API_BASE = 'https://api.themoviedb.org/3';
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const partTitle = (part: FranchisePart) => part.title || part.name || 'Untitled';
const partYear = (part: FranchisePart) => (part.release_date || part.first_air_date || '').slice(0, 4) || 'TBA';
const formatRuntime = (minutes?: number) => {
    const total = Math.round(Number(minutes) || 0);
    if (!total) return '';
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    return `${hours ? `${hours}h ` : ''}${mins ? `${mins}m` : ''}`.trim();
};

const Franchises: React.FC = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const reduceMotion = useReducedMotion();
    const collectionId = Number(id);
    const isDetail = Boolean(id);

    const [popular, setPopular] = useState<FranchiseCollection[]>([]);
    const [popularLoading, setPopularLoading] = useState(true);
    const [collection, setCollection] = useState<FranchiseCollection | null>(null);
    const [loading, setLoading] = useState(isDetail);
    const [notFound, setNotFound] = useState(false);
    const [mode, setMode] = useState<WatchOrderMode>('release');
    const [watchedKeys, setWatchedKeys] = useState<Set<string>>(new Set());
    const [findText, setFindText] = useState('');
    const [finding, setFinding] = useState(false);
    const [findError, setFindError] = useState('');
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
        void getCollectionById(collectionId).then((result) => {
            if (!active) return;
            if (result) setCollection(result);
            else setNotFound(true);
            setLoading(false);
        });
        return () => { active = false; };
    }, [collectionId, isDetail]);

    useEffect(() => {
        if (!user?.uid) {
            setWatchedKeys(new Set());
            return;
        }
        return onSnapshot(firestoreCollection(db, `users/${user.uid}/history`), (snapshot) => {
            const keys = new Set<string>();
            snapshot.docs.forEach((entry) => {
                const data = entry.data();
                const mediaId = Number(data.movieId ?? data.mediaId ?? data.id ?? entry.id.split('-').pop());
                const mediaType = data.mediaType === 'tv' || data.type === 'tv' || entry.id.startsWith('tv-') ? 'tv' : 'movie';
                if (mediaId > 0) keys.add(`${mediaType}-${mediaId}`);
            });
            setWatchedKeys(keys);
        }, () => setWatchedKeys(new Set()));
    }, [user?.uid]);

    const orderedParts = useMemo(
        () => (collection ? orderFranchiseParts(collection.parts, collection.name, mode) : []),
        [collection, mode],
    );

    const releasedParts = useMemo(() => {
        const now = Date.now();
        return orderedParts.filter((part) => {
            const date = part.release_date || part.first_air_date;
            return !date || new Date(`${date}T12:00:00`).getTime() <= now;
        });
    }, [orderedParts]);

    const watchedCount = useMemo(
        () => releasedParts.filter((part) => watchedKeys.has(`movie-${part.id}`)).length,
        [releasedParts, watchedKeys],
    );
    const nextPart = releasedParts.find((part) => !watchedKeys.has(`movie-${part.id}`));
    const progress = releasedParts.length ? Math.round((watchedCount / releasedParts.length) * 100) : 0;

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
                    navigate(`/franchise/${result.id}`);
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
                <main className="min-h-[100dvh] bg-[#07080b] px-4 pb-24 pt-28 text-white sm:px-6">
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
                <main className="flex min-h-[100dvh] items-center justify-center bg-[#07080b] px-4 text-white">
                    <div className="max-w-sm rounded-[28px] border border-white/[0.08] bg-white/[0.03] p-8 text-center backdrop-blur-2xl">
                        <Layers className="mx-auto h-6 w-6 text-zinc-500" />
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
        return (
            <main className="relative min-h-[100dvh] overflow-x-clip bg-[#07080b] pb-24 text-white">
                <div className="relative h-[330px] w-full overflow-hidden sm:h-[440px]">
                    {backdrop && (
                        <img
                            src={`https://image.tmdb.org/t/p/original${backdrop}`}
                            alt=""
                            className="h-full w-full object-cover object-center opacity-60"
                            fetchPriority="high"
                        />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#07080b] via-[#07080b]/55 to-[#07080b]/35" />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#07080b] via-transparent to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-4 pb-6 sm:px-6 sm:pb-8">
                        <Link to="/franchises" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/[0.12] bg-black/45 px-3.5 text-[11px] font-semibold text-zinc-200 backdrop-blur-2xl transition hover:bg-black/65 hover:text-white">
                            <ArrowLeft className="h-3.5 w-3.5" /> All Franchises
                        </Link>
                        <p className="mt-4 flex items-center gap-2 text-[10px] font-black uppercase tracking-[.22em] text-rose-300/80">
                            <Layers className="h-3.5 w-3.5" /> Franchise / Universe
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
                        className="mb-6 rounded-[26px] border border-white/[0.09] bg-white/[0.035] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_18px_50px_rgba(0,0,0,0.35)] backdrop-blur-3xl sm:p-5"
                    >
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <div className="flex items-center justify-between gap-3 text-xs font-semibold text-zinc-300 sm:justify-start sm:gap-4">
                                    <span className="inline-flex items-center gap-2"><SparkleIcon size={14} weight="fill" className="text-amber-300" /> Watch progress</span>
                                    <span className="text-zinc-400">{watchedCount}/{releasedParts.length} watched</span>
                                </div>
                                <div className="mt-2.5 h-2 w-full min-w-[220px] overflow-hidden rounded-full bg-white/[0.07] sm:w-[340px]">
                                    <motion.div
                                        initial={{ width: 0 }}
                                        animate={{ width: `${progress}%` }}
                                        transition={{ duration: 0.7, ease: EASE_OUT }}
                                        className="h-full rounded-full bg-gradient-to-r from-rose-400 via-red-500 to-orange-400"
                                    />
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {nextPart && (
                                    <Link
                                        to={`/movie/${nextPart.id}`}
                                        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.09] px-4 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] transition hover:bg-white/[0.16] active:scale-[0.97]"
                                    >
                                        <Play className="h-3.5 w-3.5 fill-current" />
                                        {watchedCount === 0 ? 'Start with' : 'Continue with'} {partTitle(nextPart)}
                                    </Link>
                                )}
                                <div className="inline-flex rounded-full border border-white/[0.1] bg-black/35 p-1 backdrop-blur-xl">
                                    {(['release', 'story'] as WatchOrderMode[]).map((option) => (
                                        <button
                                            key={option}
                                            type="button"
                                            onClick={() => setMode(option)}
                                            aria-pressed={mode === option}
                                            className={`relative min-h-9 rounded-full px-3.5 text-[11px] font-semibold capitalize transition ${mode === option ? 'text-zinc-950' : 'text-zinc-400 hover:text-white'}`}
                                        >
                                            {mode === option && (
                                                <motion.span
                                                    layoutId="franchise-order-pill"
                                                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                                    className="absolute inset-0 rounded-full bg-white shadow-[inset_0_-1px_0_rgba(0,0,0,0.12)]"
                                                />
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

                    <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
                        {orderedParts.map((part, index) => {
                            const watched = watchedKeys.has(`movie-${part.id}`);
                            const date = part.release_date || part.first_air_date;
                            const upcoming = Boolean(date && new Date(`${date}T12:00:00`).getTime() > Date.now());
                            const orderNumber = orderedParts.indexOf(part) + 1;
                            return (
                                <motion.article
                                    key={part.id}
                                    initial={reduceMotion ? undefined : { opacity: 0, y: 16 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={{ once: true, margin: '-40px' }}
                                    transition={{ duration: 0.4, delay: Math.min(index * 0.035, 0.3), ease: EASE_OUT }}
                                    className="group relative flex min-w-0 flex-col"
                                >
                                    <Link to={`/movie/${part.id}`} className="block overflow-hidden rounded-[20px] border border-white/[0.09] bg-white/[0.03] p-2 shadow-[0_14px_40px_rgba(0,0,0,0.3)] transition duration-300 hover:-translate-y-1 hover:border-white/20 hover:shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
                                        <div className="relative aspect-[2/3] overflow-hidden rounded-[14px] bg-zinc-900">
                                            {part.poster_path ? (
                                                <img
                                                    src={`https://image.tmdb.org/t/p/w500${part.poster_path}`}
                                                    alt={partTitle(part)}
                                                    loading="lazy"
                                                    decoding="async"
                                                    className={`h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] ${watched ? 'opacity-70' : ''}`}
                                                />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center text-zinc-700"><Layers className="h-6 w-6" /></div>
                                            )}
                                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/10" />
                                            <span className="absolute left-2 top-2 rounded-full border border-white/15 bg-black/60 px-2 py-1 text-[10px] font-bold text-white backdrop-blur-xl">
                                                {mode === 'story' ? `Story ${orderNumber}` : `#${orderNumber}`}
                                            </span>
                                            {watched && (
                                                <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_4px_14px_rgba(16,185,129,0.45)]">
                                                    <HiCheck className="h-3.5 w-3.5" />
                                                </span>
                                            )}
                                            {upcoming && (
                                                <span className="absolute bottom-2 left-2 rounded-full border border-amber-300/25 bg-black/65 px-2 py-1 text-[9px] font-bold uppercase tracking-[.12em] text-amber-200 backdrop-blur-xl">
                                                    Upcoming
                                                </span>
                                            )}
                                        </div>
                                        <div className="px-1 pb-1 pt-3">
                                            <h2 className="line-clamp-2 min-h-[2.5em] text-[13px] font-semibold leading-snug tracking-[-0.01em] text-zinc-100 group-hover:text-white sm:text-sm">{partTitle(part)}</h2>
                                            <div className="mt-1.5 flex items-center gap-2 text-[10px] font-medium text-zinc-500">
                                                <span>{partYear(part)}</span>
                                                {Number(part.vote_average) > 0 && (
                                                    <>
                                                        <span className="text-zinc-700">·</span>
                                                        <span className="inline-flex items-center gap-1 text-zinc-400">
                                                            <HiStar size={11} className="text-[#FFD60A]" aria-hidden="true" />
                                                            {Number(part.vote_average).toFixed(1)}
                                                        </span>
                                                    </>
                                                )}
                                                {part.runtime ? (
                                                    <>
                                                        <span className="text-zinc-700">·</span>
                                                        <span>{formatRuntime(part.runtime)}</span>
                                                    </>
                                                ) : null}
                                            </div>
                                        </div>
                                    </Link>
                                </motion.article>
                            );
                        })}
                    </div>
                </div>
            </main>
        );
    }

    return (
        <main className="relative min-h-[100dvh] overflow-x-clip bg-[#07080b] px-4 pb-24 pt-28 text-white sm:px-6 sm:pt-32">
            <div className="pointer-events-none absolute left-1/2 top-[-180px] h-[430px] w-[85vw] max-w-5xl -translate-x-1/2 rounded-full bg-rose-500/[0.08] blur-[130px]" />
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
                        <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.22em] text-rose-300/80">
                            <Layers className="h-3.5 w-3.5" /> Franchises & Universes
                        </p>
                        <h1 className="mt-1.5 text-3xl font-bold tracking-[-0.035em] text-white sm:text-4xl">Watch every story in order</h1>
                        <p className="mt-2 max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
                            Follow each series in release order or story order. Cinescape tracks how many titles you have finished.
                        </p>
                    </div>
                    <form onSubmit={(event) => void findFranchise(event)} className="flex w-full max-w-sm items-center gap-2 rounded-2xl border border-white/[0.1] bg-white/[0.04] px-3.5 backdrop-blur-2xl focus-within:border-white/25 sm:w-[320px]">
                        <Search className="h-4 w-4 shrink-0 text-zinc-500" />
                        <input
                            value={findText}
                            onChange={(event) => setFindText(event.target.value)}
                            placeholder="Find a franchise by film title"
                            aria-label="Find a franchise by film title"
                            className="min-h-12 min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-zinc-600"
                        />
                        <button type="submit" disabled={!findText.trim() || finding} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 text-[10px] font-bold text-zinc-950 transition active:scale-95 disabled:opacity-40">
                            {finding ? 'Finding' : 'Find'}
                            <ChevronRight className="h-3 w-3" />
                        </button>
                    </form>
                </motion.header>
                {findError && <p className="mt-2 text-xs font-medium text-amber-300">{findError}</p>}

                {popularLoading ? (
                    <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                        {Array.from({ length: 8 }).map((_, index) => <div key={index} className="media-skeleton aspect-[16/11] rounded-[24px]" />)}
                    </div>
                ) : (
                    <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {popular.map((item, index) => {
                            const backdrop = franchiseBackdrop(item);
                            return (
                                <motion.div
                                    key={item.id}
                                    initial={reduceMotion ? undefined : { opacity: 0, y: 16 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.4, delay: Math.min(index * 0.03, 0.25), ease: EASE_OUT }}
                                >
                                    <Link
                                        to={`/franchise/${item.id}`}
                                        className="group relative block overflow-hidden rounded-[26px] border border-white/[0.09] bg-white/[0.03] shadow-[0_18px_50px_rgba(0,0,0,0.32)] transition duration-300 hover:-translate-y-1 hover:border-white/20 hover:shadow-[0_24px_60px_rgba(0,0,0,0.48)]"
                                    >
                                        <div className="relative aspect-[16/9] overflow-hidden bg-zinc-900">
                                            {backdrop ? (
                                                <img
                                                    src={`https://image.tmdb.org/t/p/w780${backdrop}`}
                                                    alt=""
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="h-full w-full object-cover object-center opacity-75 transition duration-500 ease-out group-hover:scale-[1.045] group-hover:opacity-90"
                                                />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center text-zinc-700"><Layers className="h-8 w-8" /></div>
                                            )}
                                            <div className="absolute inset-0 bg-gradient-to-t from-[#08090c] via-[#08090c]/25 to-transparent" />
                                            <span className="absolute right-3 top-3 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-xl">
                                                {item.parts.length} titles
                                            </span>
                                        </div>
                                        <div className="relative -mt-8 px-4 pb-4">
                                            <h2 className="text-lg font-bold leading-tight tracking-[-0.02em] text-white">{item.name}</h2>
                                            <div className="mt-2 flex items-center justify-between gap-3">
                                                <p className="line-clamp-1 text-[11px] text-zinc-400">
                                                    {item.parts[0] ? `${partYear(item.parts[0])} – ${partYear(item.parts[item.parts.length - 1])}` : 'Franchise'}
                                                </p>
                                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-zinc-400 transition group-hover:text-white">
                                                    Release & story order <ChevronRight className="h-3 w-3 transition group-hover:translate-x-0.5" />
                                                </span>
                                            </div>
                                        </div>
                                    </Link>
                                </motion.div>
                            );
                        })}
                    </div>
                )}

                {!popularLoading && popular.length === 0 && (
                    <div className="mt-10 rounded-[28px] border border-white/[0.08] bg-white/[0.025] p-10 text-center">
                        <SparkleIcon size={26} weight="duotone" className="mx-auto text-zinc-600" />
                        <h2 className="mt-3 text-sm font-bold text-white">Franchises could not load</h2>
                        <p className="mt-1 text-xs text-zinc-500">Check your connection and try again.</p>
                    </div>
                )}
            </div>
        </main>
    );
};

export default Franchises;