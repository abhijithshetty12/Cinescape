import React, { useEffect, useMemo, useRef, useState } from 'react';
import { mediaRoutePath } from '../utils/routes.ts';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
    ArrowLeft,
    CalendarDays,
    Check,
    Clock3,
    Film,
    Loader2,
    RotateCcw,
    Share2,
    Sparkles,
    Star,
    Trophy,
    Users,
    X,
} from 'lucide-react';
import {
    HiOutlineCalendarDays,
    HiOutlineFilm,
    HiOutlinePencil,
    HiOutlineSparkles,
    HiStar,
} from 'react-icons/hi2';
import {
    Calendar2,
    Clock,
    MedalStar,
    Profile2User,
    Share,
    VideoPlay,
} from 'iconsax-react';
import {
    FilmReelIcon,
    PopcornIcon,
    SparkleIcon,
} from '@phosphor-icons/react';
import { toPng } from 'html-to-image';
import axios from 'axios';
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { TMDB_API_KEY } from '../config/env.ts';
import { db } from '../config/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { checkWatchlistProviderAlerts } from '../services/watchAlerts.ts';
import { getWatchRegion } from '../services/region.ts';

type MediaKind = 'movie' | 'tv';

type HistoryDoc = {
    docId: string;
    movieId: number;
    mediaType: MediaKind;
    title: string;
    posterPath: string;
    releaseYear: number;
    genres: string[];
    watchedDates: string[];
    notes: Record<string, string>;
};

type MediaMeta = {
    runtime: number;
    genres: string[];
    cast: string[];
    director: string;
    releaseYear: number;
};

type DiaryEvent = {
    id: string;
    doc: HistoryDoc;
    iso: string;
    date: Date;
    rewatchIndex: number;
};

const API_BASE = 'https://api.themoviedb.org/3';
const EASE_APPLE = [0.22, 1, 0.36, 1] as const;
const SPRING_TACTILE = { type: 'spring', stiffness: 460, damping: 32, mass: 0.75 } as const;
const SPRING_PILL = { type: 'spring', stiffness: 440, damping: 34 } as const;
const metaCache = new Map<string, MediaMeta>();

const toDate = (value: any): Date | null => {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value?.toDate === 'function') {
        const date = value.toDate();
        return Number.isNaN(date.getTime()) ? null : date;
    }
    if (typeof value?.seconds === 'number') {
        const date = new Date(value.seconds * 1000);
        return Number.isNaN(date.getTime()) ? null : date;
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

const normalizeDates = (values: any[], fallback?: any) => {
    const dates = (Array.isArray(values) ? values : [])
        .map(toDate)
        .filter((date): date is Date => Boolean(date))
        .map((date) => date.toISOString());
    const fallbackDate = toDate(fallback);
    if (fallbackDate && !dates.includes(fallbackDate.toISOString())) dates.push(fallbackDate.toISOString());
    return [...new Set(dates)].sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
};

const formatHours = (minutes: number) => {
    const total = Math.round(minutes);
    if (total < 60) return `${total}m`;
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    return `${hours}h${mins ? ` ${mins}m` : ''}`;
};

const topEntries = (counts: Map<string, number>, limit = 3) => [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));

