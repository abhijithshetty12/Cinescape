import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronRight,
  Clapperboard,
  Eye,
  EyeOff,
  Film,
  Globe2,
  Heart,
  ListChecks,
  LockKeyhole,
  MapPin,
  Search,
  SlidersHorizontal,
  Star,
  UserCheck,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext.tsx';
import { db } from '../config/firebase.ts';
import { TMDB_API_KEY } from '../config/env.ts';
import { setMemberProfileVisibility } from '../services/socialService.ts';
import UserAvatar, { getGoogleName, getGooglePhoto, type AvatarMode } from '../components/UserAvatar.tsx';
import {
  COUNTRY_OPTIONS,
  countryFlagUrl,
  countryOption,
  getWatchRegion,
  setWatchRegion,
} from '../services/region.ts';

type ProfileVisibility = 'public' | 'private';

interface MemberSnapshot {
  displayName: string;
  username: string;
  joinedYear: string;
  photoUrl: string | null;
  avatarMode: AvatarMode;
}

interface BackdropFrame {
  id: string;
  backdropPath: string;
}

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const SEEN_BACKDROPS_KEY = 'cinescape:settings:seen-backdrops';
const MAX_SEEN_HISTORY = 90;
const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/original';
const ICON_TILE =
  'border border-white/10 bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-900 shadow-[0_8px_20px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)]';
const ICON_TILE_PUBLIC =
  'border border-emerald-400/40 bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-[0_8px_20px_rgba(16,185,129,0.3),inset_0_1px_0_rgba(255,255,255,0.25)]';
const ICON_TILE_PRIVATE =
  'border border-amber-400/40 bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-[0_8px_20px_rgba(245,158,11,0.3),inset_0_1px_0_rgba(255,255,255,0.25)]';

const PROFILE_ITEMS = [
  {
    icon: UserCheck,
    title: 'Member search & discovery',
    detail: 'Findable by display name or @username',
    hover: 'group-hover:text-sky-400',
  },
  {
    icon: Star,
    title: 'Top Five & ratings',
    detail: 'Signature picks, scores, and reviews',
    hover: 'group-hover:text-amber-400',
  },
  {
    icon: ListChecks,
    title: 'Watchlists & collections',
    detail: 'Public lists and curated lineups',
    hover: 'group-hover:text-violet-400',
  },
  {
    icon: Heart,
    title: 'Watch history & taste match',
    detail: 'Recent logs and compatibility scores',
    hover: 'group-hover:text-rose-400',
  },
];

const QUICK_ROUTES = [
  {
    to: '/profile',
    icon: Film,
    hover: 'group-hover:text-rose-400',
    title: 'Profile & Top Five',
    subtitle: 'Update your scene, bio, and favorite films',
  },
  {
    to: '/mylist',
    icon: ListChecks,
    hover: 'group-hover:text-sky-400',
    title: 'Collections & Lists',
    subtitle: 'Organize watchlists and custom film folders',
  },
  {
    to: '/directors-cut',
    icon: Clapperboard,
    hover: 'group-hover:text-amber-400',
    title: "Director's Cut",
    subtitle: 'Explore filmmaker lineage and connections',
  },
];

function shuffleFrames<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function readSeenBackdropIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SEEN_BACKDROPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function rememberBackdropId(id: string) {
  try {
    const existing = readSeenBackdropIds().filter((item) => item !== id);
    existing.push(id);
    window.localStorage.setItem(SEEN_BACKDROPS_KEY, JSON.stringify(existing.slice(-MAX_SEEN_HISTORY)));
  } catch {
    return;
  }
}

