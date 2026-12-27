import React, { useEffect, useMemo, useRef, useState } from 'react';
import { mediaRoutePath } from '../utils/routes.ts';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
    ArrowLeft,
    BarChart3,
    CalendarDays,
    Check,
    ChevronRight,
    Clapperboard,
    Film,
    Loader2,
    MessageCircle,
    Plus,
    Search,
    Send,
    Sparkles,
    Trophy,
    Tv,
    Users,
    X,
} from 'lucide-react';
import { HiCheck } from 'react-icons/hi2';
import { PopcornIcon } from '@phosphor-icons/react';
import {
    addDoc,
    collection,
    doc,
    limit,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    setDoc,
    updateDoc,
} from 'firebase/firestore';
import { TMDB_API_KEY } from '../config/env.ts';
import { db } from '../config/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';

type PollOption = { id: string; label: string };
type PollRecord = {
    id: string;
    question: string;
    options: PollOption[];
    createdBy: string;
    authorName: string;
    createdAt: any;
    votes: Record<string, string>;
};

type ClubPick = {
    id: string;
    title: string;
    mediaType: 'movie' | 'tv';
    movieId: number;
    posterPath: string;
    year: string;
    note: string;
    createdBy: string;
    authorName: string;
    createdAt: any;
};

type ClubComment = {
    id: string;
    authorUid: string;
    authorName: string;
    body: string;
    createdAt: any;
};

type PickCandidate = {
    id: number;
    mediaType: 'movie' | 'tv';
    title: string;
    posterPath: string;
    year: string;
};

