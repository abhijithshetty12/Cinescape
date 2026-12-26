import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Heart, Loader2, Search, Sparkles, X } from 'lucide-react';
import { TMDB_API_KEY } from '../config/env.ts';
import { db } from '../config/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc } from 'firebase/firestore';

type MovieOption = {
    id: number;
    title: string;
    poster_path?: string | null;
    release_date?: string;
    vote_average?: number;
};

const API_BASE = 'https://api.themoviedb.org/3';
const ONBOARDING_KEY = 'cinescape:onboarding-dismissed';
const TARGET = 5;

const Onboarding: React.FC = () => {
    const { user } = useAuth();
    const [visible, setVisible] = useState(false);
    const [checkedUid, setCheckedUid] = useState('');
    const [queryText, setQueryText] = useState('');
    const [options, setOptions] = useState<MovieOption[]>([]);
    const [searching, setSearching] = useState(false);
    const [selected, setSelected] = useState<MovieOption[]>([]);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const requestRef = useRef(0);

    useEffect(() => {
        if (!user?.uid) {
            setVisible(false);
            setCheckedUid('');
            return;
        }
        if (checkedUid === user.uid) return;
        let active = true;
        const check = async () => {
            try {
                const snapshot = await getDoc(doc(db, 'users', user.uid));
                const data = snapshot.exists() ? snapshot.data() : null;
                if (!active) return;
                if (data?.onboardingComplete) {
                    setCheckedUid(user.uid);
                    return;
                }
                const [favSnapshot, historySnapshot] = await Promise.all([
                    getDocs(query(collection(db, `users/${user.uid}/favouriteMedia`), limit(1))),
                    getDocs(query(collection(db, `users/${user.uid}/history`), limit(1))),
                ]);
                if (!active) return;
                if (!favSnapshot.empty || !historySnapshot.empty) {
                    await setDoc(doc(db, 'users', user.uid), { onboardingComplete: true }, { merge: true }).catch(() => undefined);
                    setCheckedUid(user.uid);
                    return;
                }
                const dismissed = window.sessionStorage.getItem(`${ONBOARDING_KEY}:${user.uid}`);
                if (dismissed) {
                    setCheckedUid(user.uid);
                    return;
                }
                setVisible(true);
                setCheckedUid(user.uid);
            } catch {
                if (active) setCheckedUid(user.uid);
            }
        };
        void check();
        return () => { active = false; };
    }, [user?.uid, checkedUid]);

    useEffect(() => {
        if (!visible || queryText.trim().length < 2) {
            setOptions([]);
            setSearching(false);
            return;
        }
        const current = ++requestRef.current;
        setSearching(true);
        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(`${API_BASE}/search/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&query=${encodeURIComponent(queryText.trim())}&page=1`);
                const data = response.ok ? await response.json() : { results: [] };
                if (current !== requestRef.current) return;
                setOptions((data.results || []).slice(0, 8));
            } catch {
                if (current === requestRef.current) setOptions([]);
            } finally {
                if (current === requestRef.current) setSearching(false);
            }
        }, 240);
        return () => window.clearTimeout(timer);
    }, [queryText, visible]);

    const selectedIds = useMemo(() => new Set(selected.map((movie) => movie.id)), [selected]);

    if (!user?.uid) return null;

    const toggleMovie = (movie: MovieOption) => {
        setError('');
        setSelected((current) => {
            if (current.some((entry) => entry.id === movie.id)) return current.filter((entry) => entry.id !== movie.id);
            if (current.length >= TARGET) return current;
            return [...current, movie];
        });
    };

    const finish = async (skip: boolean) => {
        if (saving) return;
        setSaving(true);
        setError('');
        try {
            if (!skip) {
                const detailed = await Promise.all(selected.map(async (movie) => {
                    try {
                        const response = await fetch(`${API_BASE}/movie/${movie.id}?api_key=${TMDB_API_KEY}&language=en-US`);
                        const data = response.ok ? await response.json() : null;
                        const genres = Array.isArray(data?.genres)
                            ? data.genres.map((genre: any) => String(genre?.name || '')).filter(Boolean)
                            : [];
                        return { movie, genres };
                    } catch {
                        return { movie, genres: [] as string[] };
                    }
                }));
                await Promise.all(detailed.map(({ movie, genres }) => setDoc(doc(db, `users/${user.uid}/favouriteMedia/movie-${movie.id}`), {
                    movieId: movie.id,
                    mediaId: movie.id,
                    mediaType: 'movie',
                    title: movie.title,
                    posterPath: movie.poster_path || '',
                    releaseDate: movie.release_date || '',
                    genres,
                    vote_average: Number(movie.vote_average) || 0,
                    addedAt: serverTimestamp(),
                }, { merge: true })));
            }
            await setDoc(doc(db, 'users', user.uid), {
                onboardingComplete: true,
                onboardingFavourites: skip ? [] : selected.map((movie) => movie.id),
                onboardingCompletedAt: serverTimestamp(),
            }, { merge: true });
            setVisible(false);
        } catch {
            setError('Could not save your favourites. Try again.');
        } finally {
            setSaving(false);
        }
    };

    const dismiss = () => {
        try {
            window.sessionStorage.setItem(`${ONBOARDING_KEY}:${user.uid}`, '1');
        } catch {
        }
        setVisible(false);
        void setDoc(doc(db, 'users', user.uid), { onboardingComplete: true, onboardingFavourites: [] }, { merge: true }).catch(() => undefined);
    };

    return (
        <AnimatePresence>
            {visible && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 z-[160] flex items-end justify-center sm:items-center sm:p-6"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Pick your favourite films"
                >
                    <button type="button" aria-label="Close onboarding" onClick={dismiss} className="absolute inset-0 bg-black/75 backdrop-blur-md" />
                    <motion.div
                        initial={{ y: 50, opacity: 0, scale: 0.98 }}
                        animate={{ y: 0, opacity: 1, scale: 1 }}
                        exit={{ y: 30, opacity: 0, scale: 0.98 }}
                        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                        className="relative z-10 flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[32px] border border-white/[0.14] bg-zinc-950/88 shadow-[0_-20px_90px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.15)] backdrop-blur-3xl backdrop-saturate-150 sm:rounded-[32px]"
                    >
                        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-white/15 sm:hidden" />
                        <div className="flex items-start justify-between gap-3 px-5 pt-4 sm:px-6 sm:pt-6">
                            <div className="flex items-center gap-3">
                                <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.12] bg-gradient-to-br from-red-500/30 to-rose-500/10 text-rose-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                                    <Sparkles className="h-5 w-5" />
                                </span>
                                <div>
                                    <p className="text-[9px] font-black uppercase tracking-[.22em] text-zinc-500">Welcome to Cinescape</p>
                                    <h2 className="mt-0.5 text-lg font-bold tracking-tight text-white sm:text-xl">Pick 5 favourite films</h2>
                                </div>
                            </div>
                            <button type="button" onClick={dismiss} aria-label="Skip for now" className="flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-zinc-400 transition hover:text-white">
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4 sm:px-6">
                            <p className="text-xs leading-relaxed text-zinc-400">
                                These films warm up your Daily Picks from day one. You can change them later on your profile.
                            </p>

                            <div className="mt-4 flex flex-wrap gap-1.5">
                                {Array.from({ length: TARGET }).map((_, index) => (
                                    <span key={index} className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${index < selected.length ? 'bg-red-400' : 'bg-white/10'}`} />
                                ))}
                            </div>

                            <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-black/40 px-3.5">
                                <Search className="h-4 w-4 shrink-0 text-zinc-500" />
                                <input
                                    value={queryText}
                                    onChange={(event) => setQueryText(event.target.value)}
                                    placeholder="Search films to add"
                                    className="min-h-12 min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-600"
                                />
                            </div>

                            {selected.length > 0 && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {selected.map((movie) => (
                                        <button
                                            key={movie.id}
                                            type="button"
                                            onClick={() => toggleMovie(movie)}
                                            className="inline-flex items-center gap-1.5 rounded-full border border-red-400/25 bg-red-500/[0.12] px-3 py-1.5 text-[11px] font-semibold text-rose-100"
                                        >
                                            {movie.title}
                                            <X className="h-3 w-3" />
                                        </button>
                                    ))}
                                </div>
                            )}

                            <div className="mt-3 space-y-1">
                                {searching && (
                                    <div className="flex items-center justify-center gap-2 py-6 text-xs text-zinc-500">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        Searching films
                                    </div>
                                )}
                                {!searching && queryText.trim().length >= 2 && options.length === 0 && (
                                    <p className="py-6 text-center text-xs text-zinc-500">No films found. Try another title.</p>
                                )}
                                {!searching && options.map((movie) => {
                                    const active = selectedIds.has(movie.id);
                                    return (
                                        <button
                                            key={movie.id}
                                            type="button"
                                            onClick={() => toggleMovie(movie)}
                                            disabled={!active && selected.length >= TARGET}
                                            className={`flex w-full items-center gap-3 rounded-2xl border p-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${active ? 'border-white/20 bg-white/[0.08]' : 'border-transparent hover:border-white/[0.08] hover:bg-white/[0.045]'}`}
                                        >
                                            <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-900">
                                                {movie.poster_path ? (
                                                    <img src={`https://image.tmdb.org/t/p/w92${movie.poster_path}`} alt="" className="h-full w-full object-cover" loading="lazy" />
                                                ) : (
                                                    <div className="flex h-full w-full items-center justify-center text-zinc-700"><Heart className="h-4 w-4" /></div>
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-semibold text-white">{movie.title}</p>
                                                <p className="mt-0.5 text-[10px] font-medium text-zinc-500">{movie.release_date?.slice(0, 4) || 'TBA'}{movie.vote_average ? ` · ${movie.vote_average.toFixed(1)}` : ''}</p>
                                            </div>
                                            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${active ? 'border-white bg-white text-zinc-950' : 'border-white/15 text-transparent'}`}>
                                                <Check className="h-3.5 w-3.5 stroke-[3]" />
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="shrink-0 border-t border-white/[0.08] bg-black/30 px-5 py-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6">
                            {error && <p className="mb-2 text-xs font-medium text-rose-300">{error}</p>}
                            <div className="flex items-center gap-2">
                                <button type="button" onClick={() => void finish(true)} disabled={saving} className="min-h-11 rounded-2xl border border-white/[0.08] bg-white/[0.035] px-4 text-[11px] font-semibold text-zinc-400 transition hover:text-white disabled:opacity-40">
                                    Skip
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void finish(false)}
                                    disabled={saving || selected.length === 0}
                                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-red-500 to-red-600 px-4 text-xs font-bold text-white shadow-[0_8px_24px_rgba(239,68,68,0.25),inset_0_1px_0_rgba(255,255,255,0.25)] transition active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                    Save {selected.length ? `${selected.length} of ${TARGET}` : 'favourites'}
                                </button>
                            </div>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default Onboarding;