const CinemaBackdropLayer: React.FC<{
  isPublic: boolean;
  frames: BackdropFrame[];
  activeIndex: number;
}> = ({ isPublic, frames, activeIndex }) => {
  const prefersReducedMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const opacity = useTransform(scrollY, [0, 500], [1, 0]);
  const y = useTransform(scrollY, [0, 500], [0, -48]);

  const currentFrame = frames.length > 0 ? frames[activeIndex % frames.length] : null;
  const nextFrame = frames.length > 1 ? frames[(activeIndex + 1) % frames.length] : null;

  useEffect(() => {
    if (!nextFrame?.backdropPath) return;
    const img = new Image();
    img.src = `${TMDB_BACKDROP_BASE}${nextFrame.backdropPath}`;
  }, [nextFrame?.backdropPath]);

  return (
    <motion.div
      style={{ opacity, y }}
      className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[580px] overflow-hidden sm:h-[680px]"
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-[#07080b]" />

      <div
        className="absolute inset-0"
        style={{
          maskImage:
            'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.96) 56%, rgba(0,0,0,0) 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.96) 56%, rgba(0,0,0,0) 100%)',
        }}
      >
        <AnimatePresence mode="sync">
          {currentFrame && (
            <motion.div
              key={currentFrame.id}
              initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 1.05 }}
              animate={{ opacity: isPublic ? 0.9 : 0.52, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                opacity: { duration: 1.25, ease: EASE_OUT },
                scale: { duration: 7.5, ease: 'linear' },
              }}
              className="absolute inset-0"
            >
              <img
                src={`${TMDB_BACKDROP_BASE}${currentFrame.backdropPath}`}
                alt=""
                decoding="async"
                fetchPriority="high"
                className={`h-full w-full object-cover object-[center_20%] transition-[filter] duration-700 ${
                  isPublic ? 'saturate-[1.1] contrast-[1.04]' : 'saturate-[0.42] contrast-[1.05]'
                }`}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 100% 80% at 50% 24%, transparent 46%, rgba(7,8,11,0.52) 84%, #07080b 100%)',
        }}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#07080b]/45 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-[#07080b] via-[#07080b]/85 to-transparent" />
    </motion.div>
  );
};