const API_BASE = 'https://api.themoviedb.org/3';
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const weekKeyFor = (date: Date) => {
    const base = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = base.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    base.setDate(base.getDate() + diff);
    return `week-${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
};

const weekLabel = (key: string) => {
    const match = key.match(/^week-(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return 'This week';
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
    const end = new Date(date);
    end.setDate(date.getDate() + 6);
    return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
};

const relativeTime = (value: any) => {
    let time = 0;
    if (value?.toMillis) time = value.toMillis();
    else if (typeof value?.seconds === 'number') time = value.seconds * 1000;
    if (!time) return 'Just now';
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
};

const Community: React.FC = () => {
    const { user } = useAuth();
    const reduceMotion = useReducedMotion();
    const [polls, setPolls] = useState<PollRecord[]>([]);
    const [pollsLoading, setPollsLoading] = useState(true);
    const [clubPick, setClubPick] = useState<ClubPick | null>(null);
    const [clubLoading, setClubLoading] = useState(true);
    const [clubArchive, setClubArchive] = useState<ClubPick[]>([]);
    const [activeWeek, setActiveWeek] = useState(() => weekKeyFor(new Date()));
    const currentWeek = useMemo(() => weekKeyFor(new Date()), []);
    const [comments, setComments] = useState<ClubComment[]>([]);
    const [commentDraft, setCommentDraft] = useState('');
    const [sendingComment, setSendingComment] = useState(false);
    const [commentError, setCommentError] = useState('');

    const [showPollForm, setShowPollForm] = useState(false);
    const [pollQuestion, setPollQuestion] = useState('What should we watch tonight?');
    const [pollOptionTexts, setPollOptionTexts] = useState(['', '']);
    const [creatingPoll, setCreatingPoll] = useState(false);
    const [pollError, setPollError] = useState('');
    const [votingId, setVotingId] = useState('');

    const [pickQuery, setPickQuery] = useState('');
    const [pickResults, setPickResults] = useState<PickCandidate[]>([]);
    const [pickSearching, setPickSearching] = useState(false);
    const [selectedPick, setSelectedPick] = useState<PickCandidate | null>(null);
    const [pickNote, setPickNote] = useState('');
    const [creatingPick, setCreatingPick] = useState(false);
    const [pickError, setPickError] = useState('');
    const pickRequestRef = useRef(0);

    useEffect(() => {
        if (!user?.uid) {
            setPolls([]);
            setPollsLoading(false);
            return;
        }
        setPollsLoading(true);
        return onSnapshot(
            query(collection(db, 'communityPolls'), orderBy('createdAt', 'desc'), limit(20)),
            (snapshot) => {
                setPolls(snapshot.docs.map((entry) => {
                    const data = entry.data();
                    return {
                        id: entry.id,
                        question: String(data.question || ''),
                        options: Array.isArray(data.options)
                            ? data.options.filter((option: any) => option && typeof option.id === 'string' && typeof option.label === 'string')
                            : [],
                        createdBy: String(data.createdBy || ''),
                        authorName: String(data.authorName || 'Member'),
                        createdAt: data.createdAt,
                        votes: data.votes && typeof data.votes === 'object' ? data.votes : {},
                    };
                }));
                setPollsLoading(false);
            },
            () => {
                setPolls([]);
                setPollsLoading(false);
            },
        );
    }, [user?.uid]);

    useEffect(() => {
        if (!user?.uid) {
            setClubPick(null);
            setClubLoading(false);
            return;
        }
        setClubLoading(true);
        return onSnapshot(
            doc(db, 'clubPicks', activeWeek),
            (snapshot) => {
                if (!snapshot.exists()) {
                    setClubPick(null);
                } else {
                    const data = snapshot.data();
                    setClubPick({
                        id: snapshot.id,
                        title: String(data.title || 'Untitled'),
                        mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
                        movieId: Number(data.movieId) || 0,
                        posterPath: String(data.posterPath || ''),
                        year: String(data.year || ''),
                        note: String(data.note || ''),
                        createdBy: String(data.createdBy || ''),
                        authorName: String(data.authorName || 'Member'),
                        createdAt: data.createdAt,
                    });
                }
                setClubLoading(false);
            },
            () => {
                setClubPick(null);
                setClubLoading(false);
            },
        );
    }, [user?.uid, activeWeek]);

    useEffect(() => {
        if (!user?.uid) {
            setClubArchive([]);
            return;
        }
        return onSnapshot(
            query(collection(db, 'clubPicks'), orderBy('createdAt', 'desc'), limit(8)),
            (snapshot) => {
                setClubArchive(snapshot.docs.map((entry) => {
                    const data = entry.data();
                    return {
                        id: entry.id,
                        title: String(data.title || 'Untitled'),
                        mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
                        movieId: Number(data.movieId) || 0,
                        posterPath: String(data.posterPath || ''),
                        year: String(data.year || ''),
                        note: String(data.note || ''),
                        createdBy: String(data.createdBy || ''),
                        authorName: String(data.authorName || 'Member'),
                        createdAt: data.createdAt,
                    } as ClubPick;
                }));
            },
            () => setClubArchive([]),
        );
    }, [user?.uid]);

    useEffect(() => {
        if (!user?.uid || !clubPick) {
            setComments([]);
            return;
        }
        return onSnapshot(
            query(collection(db, `clubPicks/${activeWeek}/comments`), orderBy('createdAt', 'asc'), limit(50)),
            (snapshot) => {
                setComments(snapshot.docs.map((entry) => {
                    const data = entry.data();
                    return {
                        id: entry.id,
                        authorUid: String(data.authorUid || ''),
                        authorName: String(data.authorName || 'Member'),
                        body: String(data.body || ''),
                        createdAt: data.createdAt,
                    };
                }));
            },
            () => setComments([]),
        );
    }, [user?.uid, clubPick, activeWeek]);

    useEffect(() => {
        if (pickQuery.trim().length < 2) {
            setPickResults([]);
            setPickSearching(false);
            return;
        }
        const current = ++pickRequestRef.current;
        setPickSearching(true);
        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(`${API_BASE}/search/multi?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&query=${encodeURIComponent(pickQuery.trim())}&page=1`);
                const data = response.ok ? await response.json() : { results: [] };
                if (current !== pickRequestRef.current) return;
                const results: PickCandidate[] = (data.results || [])
                    .filter((item: any) => item.media_type === 'movie' || item.media_type === 'tv')
                    .slice(0, 8)
                    .map((item: any) => ({
                        id: Number(item.id),
                        mediaType: item.media_type,
                        title: item.title || item.name || 'Untitled',
                        posterPath: item.poster_path || '',
                        year: String(item.release_date || item.first_air_date || '').slice(0, 4),
                    }));
                setPickResults(results);
            } catch {
                if (current === pickRequestRef.current) setPickResults([]);
            } finally {
                if (current === pickRequestRef.current) setPickSearching(false);
            }
        }, 260);
        return () => window.clearTimeout(timer);
    }, [pickQuery]);

    if (!user?.uid) {
        return (
            <main className="flex min-h-[80dvh] items-center justify-center bg-[#07080b] px-4">
                <div className="max-w-sm rounded-[28px] border border-white/[0.08] bg-white/[0.03] p-8 text-center backdrop-blur-2xl">
                    <Users className="mx-auto h-6 w-6 text-zinc-500" />
                    <h1 className="mt-3 text-lg font-bold text-white">Join the community</h1>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-500">Vote in watch polls and join the weekly film club.</p>
                    <Link to="/login" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-gradient-to-b from-red-500 to-red-600 px-5 text-xs font-bold text-white">
                        Sign in
                    </Link>
                </div>
            </main>
        );
    }

    const voteOnPoll = async (poll: PollRecord, optionId: string) => {
        if (!user?.uid || votingId) return;
        setVotingId(poll.id);
        try {
            await updateDoc(doc(db, 'communityPolls', poll.id), { [`votes.${user.uid}`]: optionId });
        } catch {
        } finally {
            setVotingId('');
        }
    };

    const createPoll = async (event: React.FormEvent) => {
        event.preventDefault();
        const question = pollQuestion.trim();
        const options = pollOptionTexts.map((label, index) => ({ id: `opt-${index + 1}`, label: label.trim() })).filter((option) => option.label);
        if (!question || options.length < 2) {
            setPollError('Add a question and at least two choices.');
            return;
        }
        setCreatingPoll(true);
        setPollError('');
        try {
            await addDoc(collection(db, 'communityPolls'), {
                question: question.slice(0, 140),
                options: options.slice(0, 5),
                createdBy: user.uid,
                authorName: String(user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 80),
                createdAt: serverTimestamp(),
                votes: {},
            });
            setPollQuestion('What should we watch tonight?');
            setPollOptionTexts(['', '']);
            setShowPollForm(false);
        } catch {
            setPollError('Could not create the poll. Try again.');
        } finally {
            setCreatingPoll(false);
        }
    };

    const createClubPick = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!selectedPick || creatingPick) return;
        if (activeWeek !== currentWeek) return;
        setCreatingPick(true);
        setPickError('');
        try {
            await setDoc(doc(db, 'clubPicks', currentWeek), {
                title: selectedPick.title.slice(0, 200),
                mediaType: selectedPick.mediaType,
                movieId: selectedPick.id,
                posterPath: selectedPick.posterPath.slice(0, 300),
                year: selectedPick.year.slice(0, 8),
                note: pickNote.trim().slice(0, 300),
                createdBy: user.uid,
                authorName: String(user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 80),
                createdAt: serverTimestamp(),
            });
            setSelectedPick(null);
            setPickQuery('');
            setPickResults([]);
            setPickNote('');
        } catch {
            setPickError('Could not start this week’s pick.');
        } finally {
            setCreatingPick(false);
        }
    };

    const submitComment = async (event: React.FormEvent) => {
        event.preventDefault();
        const clean = commentDraft.trim();
        if (!clean || sendingComment || !clubPick) return;
        setSendingComment(true);
        setCommentError('');
        try {
            await addDoc(collection(db, `clubPicks/${activeWeek}/comments`), {
                authorUid: user.uid,
                authorName: String(user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 80),
                body: clean.slice(0, 500),
                createdAt: serverTimestamp(),
            });
            setCommentDraft('');
        } catch {
            setCommentError('Could not post your comment.');
        } finally {
            setSendingComment(false);
        }
    };

    return (
        <main className="relative min-h-[100dvh] overflow-x-clip bg-[#07080b] px-4 pb-28 pt-28 text-white sm:px-6 sm:pt-32">
            <div className="pointer-events-none absolute left-1/2 top-[-190px] h-[430px] w-[85vw] max-w-5xl -translate-x-1/2 rounded-full bg-violet-500/[0.08] blur-[130px]" />
            <div className="pointer-events-none absolute right-[-120px] top-[42%] h-80 w-80 rounded-full bg-rose-500/[0.045] blur-[120px]" />

            <div className="relative mx-auto max-w-6xl">
                <Link to="/home" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 text-[11px] font-semibold text-zinc-300 backdrop-blur-2xl transition hover:bg-white/[0.09] hover:text-white">
                    <ArrowLeft className="h-3.5 w-3.5" /> Home
                </Link>

                <motion.header
                    initial={reduceMotion ? undefined : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.42, ease: EASE_OUT }}
                    className="mt-4"
                >
                    <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.22em] text-violet-300/80">
                        <Users className="h-3.5 w-3.5" /> Community
                    </p>
                    <h1 className="mt-1.5 text-3xl font-bold tracking-[-0.035em] text-white sm:text-4xl">Watch together</h1>
                    <p className="mt-2 max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
                        Vote in group watchlist polls and join the weekly club pick. Share one film, then talk about it.
                    </p>
                </motion.header>

                <div className="mt-7 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
                    <section>
                        <div className="mb-3 flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-[.2em] text-zinc-600">Group watchlists</p>
                                <h2 className="mt-1 flex items-center gap-2 text-lg font-bold tracking-tight text-white">
                                    <BarChart3 className="h-4 w-4 text-violet-300" /> Watch polls
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowPollForm((value) => !value)}
                                aria-expanded={showPollForm}
                                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.06] px-3.5 text-[11px] font-semibold text-zinc-200 transition hover:bg-white/[0.11] active:scale-[0.97]"
                            >
                                {showPollForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                                {showPollForm ? 'Close' : 'New poll'}
                            </button>
                        </div>

                        <AnimatePresence initial={false}>
                            {showPollForm && (
                                <motion.form
                                    onSubmit={(event) => void createPoll(event)}
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                                    className="mb-4 overflow-hidden"
                                >
                                    <div className="space-y-3 rounded-[24px] border border-white/[0.09] bg-white/[0.035] p-4 backdrop-blur-2xl">
                                        <div>
                                            <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[.14em] text-zinc-500">Question</label>
                                            <input
                                                value={pollQuestion}
                                                onChange={(event) => setPollQuestion(event.target.value)}
                                                maxLength={140}
                                                className="min-h-11 w-full rounded-2xl border border-white/[0.1] bg-black/35 px-3.5 text-sm text-white outline-none transition placeholder:text-zinc-600 focus:border-white/25"
                                                placeholder="What should we watch tonight?"
                                            />
                                        </div>
                                        <div>
                                            <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[.14em] text-zinc-500">Choices</label>
                                            <div className="space-y-2">
                                                {pollOptionTexts.map((text, index) => (
                                                    <div key={index} className="flex items-center gap-2">
                                                        <input
                                                            value={text}
                                                            onChange={(event) => setPollOptionTexts((current) => current.map((value, position) => position === index ? event.target.value : value))}
                                                            maxLength={60}
                                                            placeholder={`Title or option ${index + 1}`}
                                                            className="min-h-11 min-w-0 flex-1 rounded-2xl border border-white/[0.1] bg-black/35 px-3.5 text-xs text-white outline-none transition placeholder:text-zinc-600 focus:border-white/25"
                                                        />
                                                        {pollOptionTexts.length > 2 && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setPollOptionTexts((current) => current.filter((_, position) => position !== index))}
                                                                aria-label={`Remove option ${index + 1}`}
                                                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-zinc-500 transition hover:text-white"
                                                            >
                                                                <X className="h-3.5 w-3.5" />
                                                            </button>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                            {pollOptionTexts.length < 5 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setPollOptionTexts((current) => [...current, ''])}
                                                    className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-3 text-[10px] font-semibold text-zinc-400 transition hover:text-white"
                                                >
                                                    <Plus className="h-3 w-3" /> Add choice
                                                </button>
                                            )}
                                        </div>
                                        {pollError && <p className="text-[11px] font-medium text-rose-300">{pollError}</p>}
                                        <button
                                            type="submit"
                                            disabled={creatingPoll}
                                            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-violet-400 to-violet-600 text-xs font-bold text-white shadow-[0_10px_28px_rgba(139,92,246,0.25),inset_0_1px_0_rgba(255,255,255,0.22)] transition active:scale-[0.985] disabled:opacity-50"
                                        >
                                            {creatingPoll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                                            Publish poll
                                        </button>
                                    </div>
                                </motion.form>
                            )}
                        </AnimatePresence>

                        {pollsLoading ? (
                            <div className="space-y-3">
                                {Array.from({ length: 2 }).map((_, index) => <div key={index} className="media-skeleton h-40 rounded-[24px]" />)}
                            </div>
                        ) : polls.length === 0 ? (
                            <div className="rounded-[26px] border border-white/[0.08] bg-white/[0.025] p-8 text-center backdrop-blur-2xl">
                                <BarChart3 className="mx-auto h-6 w-6 text-zinc-600" />
                                <h3 className="mt-3 text-sm font-bold text-white">No polls yet</h3>
                                <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-zinc-500">
                                    Start a group watchlist poll and let friends pick tonight’s film.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {polls.map((poll, index) => {
                                    const voteEntries = Object.values(poll.votes);
                                    const totalVotes = voteEntries.length;
                                    const myVote = poll.votes[user.uid];
                                    return (
                                        <motion.article
                                            key={poll.id}
                                            initial={reduceMotion ? undefined : { opacity: 0, y: 14 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ duration: 0.38, delay: Math.min(index * 0.04, 0.2), ease: EASE_OUT }}
                                            className="rounded-[26px] border border-white/[0.09] bg-white/[0.035] p-4 shadow-[0_16px_45px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-3xl sm:p-5"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <h3 className="break-words text-sm font-bold leading-snug tracking-[-0.01em] text-white sm:text-base">{poll.question}</h3>
                                                    <p className="mt-1 text-[10px] font-semibold text-zinc-500">by {poll.authorName} · {relativeTime(poll.createdAt)}</p>
                                                </div>
                                                <span className="shrink-0 rounded-full border border-white/[0.08] bg-black/25 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] text-zinc-400">
                                                    {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'}
                                                </span>
                                            </div>
                                            <div className="mt-4 space-y-2">
                                                {poll.options.map((option) => {
                                                    const count = voteEntries.filter((choice) => choice === option.id).length;
                                                    const percent = totalVotes ? Math.round((count / totalVotes) * 100) : 0;
                                                    const chosen = myVote === option.id;
                                                    return (
                                                        <button
                                                            key={option.id}
                                                            type="button"
                                                            onClick={() => void voteOnPoll(poll, option.id)}
                                                            disabled={votingId === poll.id}
                                                            aria-pressed={chosen}
                                                            className={`relative flex min-h-12 w-full items-center justify-between gap-3 overflow-hidden rounded-2xl border px-3.5 text-left transition active:scale-[0.99] disabled:opacity-60 ${chosen ? 'border-violet-300/35 bg-violet-400/[0.12]' : 'border-white/[0.08] bg-black/25 hover:border-white/20 hover:bg-white/[0.045]'}`}
                                                        >
                                                            <span
                                                                className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-500 ease-out ${chosen ? 'bg-violet-400/[0.16]' : 'bg-white/[0.055]'}`}
                                                                style={{ width: `${percent}%` }}
                                                            />
                                                            <span className="relative z-10 flex min-w-0 items-center gap-2 text-xs font-semibold text-zinc-100">
                                                                {chosen ? <HiCheck className="h-4 w-4 shrink-0 text-violet-200" /> : <span className="h-4 w-4 shrink-0 rounded-full border border-white/15" />}
                                                                <span className="truncate">{option.label}</span>
                                                            </span>
                                                            <span className="relative z-10 shrink-0 text-[10px] font-bold text-zinc-400">{percent}% · {count}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </motion.article>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    <section>
                        <div className="mb-3">
                            <p className="text-[10px] font-black uppercase tracking-[.2em] text-zinc-600">Weekly club pick</p>
                            <h2 className="mt-1 flex items-center gap-2 text-lg font-bold tracking-tight text-white">
                                <Trophy className="h-4 w-4 text-amber-300" /> Watch the same film together
                            </h2>
                        </div>

                        {clubArchive.length > 0 && (
                            <div className="mb-3 flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                {clubArchive.map((pick) => {
                                    const active = pick.id === activeWeek;
                                    return (
                                        <button
                                            key={pick.id}
                                            type="button"
                                            onClick={() => setActiveWeek(pick.id)}
                                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-semibold transition ${active ? 'border-white/25 bg-white/[0.12] text-white' : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-white'}`}
                                        >
                                            <CalendarDays className="h-3 w-3" />
                                            {pick.id === currentWeek ? 'This week' : weekLabel(pick.id)}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {clubLoading ? (
                            <div className="media-skeleton h-[360px] rounded-[28px]" />
                        ) : clubPick ? (
                            <motion.article
                                initial={reduceMotion ? undefined : { opacity: 0, y: 14 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.4, ease: EASE_OUT }}
                                className="overflow-hidden rounded-[28px] border border-white/[0.09] bg-white/[0.035] shadow-[0_20px_55px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-3xl"
                            >
                                <div className="relative overflow-hidden p-4 sm:p-5">
                                    <div className="absolute inset-0 opacity-30">
                                        {clubPick.posterPath && (
                                            <img src={clubPick.posterPath.startsWith('http') ? clubPick.posterPath : `https://image.tmdb.org/t/p/w780${clubPick.posterPath}`} alt="" className="h-full w-full object-cover blur-2xl" />
                                        )}
                                        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0b10] via-[#0a0b10]/70 to-[#0a0b10]/40" />
                                    </div>
                                    <div className="relative z-10 flex gap-4">
                                        <Link to={mediaRoutePath(clubPick.mediaType, clubPick.movieId)} className="relative h-[150px] w-[100px] shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-zinc-900 shadow-[0_16px_36px_rgba(0,0,0,0.5)] sm:h-[172px] sm:w-[116px]">
                                            {clubPick.posterPath ? (
                                                <img src={clubPick.posterPath.startsWith('http') ? clubPick.posterPath : `https://image.tmdb.org/t/p/w342${clubPick.posterPath}`} alt={clubPick.title} className="h-full w-full object-cover" />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center text-zinc-700"><Film className="h-6 w-6" /></div>
                                            )}
                                        </Link>
                                        <div className="min-w-0 flex-1 py-1">
                                            <p className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[.18em] text-amber-300/90">
                                                <PopcornIcon size={13} weight="fill" /> Club Pick · {activeWeek === currentWeek ? 'This week' : weekLabel(activeWeek)}
                                            </p>
                                            <h3 className="mt-1.5 break-words text-xl font-bold leading-tight tracking-[-0.025em] text-white sm:text-2xl">{clubPick.title}</h3>
                                            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                                                {clubPick.mediaType === 'tv' ? <Tv className="h-3 w-3 text-cyan-300" /> : <Clapperboard className="h-3 w-3 text-rose-300" />}
                                                {clubPick.mediaType === 'tv' ? 'Series' : 'Film'}{clubPick.year ? ` · ${clubPick.year}` : ''}
                                            </p>
                                            {clubPick.note && <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-zinc-300">{clubPick.note}</p>}
                                            <p className="mt-2 text-[10px] font-semibold text-zinc-500">Picked by {clubPick.authorName}</p>
                                            <Link to={mediaRoutePath(clubPick.mediaType, clubPick.movieId)} className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.09] px-3.5 text-[11px] font-semibold text-white backdrop-blur-xl transition hover:bg-white/[0.16] active:scale-[0.97]">
                                                Open title <ChevronRight className="h-3.5 w-3.5" />
                                            </Link>
                                        </div>
                                    </div>
                                </div>

                                <div className="border-t border-white/[0.07] p-4 sm:p-5">
                                    <div className="mb-3 flex items-center gap-2 text-[11px] font-bold text-zinc-300">
                                        <MessageCircle className="h-3.5 w-3.5 text-zinc-500" /> Comment thread
                                        <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[9px] text-zinc-500">{comments.length}</span>
                                    </div>
                                    {comments.length > 0 ? (
                                        <div className="max-h-[280px] space-y-2.5 overflow-y-auto pr-1">
                                            {comments.map((comment) => (
                                                <div key={comment.id} className="rounded-2xl border border-white/[0.06] bg-black/25 px-3.5 py-2.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="truncate text-[11px] font-bold text-zinc-200">{comment.authorName}</span>
                                                        <span className="shrink-0 text-[9px] font-medium text-zinc-600">{relativeTime(comment.createdAt)}</span>
                                                    </div>
                                                    <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-zinc-400">{comment.body}</p>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="rounded-2xl border border-dashed border-white/[0.08] px-4 py-5 text-center text-[11px] text-zinc-500">
                                            No comments yet. Start the discussion after you watch.
                                        </p>
                                    )}
                                    <form onSubmit={(event) => void submitComment(event)} className="mt-3 flex items-center gap-2">
                                        <input
                                            value={commentDraft}
                                            onChange={(event) => setCommentDraft(event.target.value)}
                                            maxLength={500}
                                            placeholder="Share your thoughts (spoilery bits welcome after the watch)"
                                            aria-label="Add a club comment"
                                            className="min-h-11 min-w-0 flex-1 rounded-2xl border border-white/[0.1] bg-black/35 px-3.5 text-xs text-white outline-none transition placeholder:text-zinc-600 focus:border-white/25"
                                        />
                                        <button
                                            type="submit"
                                            disabled={!commentDraft.trim() || sendingComment}
                                            aria-label="Post comment"
                                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-white to-zinc-200 text-zinc-950 transition active:scale-95 disabled:opacity-40"
                                        >
                                            {sendingComment ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                        </button>
                                    </form>
                                    {commentError && <p className="mt-1.5 text-[10px] font-medium text-rose-300">{commentError}</p>}
                                </div>
                            </motion.article>
                        ) : activeWeek !== currentWeek ? (
                            <div className="rounded-[26px] border border-white/[0.08] bg-white/[0.025] p-8 text-center backdrop-blur-2xl">
                                <CalendarDays className="mx-auto h-6 w-6 text-zinc-600" />
                                <h3 className="mt-3 text-sm font-bold text-white">No pick saved for this week</h3>
                                <button type="button" onClick={() => setActiveWeek(currentWeek)} className="mt-4 inline-flex min-h-10 items-center rounded-full border border-white/[0.1] bg-white/[0.06] px-4 text-[11px] font-semibold text-zinc-200">
                                    Go to this week
                                </button>
                            </div>
                        ) : (
                            <form onSubmit={(event) => void createClubPick(event)} className="rounded-[28px] border border-white/[0.09] bg-white/[0.035] p-4 shadow-[0_20px_55px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.09)] backdrop-blur-3xl sm:p-5">
                                <div className="flex items-center gap-3">
                                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/[0.1] bg-amber-400/10 text-amber-200">
                                        <PopcornIcon size={20} weight="duotone" />
                                    </span>
                                    <div>
                                        <h3 className="text-sm font-bold text-white">Start this week’s pick</h3>
                                        <p className="mt-0.5 text-[11px] text-zinc-500">{weekLabel(currentWeek)} · Choose one title for everyone.</p>
                                    </div>
                                </div>
                                <div className="relative mt-4 flex items-center gap-2.5 rounded-2xl border border-white/[0.1] bg-black/35 px-3.5 focus-within:border-white/25">
                                    <Search className="h-4 w-4 shrink-0 text-zinc-500" />
                                    <input
                                        value={pickQuery}
                                        onChange={(event) => setPickQuery(event.target.value)}
                                        placeholder="Search a film or series"
                                        className="min-h-12 min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-zinc-600"
                                    />
                                    {pickQuery && (
                                        <button type="button" onClick={() => setPickQuery('')} aria-label="Clear title search" className="text-zinc-500 hover:text-white"><X className="h-4 w-4" /></button>
                                    )}
                                </div>

                                {pickSearching && <div className="mt-3 flex items-center gap-2 text-[11px] text-zinc-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching</div>}
                                {!pickSearching && pickResults.length > 0 && (
                                    <div className="mt-3 max-h-[240px] space-y-1 overflow-y-auto">
                                        {pickResults.map((candidate) => {
                                            const active = selectedPick?.id === candidate.id && selectedPick.mediaType === candidate.mediaType;
                                            return (
                                                <button
                                                    key={`${candidate.mediaType}-${candidate.id}`}
                                                    type="button"
                                                    onClick={() => setSelectedPick(candidate)}
                                                    className={`flex w-full items-center gap-3 rounded-2xl border p-2 text-left transition ${active ? 'border-amber-300/30 bg-amber-300/[0.1]' : 'border-transparent hover:border-white/[0.08] hover:bg-white/[0.045]'}`}
                                                >
                                                    <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-900">
                                                        {candidate.posterPath ? (
                                                            <img src={`https://image.tmdb.org/t/p/w92${candidate.posterPath}`} alt="" className="h-full w-full object-cover" loading="lazy" />
                                                        ) : (
                                                            <div className="flex h-full w-full items-center justify-center text-zinc-700"><Film className="h-4 w-4" /></div>
                                                        )}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <p className="truncate text-xs font-semibold text-white">{candidate.title}</p>
                                                        <p className="mt-0.5 text-[10px] text-zinc-500">{candidate.mediaType === 'tv' ? 'Series' : 'Film'} · {candidate.year || 'TBA'}</p>
                                                    </div>
                                                    {active && <Check className="h-4 w-4 shrink-0 text-amber-200" />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}

                                {selectedPick && (
                                    <div className="mt-3 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-3">
                                        <p className="text-[10px] font-bold uppercase tracking-[.14em] text-amber-200/80">Selected pick</p>
                                        <p className="mt-1 text-sm font-bold text-white">{selectedPick.title}</p>
                                    </div>
                                )}

                                <textarea
                                    value={pickNote}
                                    onChange={(event) => setPickNote(event.target.value)}
                                    maxLength={300}
                                    rows={2}
                                    placeholder="Why this pick? Optional note for the club."
                                    className="mt-3 w-full resize-none rounded-2xl border border-white/[0.1] bg-black/35 px-3.5 py-2.5 text-xs leading-relaxed text-white outline-none transition placeholder:text-zinc-600 focus:border-white/25"
                                />
                                {pickError && <p className="mt-2 text-[11px] font-medium text-rose-300">{pickError}</p>}
                                <button
                                    type="submit"
                                    disabled={!selectedPick || creatingPick}
                                    className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 text-xs font-bold text-zinc-950 shadow-[0_10px_28px_rgba(245,158,11,0.22),inset_0_1px_0_rgba(255,255,255,0.3)] transition active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    {creatingPick ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                                    Start club pick
                                </button>
                            </form>
                        )}
                    </section>
                </div>
            </div>
        </main>
    );
};

export default Community;