const Diary: React.FC = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();
    const [historyDocs, setHistoryDocs] = useState<HistoryDoc[]>([]);
    const [meta, setMeta] = useState<Record<string, MediaMeta>>(() => Object.fromEntries(metaCache.entries()));
    const [loading, setLoading] = useState(true);
    const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
    const [editingId, setEditingId] = useState('');
    const [noteDraft, setNoteDraft] = useState('');
    const [savingNote, setSavingNote] = useState(false);
    const [noteError, setNoteError] = useState('');
    const [sharing, setSharing] = useState(false);
    const [toast, setToast] = useState('');
    const recapRef = useRef<HTMLDivElement>(null);

    const pageStyle: React.CSSProperties = {
        fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', sans-serif",
    };

    useEffect(() => {
        if (!user?.uid) {
            setHistoryDocs([]);
            setLoading(false);
            return;
        }
        setLoading(true);
        void checkWatchlistProviderAlerts(user.uid, getWatchRegion());
        return onSnapshot(collection(db, `users/${user.uid}/history`), (snapshot) => {
            const docs = snapshot.docs.map((entry) => {
                const data = entry.data();
                const mediaId = Number(data.movieId ?? data.mediaId ?? data.id ?? entry.id.split('-').pop()) || 0;
                const mediaType: MediaKind = data.mediaType === 'tv' || data.type === 'tv' || entry.id.startsWith('tv-') ? 'tv' : 'movie';
                const fallbackDate = data.watchedDate ?? data.timestamp ?? data.createdAt;
                const watchedDates = normalizeDates(data.watchedDates || [], fallbackDate);
                const rawNotes = data.diaryNotes && typeof data.diaryNotes === 'object' ? data.diaryNotes : {};
                const notes: Record<string, string> = {};
                Object.entries(rawNotes).forEach(([key, value]) => {
                    if (typeof value === 'string' && value.trim()) notes[key] = value;
                });
                if (typeof data.note === 'string' && data.note.trim() && watchedDates.length) {
                    notes[watchedDates[watchedDates.length - 1]] = data.note;
                }
                const releaseDate = String(data.releaseDate || data.first_air_date || '');
                const releaseYearValue = Number(releaseDate.slice(0, 4));
                return {
                    docId: entry.id,
                    movieId: mediaId,
                    mediaType,
                    title: String(data.title || data.name || 'Untitled'),
                    posterPath: String(data.posterPath || data.poster || ''),
                    releaseYear: Number.isFinite(releaseYearValue) ? releaseYearValue : 0,
                    genres: Array.isArray(data.genres) ? data.genres.filter((genre: unknown): genre is string => typeof genre === 'string' && Boolean(genre.trim())) : [],
                    watchedDates,
                    notes,
                } as HistoryDoc;
            }).filter((entry) => entry.movieId > 0 && entry.watchedDates.length > 0);
            setHistoryDocs(docs);
            setLoading(false);
        }, () => {
            setHistoryDocs([]);
            setLoading(false);
        });
    }, [user?.uid]);

    useEffect(() => {
        const pending = historyDocs.filter((entry) => {
            const key = `${entry.mediaType}-${entry.movieId}`;
            return !metaCache.has(key);
        });
        if (!pending.length) return;
        let cancelled = false;
        const unique = new Map<string, HistoryDoc>();
        pending.forEach((entry) => unique.set(`${entry.mediaType}-${entry.movieId}`, entry));
        const queue = [...unique.values()];
        const worker = async () => {
            while (queue.length) {
                const entry = queue.shift();
                if (!entry) break;
                const key = `${entry.mediaType}-${entry.movieId}`;
                try {
                    const response = await axios.get(`${API_BASE}/${entry.mediaType}/${entry.movieId}`, {
                        params: { api_key: TMDB_API_KEY, language: 'en-US', append_to_response: 'credits' },
                    });
                    const data = response.data || {};
                    const releaseDate = String(data.release_date || data.first_air_date || '');
                    const result: MediaMeta = {
                        runtime: entry.mediaType === 'movie'
                            ? Number(data.runtime) || 110
                            : Number(data.episode_run_time?.[0] || data.last_episode_to_air?.runtime) || 45,
                        genres: Array.isArray(data.genres) ? data.genres.map((genre: any) => String(genre.name || '')).filter(Boolean) : [],
                        cast: Array.isArray(data.credits?.cast) ? data.credits.cast.slice(0, 4).map((person: any) => String(person.name || '')).filter(Boolean) : [],
                        director: String(data.credits?.crew?.find((person: any) => person.job === 'Director')?.name || data.created_by?.[0]?.name || ''),
                        releaseYear: Number(releaseDate.slice(0, 4)) || 0,
                    };
                    metaCache.set(key, result);
                    if (!cancelled) setMeta((current) => ({ ...current, [key]: result }));
                } catch {
                    metaCache.set(key, { runtime: entry.mediaType === 'movie' ? 110 : 45, genres: entry.genres, cast: [], director: '', releaseYear: entry.releaseYear });
                }
            }
        };
        void Promise.all([worker(), worker(), worker()]);
        return () => { cancelled = true; };
    }, [historyDocs]);

    const events = useMemo<DiaryEvent[]>(() => historyDocs.flatMap((entry) => entry.watchedDates.map((iso, index) => ({
        id: `${entry.docId}|${iso}`,
        doc: entry,
        iso,
        date: toDate(iso) || new Date(iso),
        rewatchIndex: index,
    }))).sort((a, b) => b.date.getTime() - a.date.getTime()), [historyDocs]);

    const years = useMemo(() => {
        const set = new Set<number>();
        events.forEach((event) => set.add(event.date.getFullYear()));
        return [...set].sort((a, b) => b - a);
    }, [events]);

    useEffect(() => {
        if (!years.length) return;
        if (!years.includes(selectedYear)) setSelectedYear(years[0]);
    }, [years, selectedYear]);

    const yearEvents = useMemo(() => events.filter((event) => event.date.getFullYear() === selectedYear), [events, selectedYear]);

    const stats = useMemo(() => {
        let minutes = 0;
        const genreCounts = new Map<string, number>();
        const actorCounts = new Map<string, number>();
        const decadeCounts = new Map<string, number>();
        const directorCounts = new Map<string, number>();
        const monthCounts = new Map<number, number>();
        const uniqueDocs = new Set<string>();
        yearEvents.forEach((event) => {
            const key = `${event.doc.mediaType}-${event.doc.movieId}`;
            uniqueDocs.add(event.doc.docId);
            const details = meta[key];
            const runtime = details?.runtime || (event.doc.mediaType === 'movie' ? 110 : 45);
            minutes += runtime;
            (details?.genres?.length ? details.genres : event.doc.genres).forEach((genre) => genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1));
            (details?.cast || []).forEach((actor) => actorCounts.set(actor, (actorCounts.get(actor) || 0) + 1));
            const releaseYear = details?.releaseYear || event.doc.releaseYear;
            if (releaseYear > 1900) {
                const decade = `${Math.floor(releaseYear / 10) * 10}s`;
                decadeCounts.set(decade, (decadeCounts.get(decade) || 0) + 1);
            }
            if (details?.director) directorCounts.set(details.director, (directorCounts.get(details.director) || 0) + 1);
            monthCounts.set(event.date.getMonth(), (monthCounts.get(event.date.getMonth()) || 0) + 1);
        });
        const favoriteMonthEntry = [...monthCounts.entries()].sort((a, b) => b[1] - a[1])[0];
        return {
            minutes,
            hours: minutes / 60,
            titles: uniqueDocs.size,
            rewatches: yearEvents.length - uniqueDocs.size,
            genres: topEntries(genreCounts),
            actors: topEntries(actorCounts),
            decades: topEntries(decadeCounts),
            directors: topEntries(directorCounts),
            favoriteMonth: favoriteMonthEntry ? new Date(selectedYear, favoriteMonthEntry[0], 1).toLocaleDateString('en-US', { month: 'long' }) : '—',
        };
    }, [yearEvents, meta, selectedYear]);

    const uniqueDays = useMemo(() => new Set(yearEvents.map((event) => event.date.toDateString())).size, [yearEvents]);
    const recapVisible = stats.minutes > 0;

    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(''), 2600);
        return () => window.clearTimeout(timer);
    }, [toast]);

    const startNote = (event: DiaryEvent) => {
        setEditingId(event.id);
        setNoteDraft(event.doc.notes[event.iso] || '');
        setNoteError('');
    };

    const cancelNote = () => {
        setEditingId('');
        setNoteDraft('');
        setNoteError('');
    };

    const saveNote = async (event: DiaryEvent) => {
        if (!user?.uid || savingNote) return;
        setSavingNote(true);
        setNoteError('');
        try {
            const nextNotes = { ...event.doc.notes };
            const clean = noteDraft.trim();
            if (clean) nextNotes[event.iso] = clean;
            else delete nextNotes[event.iso];
            const latestIso = event.doc.watchedDates[event.doc.watchedDates.length - 1];
            await updateDoc(doc(db, `users/${user.uid}/history/${event.doc.docId}`), {
                diaryNotes: nextNotes,
                ...(event.iso === latestIso ? { note: clean } : {}),
            });
            setEditingId('');
            setNoteDraft('');
            setToast(clean ? 'Note saved to your diary.' : 'Note removed.');
        } catch {
            setNoteError('Could not save your note.');
        } finally {
            setSavingNote(false);
        }
    };

    const shareRecap = async () => {
        if (!recapRef.current || sharing) return;
        setSharing(true);
        try {
            const dataUrl = await toPng(recapRef.current, { cacheBust: true, pixelRatio: 2, backgroundColor: '#09090b' });
            const blob = await (await fetch(dataUrl)).blob();
            const file = new File([blob], `cinescape-${selectedYear}-year-in-film.png`, { type: 'image/png' });
            if (navigator.canShare?.({ files: [file] }) && navigator.share) {
                await navigator.share({ files: [file], title: `${selectedYear} Year in Film`, text: 'My Cinescape Year in Film' });
            } else {
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.href = url;
                anchor.download = file.name;
                anchor.click();
                URL.revokeObjectURL(url);
            }
            setToast('Year in Film card ready.');
        } catch {
            setToast('Could not create the share card.');
        } finally {
            setSharing(false);
        }
    };

    if (loading) {
        return (
            <main
                style={pageStyle}
                className="flex min-h-[85dvh] items-center justify-center bg-[#07080b] px-4 text-zinc-300 antialiased [WebkitTapHighlightColor:transparent]"
            >
                <div className="inline-flex items-center gap-3 rounded-full bg-white/[0.06] px-5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_16px_40px_rgba(0,0,0,0.45),0_0_0_1px_rgba(255,255,255,0.12)] backdrop-blur-3xl">
                    <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                    <span className="text-xs font-semibold tracking-tight">Loading your diary…</span>
                </div>
            </main>
        );
    }

    if (!user?.uid) {
        return (
            <main
                style={pageStyle}
                className="flex min-h-[85dvh] items-center justify-center bg-[#07080b] px-4 antialiased [WebkitTapHighlightColor:transparent]"
            >
                <div className="relative max-w-sm overflow-hidden rounded-[30px] bg-white/[0.045] p-8 text-center shadow-[0_24px_70px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.12)] backdrop-blur-3xl backdrop-saturate-[1.85]">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(251,191,36,0.28)]">
                        <HiOutlineCalendarDays className="h-6 w-6" />
                    </span>
                    <h1 className="mt-4 text-lg font-bold tracking-tight text-white">Sign in for your film diary</h1>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">Log rewatches, personal notes, and your Year in Film.</p>
                    <motion.button
                        type="button"
                        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                        transition={SPRING_TACTILE}
                        onClick={() => navigate('/login')}
                        className="mt-5 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-gradient-to-b from-rose-500 to-red-600 px-6 text-xs font-bold text-white shadow-[0_10px_28px_rgba(225,29,72,0.36),inset_0_1px_0_rgba(255,255,255,0.35)] transition hover:brightness-110"
                    >
                        Sign in
                    </motion.button>
                </div>
            </main>
        );
    }

    const monthLabel = (date: Date) => date.toLocaleDateString(undefined, { month: 'short' }).toUpperCase();
    const dayLabel = (date: Date) => date.toLocaleDateString(undefined, { day: '2-digit' });

    return (
        <main
            style={pageStyle}
            className="relative min-h-[100dvh] overflow-x-clip bg-[#07080b] px-4 pb-28 pt-28 text-white antialiased [WebkitTapHighlightColor:transparent] sm:px-6 sm:pt-32"
        >
            <div className="pointer-events-none absolute left-1/2 top-[-200px] h-[460px] w-[85vw] max-w-5xl -translate-x-1/2 rounded-full bg-amber-500/[0.08] blur-[130px]" />
            <div className="pointer-events-none absolute right-[-140px] top-[36%] h-80 w-80 rounded-full bg-rose-500/[0.055] blur-[120px]" />

            <div className="relative mx-auto max-w-6xl">
                <Link
                    to="/home"
                    className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/[0.07] px-3.5 text-[11px] font-semibold text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_8px_24px_rgba(0,0,0,0.38),0_0_0_1px_rgba(255,255,255,0.12)] backdrop-blur-2xl transition-colors duration-200 hover:bg-white/[0.13] hover:text-white active:scale-[0.97]"
                >
                    <ArrowLeft className="h-3.5 w-3.5" /> Home
                </Link>

                <motion.header
                    initial={reduceMotion ? undefined : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.42, ease: EASE_APPLE }}
                    className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
                >
                    <div>
                        <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.22em] text-amber-300/80">
                            <SparkleIcon size={14} weight="fill" /> Film Diary
                        </p>
                        <h1 className="mt-2.5 text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-4xl">
                            Your life in films
                        </h1>
                        <p className="mt-2 max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
                            Log rewatches and dates. Add a short note for each watch. See your Year in Film.
                        </p>
                    </div>
                    <motion.button
                        type="button"
                        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                        transition={SPRING_TACTILE}
                        onClick={() => void shareRecap()}
                        disabled={!recapVisible || sharing}
                        className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 self-start rounded-full bg-gradient-to-b from-white to-zinc-200 px-5 text-xs font-bold text-zinc-950 shadow-[0_12px_30px_rgba(255,255,255,0.14),inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(0,0,0,0.14)] transition-all duration-200 hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40 sm:self-auto"
                    >
                        {sharing ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                            <Share size={15} variant="Bold" color="currentColor" />
                        )}
                        Share Year in Film
                    </motion.button>
                </motion.header>

                {years.length > 0 && (
                    <div className="mt-6 flex items-center gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.05] text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl">
                            <Calendar2 size={15} variant="Bold" color="currentColor" />
                        </span>
                        <div className="inline-flex shrink-0 rounded-full bg-black/45 p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.55),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl">
                            {years.map((year) => {
                                const active = selectedYear === year;
                                return (
                                    <button
                                        key={year}
                                        type="button"
                                        onClick={() => setSelectedYear(year)}
                                        aria-pressed={active}
                                        className={`relative min-h-9 cursor-pointer rounded-full px-4 text-[11px] font-bold transition-colors duration-150 tabular-nums ${active ? 'text-zinc-950' : 'text-zinc-400 hover:text-white'
                                            }`}
                                    >
                                        {active && (
                                            <motion.span
                                                layoutId="diary-year-pill"
                                                transition={SPRING_PILL}
                                                className="absolute inset-0 rounded-full bg-white shadow-[0_4px_14px_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(0,0,0,0.12)]"
                                            />
                                        )}
                                        <span className="relative z-10">{year}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <motion.section
                    initial={reduceMotion ? undefined : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.05, ease: EASE_APPLE }}
                    className="relative mt-5 overflow-hidden rounded-[28px] bg-zinc-950/65 shadow-[0_24px_70px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.11)] backdrop-blur-3xl backdrop-saturate-[1.85]"
                >
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-10 top-0 z-10 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
                    />
                    <div className="grid grid-cols-2 gap-px bg-white/[0.08] sm:grid-cols-4">
                        {[
                            { label: 'Hours watched', value: stats.minutes ? formatHours(stats.minutes) : '—', icon: Clock, tint: 'text-sky-300', bg: 'bg-sky-400/15 ring-sky-300/25' },
                            { label: 'Titles logged', value: String(stats.titles), icon: VideoPlay, tint: 'text-rose-300', bg: 'bg-rose-400/15 ring-rose-300/25' },
                            { label: 'Rewatches', value: String(stats.rewatches), icon: RotateCcw, tint: 'text-violet-300', bg: 'bg-violet-400/15 ring-violet-300/25', lucide: true },
                            { label: 'Days watched', value: String(uniqueDays), icon: CalendarDays, tint: 'text-emerald-300', bg: 'bg-emerald-400/15 ring-emerald-300/25', lucide: true },
                        ].map((item) => (
                            <div key={item.label} className="bg-[#090a0e]/85 px-4 py-4 sm:px-5 sm:py-5">
                                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.14em] text-zinc-400">
                                    <span className={`flex h-6 w-6 items-center justify-center rounded-lg ring-1 ${item.bg} ${item.tint}`}>
                                        {item.lucide ? (
                                            <item.icon className="h-3.5 w-3.5" />
                                        ) : (
                                            <item.icon size={13} variant="Bold" color="currentColor" />
                                        )}
                                    </span>
                                    <span>{item.label}</span>
                                </div>
                                <p className="mt-2.5 text-2xl font-extrabold tracking-[-0.03em] text-white tabular-nums sm:text-[28px]">
                                    {item.value}
                                </p>
                            </div>
                        ))}
                    </div>
                    <div className="grid gap-3.5 p-4 sm:grid-cols-3 sm:p-5">
                        {[
                            { title: 'Top genres', icon: HiOutlineSparkles, entries: stats.genres, empty: 'Watch a few titles to see your genres.', lucide: true },
                            { title: 'Top actors', icon: Profile2User, entries: stats.actors, empty: 'Actors appear as your diary grows.' },
                            { title: 'Top decades', icon: HiStar, entries: stats.decades, empty: 'Decades appear from release years.', lucide: true },
                        ].map((block) => (
                            <div
                                key={block.title}
                                className="rounded-[22px] bg-white/[0.04] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.09)] backdrop-blur-2xl"
                            >
                                <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-zinc-400">
                                    {block.lucide ? (
                                        <block.icon className="h-3.5 w-3.5 text-amber-300" />
                                    ) : (
                                        <block.icon size={14} variant="Bold" color="#FBBF24" />
                                    )}
                                    {block.title}
                                </p>
                                {block.entries.length ? (
                                    <div className="mt-3 space-y-2">
                                        {block.entries.map((entry, index) => (
                                            <div key={entry.label} className="flex items-center justify-between gap-3 text-xs">
                                                <span className="flex min-w-0 items-center gap-2">
                                                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-[9.5px] font-bold text-zinc-400 tabular-nums">
                                                        {index + 1}
                                                    </span>
                                                    <span className="truncate font-semibold text-zinc-100">{entry.label}</span>
                                                </span>
                                                <span className="shrink-0 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold text-zinc-400 tabular-nums">
                                                    {entry.count}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">{block.empty}</p>
                                )}
                            </div>
                        ))}
                    </div>
                </motion.section>

                <section className="mt-7">
                    <div className="mb-3.5 flex items-end justify-between gap-3">
                        <div>
                            <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.2em] text-zinc-500">
                                <FilmReelIcon className="h-3.5 w-3.5 text-amber-300" weight="fill" /> Diary
                            </p>
                            <h2 className="mt-1 text-lg font-extrabold tracking-tight text-white tabular-nums">
                                Watch log · {selectedYear}
                            </h2>
                        </div>
                        <span className="rounded-full bg-white/[0.06] px-3 py-1.5 text-[10.5px] font-bold text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl tabular-nums">
                            {yearEvents.length} {yearEvents.length === 1 ? 'entry' : 'entries'}
                        </span>
                    </div>

                    {yearEvents.length === 0 ? (
                        <div className="rounded-[28px] bg-white/[0.045] p-10 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_18px_48px_rgba(0,0,0,0.4),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl">
                            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(251,191,36,0.28)]">
                                <PopcornIcon size={24} weight="duotone" />
                            </span>
                            <h3 className="mt-4 text-sm font-bold text-white">No diary entries for {selectedYear}</h3>
                            <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-zinc-400">
                                Mark a title as watched from any film or series page. Add a rewatch later to see it here again.
                            </p>
                            <Link
                                to="/search"
                                className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-white/[0.08] px-4.5 text-xs font-semibold text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.14)] backdrop-blur-2xl transition-colors duration-200 hover:bg-white/[0.14] hover:text-white active:scale-[0.97]"
                            >
                                Find something to watch
                            </Link>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            <AnimatePresence initial={false}>
                                {yearEvents.map((event, index) => {
                                    const key = `${event.doc.mediaType}-${event.doc.movieId}`;
                                    const details = meta[key];
                                    const note = event.doc.notes[event.iso] || '';
                                    const isEditing = editingId === event.id;
                                    return (
                                        <motion.article
                                            key={event.id}
                                            initial={reduceMotion ? undefined : { opacity: 0, y: 12 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={reduceMotion ? undefined : { opacity: 0, y: -8 }}
                                            transition={{ duration: 0.34, delay: Math.min(index * 0.025, 0.2), ease: EASE_APPLE }}
                                            className="group relative flex gap-3 rounded-[26px] bg-white/[0.045] p-3 shadow-[0_16px_42px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl transition-all duration-300 hover:bg-white/[0.07] hover:shadow-[0_22px_52px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.24),0_0_0_1px_rgba(255,255,255,0.18)] sm:gap-4 sm:p-4"
                                        >
                                            <div className="flex w-12 shrink-0 flex-col items-center justify-center self-start rounded-2xl bg-white/[0.05] py-2 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.09)] tabular-nums sm:w-14 sm:py-2.5">
                                                <span className="text-[9px] font-extrabold uppercase tracking-[.14em] text-amber-300">{monthLabel(event.date)}</span>
                                                <span className="mt-0.5 text-xl font-extrabold leading-none tracking-[-0.03em] text-white sm:text-2xl">{dayLabel(event.date)}</span>
                                                <span className="mt-1 text-[9px] font-semibold text-zinc-400">{event.date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                                            </div>

                                            <Link
                                                to={mediaRoutePath(event.doc.mediaType, event.doc.movieId)}
                                                className="relative h-[78px] w-[54px] shrink-0 overflow-hidden rounded-xl bg-zinc-900 shadow-[0_6px_18px_rgba(0,0,0,0.45),0_0_0_1px_rgba(255,255,255,0.12)] sm:h-[94px] sm:w-[64px]"
                                            >
                                                {event.doc.posterPath ? (
                                                    <img
                                                        src={event.doc.posterPath.startsWith('http') ? event.doc.posterPath : `https://image.tmdb.org/t/p/w185${event.doc.posterPath}`}
                                                        alt={event.doc.title}
                                                        loading="lazy"
                                                        decoding="async"
                                                        className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.05]"
                                                    />
                                                ) : (
                                                    <div className="flex h-full w-full items-center justify-center text-zinc-600">
                                                        <HiOutlineFilm className="h-4 w-4" />
                                                    </div>
                                                )}
                                                <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/15" />
                                            </Link>

                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                                    <Link
                                                        to={mediaRoutePath(event.doc.mediaType, event.doc.movieId)}
                                                        className="min-w-0 text-sm font-bold leading-snug tracking-[-0.01em] text-white transition-colors duration-200 group-hover:text-amber-100 sm:text-[15.5px]"
                                                    >
                                                        {event.doc.title}
                                                    </Link>
                                                    {event.rewatchIndex > 0 && (
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-400/15 px-2.5 py-0.5 text-[9.5px] font-bold text-violet-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_0_1px_rgba(196,181,253,0.3)] tabular-nums">
                                                            <RotateCcw className="h-2.5 w-2.5" /> Rewatch ×{event.rewatchIndex + 1}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] font-medium text-zinc-400 tabular-nums">
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2.5 py-0.5 font-semibold text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.09)]">
                                                        <HiStar size={10} className="text-[#FFD60A]" aria-hidden="true" />
                                                        {event.doc.mediaType === 'tv' ? 'Series' : 'Film'}
                                                    </span>
                                                    {(details?.releaseYear || event.doc.releaseYear) ? <span>{details?.releaseYear || event.doc.releaseYear}</span> : null}
                                                    {details?.runtime ? <span>· {formatHours(details.runtime)}</span> : null}
                                                    {(details?.genres?.length ? details.genres : event.doc.genres || []).slice(0, 2).map((genre) => (
                                                        <span key={genre} className="text-zinc-300">{genre}</span>
                                                    ))}
                                                </div>

                                                {isEditing ? (
                                                    <div className="mt-2.5">
                                                        <textarea
                                                            value={noteDraft}
                                                            onChange={(changeEvent) => setNoteDraft(changeEvent.target.value)}
                                                            maxLength={280}
                                                            rows={2}
                                                            autoFocus
                                                            placeholder="What did you think? Keep it short."
                                                            className="w-full resize-none rounded-2xl bg-black/45 px-3.5 py-2.5 text-base leading-relaxed text-white shadow-[inset_0_1px_2px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.14)] outline-none transition placeholder:text-zinc-500 focus:shadow-[inset_0_1px_2px_rgba(0,0,0,0.6),0_0_0_1px_rgba(251,191,36,0.45)] sm:text-xs"
                                                        />
                                                        {noteError && <p className="mt-1 text-[10px] font-medium text-rose-300">{noteError}</p>}
                                                        <div className="mt-2 flex items-center justify-between gap-2">
                                                            <span className="text-[10px] font-medium text-zinc-500 tabular-nums">{noteDraft.length}/280</span>
                                                            <div className="flex items-center gap-1.5">
                                                                <motion.button
                                                                    type="button"
                                                                    whileTap={reduceMotion ? undefined : { scale: 0.95 }}
                                                                    transition={SPRING_TACTILE}
                                                                    onClick={cancelNote}
                                                                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.06] px-3 text-[10.5px] font-semibold text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] transition hover:bg-white/[0.12] hover:text-white"
                                                                >
                                                                    <X className="h-3 w-3" /> Cancel
                                                                </motion.button>
                                                                <motion.button
                                                                    type="button"
                                                                    whileTap={reduceMotion ? undefined : { scale: 0.95 }}
                                                                    transition={SPRING_TACTILE}
                                                                    onClick={() => void saveNote(event)}
                                                                    disabled={savingNote}
                                                                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-white to-zinc-200 px-3.5 text-[10.5px] font-bold text-zinc-950 shadow-[0_6px_16px_rgba(255,255,255,0.14),inset_0_1px_0_rgba(255,255,255,0.9)] transition hover:brightness-105 disabled:opacity-40"
                                                                >
                                                                    {savingNote ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Save note
                                                                </motion.button>
                                                            </div>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <div className="mt-2.5">
                                                        {note ? (
                                                            <div className="flex items-start justify-between gap-2 rounded-2xl bg-black/35 px-3.5 py-2.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45),0_0_0_1px_rgba(255,255,255,0.08)]">
                                                                <p className="min-w-0 whitespace-pre-line text-[11.5px] leading-relaxed text-zinc-200">{note}</p>
                                                                <motion.button
                                                                    type="button"
                                                                    whileTap={reduceMotion ? undefined : { scale: 0.92 }}
                                                                    transition={SPRING_TACTILE}
                                                                    onClick={() => startNote(event)}
                                                                    aria-label="Edit note"
                                                                    className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/[0.1] hover:text-white"
                                                                >
                                                                    <HiOutlinePencil className="h-3.5 w-3.5" />
                                                                </motion.button>
                                                            </div>
                                                        ) : (
                                                            <motion.button
                                                                type="button"
                                                                whileTap={reduceMotion ? undefined : { scale: 0.95 }}
                                                                transition={SPRING_TACTILE}
                                                                onClick={() => startNote(event)}
                                                                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.06] px-3 text-[10.5px] font-semibold text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl transition-colors duration-150 hover:bg-white/[0.12] hover:text-white"
                                                            >
                                                                <HiOutlinePencil className="h-3 w-3" /> Add note
                                                            </motion.button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </motion.article>
                                    );
                                })}
                            </AnimatePresence>
                        </div>
                    )}
                </section>

                {stats.directors.length > 0 && (
                    <section className="mt-6 rounded-[26px] bg-white/[0.045] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_16px_42px_rgba(0,0,0,0.34),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl sm:p-5">
                        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-zinc-400">
                            <MedalStar size={14} variant="Bold" color="#FBBF24" /> Top directors in {selectedYear}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {stats.directors.map((entry) => (
                                <span
                                    key={entry.label}
                                    className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-3.5 py-1.5 text-[11px] font-semibold text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] tabular-nums"
                                >
                                    {entry.label}
                                    <span className="rounded-full bg-white/[0.08] px-1.5 py-0.5 text-[9.5px] font-bold text-zinc-400">{entry.count}</span>
                                </span>
                            ))}
                        </div>
                    </section>
                )}
            </div>

            {recapVisible && (
                <div className="pointer-events-none fixed -left-[9999px] -top-[9999px]">
                    <div
                        ref={recapRef}
                        className="relative flex min-h-[1350px] w-[1080px] flex-col overflow-hidden rounded-[48px] bg-[#08090c] p-8 text-white shadow-[0_40px_120px_rgba(0,0,0,0.65)] before:pointer-events-none before:absolute before:inset-0 before:rounded-[48px] before:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),inset_0_-1px_0_rgba(255,255,255,0.06)] sm:p-12 lg:p-20"
                    >
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_5%,rgba(244,63,94,0.38),transparent_32%),radial-gradient(circle_at_90%_28%,rgba(245,158,11,0.26),transparent_30%),radial-gradient(circle_at_45%_96%,rgba(139,92,246,0.22),transparent_30%),linear-gradient(155deg,#08090c_0%,#141018_50%,#08090c_100%)]" />

                        <div className="absolute inset-8 rounded-[40px] border border-white/[0.08] bg-white/[0.02] shadow-[inset_0_1px_1px_rgba(255,255,255,0.15),inset_0_-1px_1px_rgba(0,0,0,0.2)] backdrop-blur-[20px] backdrop-saturate-[180%]" />

                        <div className="relative z-10 flex flex-1 flex-col">
                            <header className="flex flex-wrap items-center justify-between gap-4">
                                <div>
                                    <p className="text-xl font-black uppercase tracking-[.28em] text-rose-300/90 sm:text-2xl">
                                        Cinescape
                                    </p>
                                    <p className="mt-1.5 text-base font-medium text-white/45 sm:text-lg">
                                        Year in Film
                                    </p>
                                </div>
                                <div className="rounded-full border border-white/[0.12] bg-white/[0.06] px-5 py-2 text-2xl font-black text-white/90 backdrop-blur-[12px] transition-transform duration-200 ease-out hover:scale-[1.04] sm:px-7 sm:py-3 sm:text-3xl">
                                    {selectedYear}
                                </div>
                            </header>

                            <div className="my-auto py-10 sm:py-14">
                                <p className="text-[clamp(4.5rem,12vw,7.5rem)] font-black leading-[0.9] tracking-[-0.06em] text-balance">
                                    {stats.hours >= 10 ? Math.round(stats.hours) : stats.hours.toFixed(1)}
                                </p>
                                <p className="mt-3 text-2xl font-bold text-white/50 sm:text-3xl">
                                    hours inside stories
                                </p>

                                <div className="mt-10 grid grid-cols-1 gap-4 sm:mt-14 sm:grid-cols-2 sm:gap-5">
                                    {[
                                        ['Top genre', stats.genres[0]?.label || 'Explorer'],
                                        ['Top actor', stats.actors[0]?.label || 'Ensemble'],
                                        ['Top decade', stats.decades[0]?.label || 'Timeless'],
                                        ['Favorite month', stats.favoriteMonth],
                                    ].map(([label, value]) => (
                                        <div
                                            key={label}
                                            className="group rounded-[28px] border border-white/[0.08] bg-white/[0.05] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-[16px] transition-all duration-200 ease-out hover:scale-[1.02] hover:bg-white/[0.08] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_12px_32px_rgba(0,0,0,0.35)] active:scale-[0.99] sm:rounded-[32px] sm:p-7"
                                        >
                                            <p className="text-base font-bold uppercase tracking-[.16em] text-white/40 sm:text-lg">
                                                {label}
                                            </p>
                                            <p className="mt-2.5 line-clamp-1 text-2xl font-black leading-tight text-white/90 sm:mt-3 sm:text-3xl">
                                                {value}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <footer className="flex flex-wrap items-end justify-between gap-6 border-t border-white/[0.08] pt-7 sm:pt-8">
                                <div>
                                    <p className="text-2xl font-black sm:text-3xl">
                                        {stats.titles} titles logged
                                    </p>
                                    <p className="mt-2 text-lg text-white/40 sm:text-xl">
                                        {stats.rewatches} rewatches · {uniqueDays} days watched
                                    </p>
                                </div>
                                <div className="flex items-center gap-3">
                                    <Film className="h-9 w-9 text-white/30" />
                                    <Sparkles className="h-11 w-11 text-amber-300/90 drop-shadow-[0_0_18px_rgba(252,211,77,0.45)]" />
                                </div>
                            </footer>
                        </div>
                    </div>
                </div>
            )}

            <AnimatePresence>
                {toast && (
                    <motion.div
                        initial={{ opacity: 0, y: 20, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 12, scale: 0.97 }}
                        transition={SPRING_PILL}
                        className="fixed bottom-6 left-1/2 z-[120] -translate-x-1/2 rounded-full bg-zinc-900/90 px-4.5 py-2.5 text-xs font-semibold text-white shadow-[0_18px_50px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.14)] backdrop-blur-3xl backdrop-saturate-[1.85]"
                        role="status"
                    >
                        {toast}
                    </motion.div>
                )}
            </AnimatePresence>
        </main>
    );
};

export default Diary;