const Settings: React.FC = () => {
  const { user } = useAuth();
  const [visibility, setVisibility] = useState<ProfileVisibility>('public');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [country, setCountry] = useState(() => getWatchRegion());
  const [countryOpen, setCountryOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [savingCountry, setSavingCountry] = useState(false);
  const [countryMessage, setCountryMessage] = useState('');
  const [frames, setFrames] = useState<BackdropFrame[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [member, setMember] = useState<MemberSnapshot>({
    displayName: '',
    username: '',
    joinedYear: String(new Date().getFullYear()),
    photoUrl: null,
    avatarMode: 'initial',
  });

  useEffect(() => {
    let active = true;
    const fetchCinemaBackdrops = async () => {
      const randomPage = (max: number) => Math.floor(Math.random() * max) + 1;
      const urls = [
        `https://api.themoviedb.org/3/trending/movie/week?api_key=${TMDB_API_KEY}&language=en-US`,
        `https://api.themoviedb.org/3/trending/tv/week?api_key=${TMDB_API_KEY}&language=en-US`,
        `https://api.themoviedb.org/3/movie/popular?api_key=${TMDB_API_KEY}&language=en-US&page=${randomPage(4)}`,
        `https://api.themoviedb.org/3/tv/popular?api_key=${TMDB_API_KEY}&language=en-US&page=${randomPage(4)}`,
        `https://api.themoviedb.org/3/movie/top_rated?api_key=${TMDB_API_KEY}&language=en-US&page=${randomPage(4)}`,
        `https://api.themoviedb.org/3/tv/top_rated?api_key=${TMDB_API_KEY}&language=en-US&page=${randomPage(4)}`,
        `https://api.themoviedb.org/3/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&sort_by=vote_count.desc&page=${randomPage(4)}`,
        `https://api.themoviedb.org/3/discover/tv?api_key=${TMDB_API_KEY}&language=en-US&sort_by=vote_count.desc&page=${randomPage(3)}`,
      ];

      try {
        const responses = await Promise.all(urls.map((url) => fetch(url).catch(() => null)));
        const payloads = await Promise.all(
          responses.map((res) => (res && res.ok ? res.json().catch(() => ({ results: [] })) : { results: [] })),
        );

        const uniqueById = new Map<string, BackdropFrame>();
        const usedPaths = new Set<string>();

        payloads.forEach((payload, index) => {
          const fallbackKind = index % 2 === 0 ? 'movie' : 'tv';
          const list = Array.isArray(payload?.results) ? payload.results : [];
          list.forEach((entry: any) => {
            if (typeof entry?.backdrop_path !== 'string' || !entry.backdrop_path) return;
            const kind = entry.media_type === 'tv' || entry.media_type === 'movie' ? entry.media_type : fallbackKind;
            const key = `${kind}-${entry.id}`;
            if (uniqueById.has(key) || usedPaths.has(entry.backdrop_path)) return;
            usedPaths.add(entry.backdrop_path);
            uniqueById.set(key, {
              id: key,
              backdropPath: entry.backdrop_path,
            });
          });
        });

        const allUnique = Array.from(uniqueById.values());
        const seenHistory = new Set(readSeenBackdropIds());
        const freshPool = allUnique.filter((frame) => !seenHistory.has(frame.id));
        const selectedPool = freshPool.length >= 8 ? freshPool : allUnique;
        const randomized = shuffleFrames(selectedPool);

        if (active && randomized.length > 0) {
          rememberBackdropId(randomized[0].id);
          setActiveIndex(0);
          setFrames(randomized);
        }
      } catch {
        if (active) setFrames([]);
      }
    };

    void fetchCinemaBackdrops();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (frames.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => {
        const next = current + 1;
        if (next >= frames.length) {
          setFrames((prev) => {
            if (prev.length <= 1) return prev;
            const lastShown = prev[prev.length - 1];
            const reshuffled = shuffleFrames(prev);
            if (reshuffled[0]?.id === lastShown?.id) {
              const swapIdx = Math.floor(Math.random() * (reshuffled.length - 1)) + 1;
              [reshuffled[0], reshuffled[swapIdx]] = [reshuffled[swapIdx], reshuffled[0]];
            }
            if (reshuffled[0]) rememberBackdropId(reshuffled[0].id);
            return reshuffled;
          });
          return 0;
        }
        if (frames[next]) rememberBackdropId(frames[next].id);
        return next;
      });
    }, 6500);
    return () => window.clearInterval(timer);
  }, [frames]);

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    void getDoc(doc(db, 'users', user.uid))
      .then(async (snapshot) => {
        const data = snapshot.data();
        const savedVisibility: ProfileVisibility = data?.profileVisibility === 'private' ? 'private' : 'public';
        const customPhoto = typeof data?.photoDataUrl === 'string' && data.photoDataUrl ? data.photoDataUrl : null;
        const googlePhoto = getGooglePhoto(user);
        const removed = data?.avatarMode === 'removed' || data?.photoRemoved === true;
        const mode: AvatarMode = removed
          ? 'removed'
          : data?.avatarMode === 'initial'
            ? 'initial'
            : data?.avatarMode === 'google'
              ? 'google'
              : customPhoto
                ? 'custom'
                : googlePhoto
                  ? 'google'
                  : 'initial';
        const yearValue =
          typeof data?.memberSinceYear === 'number' || typeof data?.memberSinceYear === 'string'
            ? String(data.memberSinceYear)
            : user.metadata?.creationTime
              ? String(new Date(user.metadata.creationTime).getFullYear())
              : String(new Date().getFullYear());

        if (active) {
          setVisibility(savedVisibility);
          if (typeof data?.watchRegion === 'string' && data.watchRegion) setCountry(setWatchRegion(data.watchRegion));
          setMember({
            displayName: String(data?.displayName || getGoogleName(user) || 'Member'),
            username: typeof data?.username === 'string' ? data.username : '',
            joinedYear: yearValue,
            photoUrl: mode === 'custom' ? customPhoto : mode === 'google' ? googlePhoto : null,
            avatarMode: mode,
          });
        }
        if (data?.profileVisibility !== 'private' && !('profileVisibility' in (data || {}))) {
          await setMemberProfileVisibility(user, 'public');
        }
      })
      .catch(() => {
        if (active) setError('Unable to load your privacy preferences.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const changeVisibility = async (nextVisibility: ProfileVisibility) => {
    if (!user?.uid || saving || visibility === nextVisibility) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await setMemberProfileVisibility(user, nextVisibility);
      setVisibility(nextVisibility);
      setMessage(
        nextVisibility === 'public'
          ? 'Your profile is now public.'
          : 'Your profile is now private.',
      );
    } catch {
      setError('Could not update profile visibility. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const changeCountry = async (code: string) => {
    if (!user?.uid || savingCountry) return;
    setSavingCountry(true);
    setCountryMessage('');
    try {
      const next = setWatchRegion(code);
      await setDoc(doc(db, 'users', user.uid), { watchRegion: next }, { merge: true });
      setCountry(next);
      setCountryOpen(false);
      setCountrySearch('');
      setCountryMessage(`Streaming services now show for ${countryOption(next).name}.`);
    } catch {
      setCountryMessage('Could not save your country. Try again.');
    } finally {
      setSavingCountry(false);
    }
  };

  const filteredCountries = COUNTRY_OPTIONS.filter((entry) => {
    const term = countrySearch.trim().toLowerCase();
    return !term || entry.name.toLowerCase().includes(term) || entry.code.toLowerCase().includes(term);
  });
  const selectedCountry = countryOption(country);
  const isPublic = visibility === 'public';
  const resolvedName = member.displayName || getGoogleName(user) || 'Member';

  return (
    <main className="relative min-h-[100dvh] overflow-x-clip bg-[#07080b] px-4 pb-24 pt-36 text-white sm:px-6 sm:pt-48 md:pt-56">
      <CinemaBackdropLayer isPublic={isPublic} frames={frames} activeIndex={activeIndex} />

      <div className="relative z-10 mx-auto max-w-[720px]">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: EASE_OUT }}
          className="mb-5 flex items-center justify-between gap-3"
        >
          <Link
            to="/profile"
            className="group inline-flex min-h-10 items-center gap-2 rounded-full bg-black/50 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl transition duration-200 hover:bg-black/70 hover:text-white active:scale-[0.97]"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition-transform duration-200 ease-out group-hover:-translate-x-0.5" />
            Profile
          </Link>
        </motion.div>

        <motion.header
          initial={{ opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.44, delay: 0.04, ease: EASE_OUT }}
          className="relative mb-5 overflow-hidden rounded-[28px] bg-[#0d0f15]/72 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.09)] backdrop-blur-3xl backdrop-saturate-[1.65] sm:p-7"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
          />

          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-rose-300 ${ICON_TILE}`}>
                <SlidersHorizontal className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Account
                </p>
                <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-white sm:text-[28px]">
                  Settings
                </h1>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-300/85 sm:text-sm">
                  Control who can view your profile, watch diary, lists, and film ratings across Cinescape.
                </p>
              </div>
            </div>

            {user && (
              <div className="flex shrink-0 items-center gap-3 rounded-2xl bg-white/[0.045] px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.07)] backdrop-blur-2xl">
                <UserAvatar
                  name={resolvedName}
                  photo={member.photoUrl}
                  mode={member.avatarMode}
                  className="h-10 w-10 rounded-full text-sm ring-1 ring-white/15"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">{resolvedName}</p>
                  <p className="truncate text-[11px] text-zinc-400">
                    {member.username ? `@${member.username}` : user.email || 'Cinescape'}
                  </p>
                  <p className="mt-0.5 text-[10px] font-medium text-zinc-500">
                    Since {member.joinedYear}
                  </p>
                </div>
              </div>
            )}
          </div>
        </motion.header>

        <motion.section
          initial={{ opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.44, delay: 0.09, ease: EASE_OUT }}
          aria-labelledby="privacy-heading"
          className="relative overflow-hidden rounded-[28px] bg-[#0d0f15]/78 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.56),inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.08)] backdrop-blur-3xl backdrop-saturate-[1.6] sm:p-7"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
          />

          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="privacy-heading" className="text-base font-semibold tracking-tight text-white">
                Profile visibility
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Choose whether other members can find and explore your profile
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors duration-200 ${
                isPublic
                  ? 'bg-emerald-500/15 text-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(52,211,153,0.25)]'
                  : 'bg-white/[0.07] text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_0_0_1px_rgba(255,255,255,0.1)]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isPublic ? 'bg-emerald-400' : 'bg-zinc-400'
                }`}
              />
              {saving ? 'Saving…' : isPublic ? 'Public' : 'Private'}
            </span>
          </div>

          {loading ? (
            <div role="status" className="space-y-3 py-2">
              <div className="media-skeleton h-14 rounded-2xl" />
              <div className="media-skeleton h-40 rounded-2xl" />
            </div>
          ) : (
            <>
              <div
                role="radiogroup"
                aria-label="Profile visibility"
                className="grid grid-cols-1 gap-2.5 rounded-2xl bg-black/40 p-1.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.5),0_0_0_1px_rgba(255,255,255,0.06)] sm:grid-cols-2"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={isPublic}
                  disabled={saving || !user?.uid}
                  onClick={() => void changeVisibility('public')}
                  className="group relative flex min-h-[72px] cursor-pointer items-center gap-3.5 rounded-[14px] px-4 py-3 text-left transition-transform duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPublic && (
                    <motion.span
                      layoutId="visibility-segment"
                      transition={{ type: 'spring', duration: 0.45, bounce: 0.14 }}
                      className="pointer-events-none absolute inset-0 rounded-[14px] bg-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_20px_rgba(0,0,0,0.35),0_0_0_1px_rgba(255,255,255,0.1)]"
                    />
                  )}
                  <span
                    className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ${
                      isPublic
                        ? ICON_TILE_PUBLIC
                        : `${ICON_TILE} text-zinc-400 group-hover:text-emerald-300`
                    }`}
                  >
                    <Globe2 className="h-4 w-4" />
                  </span>
                  <div className="relative min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">Public</p>
                    <p className="mt-0.5 text-xs leading-snug text-zinc-400">
                      Visible in member search and community activity
                    </p>
                  </div>
                  <span
                    className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                      isPublic
                        ? 'bg-emerald-400 text-zinc-950'
                        : 'bg-white/[0.06] text-transparent ring-1 ring-white/15'
                    }`}
                  >
                    <Check className="h-3 w-3 stroke-[2.8]" />
                  </span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={!isPublic}
                  disabled={saving || !user?.uid}
                  onClick={() => void changeVisibility('private')}
                  className="group relative flex min-h-[72px] cursor-pointer items-center gap-3.5 rounded-[14px] px-4 py-3 text-left transition-transform duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {!isPublic && (
                    <motion.span
                      layoutId="visibility-segment"
                      transition={{ type: 'spring', duration: 0.45, bounce: 0.14 }}
                      className="pointer-events-none absolute inset-0 rounded-[14px] bg-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_6px_20px_rgba(0,0,0,0.35),0_0_0_1px_rgba(255,255,255,0.1)]"
                    />
                  )}
                  <span
                    className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-200 ${
                      !isPublic
                        ? ICON_TILE_PRIVATE
                        : `${ICON_TILE} text-zinc-400 group-hover:text-amber-300`
                    }`}
                  >
                    <LockKeyhole className="h-4 w-4" />
                  </span>
                  <div className="relative min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white">Private</p>
                    <p className="mt-0.5 text-xs leading-snug text-zinc-400">
                      Hidden from member search, feeds, and public lists
                    </p>
                  </div>
                  <span
                    className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${
                      !isPublic
                        ? 'bg-amber-300 text-zinc-950'
                        : 'bg-white/[0.06] text-transparent ring-1 ring-white/15'
                    }`}
                  >
                    <Check className="h-3 w-3 stroke-[2.8]" />
                  </span>
                </button>
              </div>

              <div className="mt-5 overflow-hidden rounded-2xl bg-white/[0.03] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_0_1px_rgba(255,255,255,0.06)]">
                <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-lg transition-colors duration-200 ${
                        isPublic
                          ? `${ICON_TILE} text-emerald-300`
                          : `${ICON_TILE} text-zinc-400`
                      }`}
                    >
                      {isPublic ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </span>
                    <span className="text-xs font-medium text-zinc-300">
                      {isPublic
                        ? 'Included on your public profile'
                        : 'Hidden while your profile is private'}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-zinc-500">
                    {isPublic ? 'Visible' : 'Off'}
                  </span>
                </div>

                <div className="divide-y divide-white/[0.06]">
                  {PROFILE_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="group flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors duration-300 ${
                              ICON_TILE
                            } ${
                              isPublic ? `text-zinc-400 ${item.hover}` : 'text-zinc-600'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`truncate text-xs font-semibold transition-colors duration-200 ${
                                isPublic ? 'text-white' : 'text-zinc-400'
                              }`}
                            >
                              {item.title}
                            </p>
                            <p className="truncate text-[11px] text-zinc-500">{item.detail}</p>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-colors duration-200 ${
                            isPublic
                              ? 'bg-emerald-500/12 text-emerald-300'
                              : 'bg-white/[0.05] text-zinc-500'
                          }`}
                        >
                          {isPublic ? 'Shared' : 'Hidden'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <AnimatePresence mode="wait">
            {message && (
              <motion.p
                key={message}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                role="status"
                className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-500/12 px-3.5 py-2.5 text-xs font-medium text-emerald-200 shadow-[0_0_0_1px_rgba(52,211,153,0.22)]"
              >
                <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span>{message}</span>
              </motion.p>
            )}

            {error && (
              <motion.p
                key={error}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                role="alert"
                className="mt-4 flex items-center gap-2 rounded-xl bg-rose-500/12 px-3.5 py-2.5 text-xs font-medium text-rose-200 shadow-[0_0_0_1px_rgba(244,63,94,0.24)]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-300" />
                <span>{error}</span>
              </motion.p>
            )}
          </AnimatePresence>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.44, delay: 0.12, ease: EASE_OUT }}
          aria-labelledby="country-heading"
          className="relative mt-5 overflow-hidden rounded-[28px] bg-[#0d0f15]/78 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.56),inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.08)] backdrop-blur-3xl backdrop-saturate-[1.6] sm:p-7"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-sky-300 ${ICON_TILE}`}>
                <MapPin className="h-4 w-4" />
              </span>
              <div>
                <h2 id="country-heading" className="text-base font-semibold tracking-tight text-white">Your country</h2>
                <p className="mt-0.5 text-xs text-zinc-400">Used for Where to Watch, streaming filters, and watchlist alerts.</p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCountryOpen((value) => !value)}
            aria-expanded={countryOpen}
            className="mt-4 flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-white/[0.09] bg-black/35 px-4 text-left transition hover:border-white/20 hover:bg-white/[0.05] active:scale-[0.995]"
          >
            <span className="flex min-w-0 items-center gap-3">
              <img
                src={countryFlagUrl(selectedCountry.code)}
                alt={`${selectedCountry.name} flag`}
                loading="lazy"
                className="h-7 w-10 shrink-0 rounded-[5px] object-cover shadow-[0_2px_10px_rgba(0,0,0,0.45),0_0_0_1px_rgba(255,255,255,0.18)]"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-white">{selectedCountry.name}</span>
                <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[.14em] text-zinc-500">{selectedCountry.code}</span>
              </span>
            </span>
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-all duration-200 ${countryOpen ? 'bg-sky-400/20 text-sky-200 rotate-90' : 'bg-white/[0.05] text-zinc-400'}`}>
              <ChevronRight className="h-4 w-4" />
            </span>
          </button>
          <AnimatePresence initial={false}>
            {countryOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                className="overflow-hidden"
              >
                <div className="mt-3 rounded-2xl border border-white/[0.07] bg-black/30 p-2">
                  <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3">
                    <Search className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <input
                      value={countrySearch}
                      onChange={(event) => setCountrySearch(event.target.value)}
                      placeholder="Search country"
                      aria-label="Search country"
                      className="min-h-10 min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-zinc-600"
                    />
                  </div>
                  <div className="mt-1.5 max-h-[260px] space-y-0.5 overflow-y-auto pr-0.5">
                    {filteredCountries.map((entry) => {
                      const active = entry.code === country;
                      return (
                        <button
                          key={entry.code}
                          type="button"
                          disabled={savingCountry}
                          onClick={() => void changeCountry(entry.code)}
                          className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left transition ${active ? 'bg-white/[0.09] text-white' : 'text-zinc-300 hover:bg-white/[0.055] hover:text-white'}`}
                        >
                          <img
                            src={countryFlagUrl(entry.code)}
                            alt={`${entry.name} flag`}
                            loading="lazy"
                            className="h-5 w-7 shrink-0 rounded-[4px] object-cover shadow-[0_1px_6px_rgba(0,0,0,0.4),0_0_0_1px_rgba(255,255,255,0.14)]"
                          />
                          <span className="min-w-0 flex-1 truncate text-xs font-semibold">{entry.name}</span>
                          <span className="shrink-0 text-[9px] font-bold uppercase tracking-[.12em] text-zinc-600">{entry.code}</span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />}
                        </button>
                      );
                    })}
                    {filteredCountries.length === 0 && <p className="px-3 py-5 text-center text-[11px] text-zinc-500">No countries match that search.</p>}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {countryMessage && (
            <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-500/12 px-3.5 py-2.5 text-xs font-medium text-emerald-200 shadow-[0_0_0_1px_rgba(52,211,153,0.22)]">
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span>{countryMessage}</span>
            </p>
          )}
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.44, delay: 0.14, ease: EASE_OUT }}
          aria-label="Quick navigation"
          className="mt-5 overflow-hidden rounded-[26px] bg-[#0d0f15]/76 shadow-[0_20px_60px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.08)] backdrop-blur-3xl backdrop-saturate-[1.5]"
        >
          <div className="divide-y divide-white/[0.06]">
            {QUICK_ROUTES.map((route) => {
              const Icon = route.icon;
              return (
                <Link
                  key={route.to}
                  to={route.to}
                  className="group flex items-center justify-between gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-white/[0.045] active:scale-[0.995] sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${ICON_TILE}`}
                    >
                      <Icon className={`h-4 w-4 text-zinc-400 transition-colors duration-300 ${route.hover}`} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{route.title}</p>
                      <p className="truncate text-xs text-zinc-400">{route.subtitle}</p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-hover:text-zinc-200" />
                </Link>
              );
            })}
          </div>
        </motion.section>
      </div>
    </main>
  );
};

export default Settings;