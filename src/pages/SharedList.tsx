import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { readDocumentId, readMemberUid, sharedListPath , mediaRoutePath } from '../utils/routes.ts';
import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clapperboard,
  Clock3,
  Film,
  Globe2,
  Grid3X3,
  Heart,
  Layers,
  List,
  LockKeyhole,
  MessageCircle,
  Search,
  Send,
  Share2,
  Star,
  Tv,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { db } from '../config/firebase.ts';
import PosterImage from '../components/PosterImage.tsx';
import FounderBadge from '../components/FounderBadge.tsx';
import { isFounderUid } from '../config/founder.ts';
import {
  addSharedCollectionComment,
  getPublicProfile,
  PublicProfileRecord,
  SharedCollectionComment,
  SharedCollectionLikeState,
  subscribeSharedCollectionComments,
  subscribeSharedCollectionLikes,
  toggleSharedCollectionLike,
} from '../services/socialService.ts';

type MediaType = 'movie' | 'tv';
type SortMode = 'default' | 'rating' | 'runtime' | 'release-desc' | 'release-asc' | 'az';
type ViewMode = 'grid' | 'list';
type AccentId = 'auto' | 'amber' | 'red' | 'cyan' | 'violet' | 'emerald' | 'blue';

type SharedTitle = {
  id: number;
  title: string;
  type: MediaType;
  poster?: string | null;
  backdrop?: string | null;
  releaseYear?: string;
  overview?: string;
  voteAverage: number;
  runtimeMinutes: number;
  genres: string[];
  order: number;
};

type CollectionDetails = {
  name: string;
  description: string;
  visibility: string;
  coverImage: string;
  coverBackdrops: string[];
  coverMode: 'auto' | 'single' | 'collage' | 'rotate';
  accent: AccentId;
};

const ACCENTS: Record<Exclude<AccentId, 'auto'>, string> = {
  amber: '#ff9500',
  red: '#ef062d',
  cyan: '#06b6d4',
  violet: '#662bee',
  emerald: '#0ad692',
  blue: '#0d66f6',
};

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'default', label: 'Collection order' },
  { value: 'rating', label: 'Highest rating' },
  { value: 'runtime', label: 'Longest runtime' },
  { value: 'release-desc', label: 'Newest release' },
  { value: 'release-asc', label: 'Oldest release' },
  { value: 'az', label: 'A–Z' },
];

const imageUrl = (value?: string | null, size = 'w1280') => {
  if (!value) return '';
  if (/^(https?:|data:|blob:)/i.test(value)) return value;
  const cleaned = value.trim().replace(/^https?:\/\/image\.tmdb\.org\/t\/p\/(?:original|w\d+)\//i, '').replace(/^\/+/, '');
  return cleaned ? `https://image.tmdb.org/t/p/${size}/${cleaned}` : '';
};

const normalizeMediaRouteId = (value: unknown) => String(value ?? '').replace(/^(movie|tv)[-_]/i, '');
const yearOf = (date?: string) => date?.slice(0, 4) || '—';
const formatRuntime = (minutes = 0) =>
  minutes <= 0 ? '—' : `${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)}h ` : ''}${minutes % 60 ? `${minutes % 60}m` : ''}`.trim();

const commentTime = (value: unknown) => {
  const millis = typeof (value as { toMillis?: unknown })?.toMillis === 'function'
    ? (value as { toMillis: () => number }).toMillis()
    : value instanceof Date ? value.getTime() : 0;
  if (!millis) return '';
  const elapsed = Math.max(0, Date.now() - millis);
  if (elapsed < 60000) return 'just now';
  if (elapsed < 3600000) return Math.floor(elapsed / 60000) + 'm ago';
  if (elapsed < 86400000) return Math.floor(elapsed / 3600000) + 'h ago';
  if (elapsed < 604800000) return Math.floor(elapsed / 86400000) + 'd ago';
  return new Date(millis).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const hexToRgba = (hex: string, alpha: number) => {
  const clean = hex.replace('#', '');
  const value = Number.parseInt(clean, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r},${g},${b},${alpha})`;
};

const mixHex = (hex: string, target: '#ffffff' | '#000000', amount: number) => {
  const clean = hex.replace('#', '');
  const value = Number.parseInt(clean, 16);
  const tr = target === '#ffffff' ? 255 : 0;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const mix = (channel: number) => Math.round(channel + (tr - channel) * amount).toString(16).padStart(2, '0');
  return `#${mix(r)}${mix(g)}${mix(b)}`;
};

const releaseMillis = (item: SharedTitle) => {
  const parsed = new Date(item.releaseYear || '').getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

const EmptyCover = () => (
  <div className="absolute inset-0 overflow-hidden bg-zinc-950">
    <motion.div
      className="absolute -left-20 -top-24 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl"
      animate={{ x: [0, 36, 0], y: [0, 18, 0], scale: [1, 1.12, 1] }}
      transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
    />
    <motion.div
      className="absolute -bottom-28 right-0 h-72 w-72 rounded-full bg-orange-600/10 blur-3xl"
      animate={{ x: [0, -28, 0], y: [0, -20, 0], scale: [1.08, 0.96, 1.08] }}
      transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
    />
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(255,255,255,0.055),transparent_42%)]" />
    <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-transparent" />
  </div>
);

const SharedList: React.FC<{ routeOwnerUid?: string; routeFolderId?: string }> = ({ routeOwnerUid, routeFolderId }) => {
  const { ownerUid: ownerUidParam = '', folderId: folderIdParam = '' } = useParams();
  const ownerUid = routeOwnerUid || readMemberUid(ownerUidParam);
  const folderId = routeFolderId || readDocumentId(folderIdParam);
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const { user } = useAuth();

  const [list, setList] = useState<CollectionDetails | null>(null);
  const [owner, setOwner] = useState<PublicProfileRecord | null>(null);
  const [titles, setTitles] = useState<SharedTitle[]>([]);
  const [likes, setLikes] = useState<SharedCollectionLikeState>({ liked: false, count: 0 });
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState('');
  const [comments, setComments] = useState<SharedCollectionComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [coverIndex, setCoverIndex] = useState(0);
  const [derivedAccent, setDerivedAccent] = useState('#ff9500');

  const [filterType, setFilterType] = useState<'all' | MediaType>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortMode>('default');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [showSortMenu, setShowSortMenu] = useState(false);

  useEffect(() => {
    if (!list?.name) return;
    const canonical = sharedListPath(owner?.displayName, list.name);
    if (canonical && window.location.pathname !== canonical) navigate(canonical, { replace: true });
  }, [ownerUid, folderId, owner, list, navigate]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setUnavailable(false);
    setList(null);
    setOwner(null);
    const load = async () => {
      try {
        const listRef = doc(db, 'users', ownerUid, 'customWatchlists', folderId);
        const [listSnapshot, ownerProfile, directorySnapshot] = await Promise.all([
          getDoc(listRef),
          getPublicProfile(ownerUid),
          getDoc(doc(db, 'sharedCollections', ownerUid + '_' + folderId)),
        ]);
        if (!listSnapshot.exists()) throw new Error('missing');
        const data = listSnapshot.data();
        if (data.visibility === 'private' || (data.visibility === 'unlisted' && !user?.uid)) throw new Error('private');
        const itemSnapshot = await getDocs(query(collection(listRef, 'items'), orderBy('order', 'asc')));
        if (!active) return;
        const directory = directorySnapshot.data();
        const directoryProfile: PublicProfileRecord | null = directorySnapshot.exists()
          ? {
              ownerUid,
              displayName: String(directory?.ownerName || 'Cinescape Member'),
              username: '',
              avatarUrl: typeof directory?.avatarUrl === 'string' ? directory.avatarUrl : null,
            }
          : null;
        setOwner(
          ownerProfile?.displayName && ownerProfile.displayName !== 'Cinescape Member'
            ? ownerProfile
            : directoryProfile || ownerProfile,
        );
        const rawAccent = String(data.accent || 'auto');
        setList({
          name: String(data.name || 'My List'),
          description: String(data.description || ''),
          visibility: String(data.visibility || 'private'),
          coverImage: String(data.coverImage || ''),
          coverBackdrops: Array.isArray(data.coverBackdrops)
            ? data.coverBackdrops.filter((item: unknown): item is string => typeof item === 'string')
            : [],
          coverMode: ['single', 'collage', 'rotate'].includes(data.coverMode) ? data.coverMode : 'auto',
          accent: (['auto', 'amber', 'red', 'cyan', 'violet', 'emerald', 'blue'].includes(rawAccent)
            ? rawAccent
            : 'auto') as AccentId,
        });
        const parsedTitles: SharedTitle[] = itemSnapshot.docs
          .map((entry, index): SharedTitle => {
            const item = entry.data();
            const parsedId = Number(normalizeMediaRouteId(item.id ?? item.movieId ?? item.mediaId));
            const mediaType: MediaType = item.type === 'tv' || item.mediaType === 'tv' ? 'tv' : 'movie';
            return {
              id: parsedId,
              title: String(item.title || item.name || 'Untitled'),
              type: mediaType,
              poster: typeof (item.poster ?? item.posterPath) === 'string' ? (item.poster ?? item.posterPath) : null,
              backdrop: typeof item.backdrop === 'string' ? item.backdrop : null,
              releaseYear: String(item.releaseYear || item.releaseDate || ''),
              overview: String(item.overview || ''),
              voteAverage: Number(item.voteAverage) || 0,
              runtimeMinutes: Number(item.runtimeMinutes) || 0,
              genres: Array.isArray(item.genres) ? item.genres.filter((g: unknown): g is string => typeof g === 'string') : [],
              order: Number.isFinite(Number(item.order)) ? Number(item.order) : index,
            };
          })
          .filter((item) => Number.isFinite(item.id) && item.id > 0);
        setTitles(parsedTitles);
      } catch {
        if (active) setUnavailable(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [ownerUid, folderId, user?.uid]);

  const coverCandidates = useMemo(() => {
    if (!list) return [];
    const custom = list.coverBackdrops.map((path) => imageUrl(path, 'w1280')).filter(Boolean);
    if (custom.length) return Array.from(new Set(custom));
    return Array.from(
      new Set(
        [
          imageUrl(list.coverImage, 'w1280'),
          ...titles.map((title) => imageUrl(title.backdrop, 'w1280')),
          ...titles.map((title) => imageUrl(title.poster, 'w1280')),
        ].filter(Boolean),
      ),
    );
  }, [list, titles]);

  const collageSources = useMemo(() => {
    if (!list) return [];
    const custom = list.coverBackdrops.map((path) => imageUrl(path, 'w780')).filter(Boolean);
    if (custom.length >= 2) return custom.slice(0, 3);
    return titles
      .map((title) => imageUrl(title.poster || title.backdrop, 'w500'))
      .filter(Boolean)
      .slice(0, 3);
  }, [list, titles]);

  const coverMode = list?.coverMode || 'auto';
  const heroCover = list
    ? coverMode === 'single'
      ? imageUrl(list.coverImage, 'w1280') || coverCandidates[0] || ''
      : coverMode === 'rotate'
        ? coverCandidates[coverIndex % Math.max(coverCandidates.length, 1)] || imageUrl(list.coverImage, 'w1280')
        : imageUrl(list.coverImage, 'w1280') || coverCandidates[0] || ''
    : '';

  useEffect(() => {
    setCoverIndex(0);
  }, [ownerUid, folderId, coverMode, coverCandidates.length]);

  useEffect(() => {
    if (coverMode !== 'rotate' || coverCandidates.length < 2 || reduced) return;
    const timer = window.setInterval(() => setCoverIndex((index) => (index + 1) % coverCandidates.length), 5200);
    return () => window.clearInterval(timer);
  }, [coverMode, coverCandidates.length, reduced]);

  useEffect(() => {
    if (!list) {
      setDerivedAccent('#ff9500');
      return;
    }
    if (list.accent !== 'auto') {
      setDerivedAccent(ACCENTS[list.accent]);
      return;
    }
    const src = heroCover || coverCandidates[0];
    if (!src) {
      setDerivedAccent('#ff9500');
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let i = 0; i < data.length; i += 16) {
          const rr = data[i];
          const gg = data[i + 1];
          const bb = data[i + 2];
          const brightness = rr + gg + bb;
          if (brightness < 90 || brightness > 690) continue;
          r += rr;
          g += gg;
          b += bb;
          count += 1;
        }
        if (!count) return;
        const toHex = (value: number) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
        setDerivedAccent(`#${toHex(r / count)}${toHex(g / count)}${toHex(b / count)}`);
      } catch {
        setDerivedAccent('#ff9500');
      }
    };
    img.onerror = () => {
      if (!cancelled) setDerivedAccent('#ff9500');
    };
    return () => {
      cancelled = true;
    };
  }, [list, heroCover, coverCandidates]);

  useEffect(() => {
    if (!user?.uid || !ownerUid || !folderId) {
      setLikes({ liked: false, count: 0 });
      return;
    }
    return subscribeSharedCollectionLikes(ownerUid, folderId, user.uid, setLikes, () => setLikes({ liked: false, count: 0 }));
  }, [ownerUid, folderId, user?.uid]);

  const handleLike = async () => {
    if (!user?.uid || !ownerUid || likeBusy || user.uid === ownerUid) return;
    setLikeBusy(true);
    setLikeError('');
    try {
      await toggleSharedCollectionLike(ownerUid, folderId, user.uid);
    } catch {
      setLikeError('Could not update your like.');
    } finally {
      setLikeBusy(false);
    }
  };

  useEffect(() => {
    if (!ownerUid || !folderId) {
      setComments([]);
      return;
    }
    return subscribeSharedCollectionComments(ownerUid, folderId, setComments, () => setComments([]));
  }, [ownerUid, folderId]);

  const handleComment = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = commentText.trim();
    if (!user?.uid || !text || commentBusy) return;
    setCommentBusy(true);
    setCommentError('');
    try {
      await addSharedCollectionComment(ownerUid, folderId, {
        uid: user.uid,
        displayName: user.displayName || 'Cinescape Member',
        avatarUrl: user.photoURL || null,
      }, text);
      setCommentText('');
    } catch {
      setCommentError('Could not post your comment.');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleShare = async () => {
    if (!list) return;
    const shareUrl = window.location.href;
    const text = `${list.name} — ${titles.length} ${titles.length === 1 ? 'title' : 'titles'}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: list.name, text, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2200);
      } catch {}
    }
  };

  const stats = useMemo(() => {
    const movies = titles.filter((item) => item.type === 'movie').length;
    const series = titles.length - movies;
    const totalRuntime = titles.reduce((sum, item) => sum + (item.runtimeMinutes || 0), 0);
    const rated = titles.filter((item) => item.voteAverage > 0);
    const average = rated.length ? rated.reduce((sum, item) => sum + item.voteAverage, 0) / rated.length : 0;
    return { movies, series, totalRuntime, average };
  }, [titles]);

  const availableGenres = useMemo(
    () => Array.from(new Set(titles.flatMap((item) => item.genres || []))).sort(),
    [titles],
  );

  const filteredTitles = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    const listItems = titles.filter((item) => {
      const matchesType = filterType === 'all' || item.type === filterType;
      const matchesGenre = selectedGenre === 'all' || item.genres.includes(selectedGenre);
      const matchesSearch = !term || item.title.toLowerCase().includes(term);
      return matchesType && matchesGenre && matchesSearch;
    });

    return [...listItems].sort((a, b) => {
      if (sortBy === 'rating') return b.voteAverage - a.voteAverage;
      if (sortBy === 'runtime') return (b.runtimeMinutes || 0) - (a.runtimeMinutes || 0);
      if (sortBy === 'release-desc') return releaseMillis(b) - releaseMillis(a);
      if (sortBy === 'release-asc') return releaseMillis(a) - releaseMillis(b);
      if (sortBy === 'az') return a.title.localeCompare(b.title);
      return a.order - b.order;
    });
  }, [titles, filterType, selectedGenre, searchQuery, sortBy]);

  const hasActiveFilters =
    filterType !== 'all' || selectedGenre !== 'all' || sortBy !== 'default' || Boolean(searchQuery.trim());

  const resetFilters = () => {
    setFilterType('all');
    setSelectedGenre('all');
    setSortBy('default');
    setSearchQuery('');
  };

  return (
    <div
      className="min-h-[100dvh] overflow-x-hidden bg-[#08080a] pb-24 text-white antialiased"
      style={{
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif",
      }}
    >
      <main className="mx-auto max-w-6xl px-3 py-3 sm:px-4 sm:py-8">
        {loading ? (
          <div className="space-y-6">
            <div className="-mx-3 h-[280px] animate-pulse border-y border-white/10 bg-white/[0.04] sm:mx-0 sm:h-[390px] sm:rounded-3xl sm:border" />
            <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-[2/3] animate-pulse rounded-2xl border border-zinc-900 bg-zinc-950"
                />
              ))}
            </div>
          </div>
        ) : unavailable ? (
          <div className="mx-auto mt-12 max-w-md rounded-3xl border border-white/10 bg-zinc-950/90 p-8 text-center shadow-2xl backdrop-blur-2xl sm:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05]">
              <LockKeyhole className="h-6 w-6 text-zinc-300" />
            </div>
            <h1 className="mt-5 text-xl font-black tracking-tight text-white">This collection isn’t available</h1>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400 sm:text-sm">
              The owner may have made it private or the link may be out of date.
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-6 inline-flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] px-5 py-3 text-xs font-bold text-white transition hover:bg-white/[0.12]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Cinescape
            </button>
          </div>
        ) : (
          list && (
            <>
              <div className="relative -mx-3 min-h-[280px] overflow-hidden border-y border-white/10 sm:mx-0 sm:min-h-[390px] sm:rounded-3xl sm:border">
                <div className="absolute inset-0 isolate overflow-hidden bg-[#050505]">
                  {coverMode === 'collage' && collageSources.length >= 2 ? (
                    <div className="absolute inset-0 grid grid-cols-[1.5fr_1fr] gap-1.5 p-1.5 sm:gap-2 sm:p-2">
                      <div className="relative h-full w-full overflow-hidden rounded-[16px] border border-white/10 shadow-[0_20px_40px_rgba(0,0,0,0.6)] sm:rounded-[24px]">
                        <img src={collageSources[0]} alt="" className="h-full w-full object-cover" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-white/[0.05] mix-blend-overlay" />
                      </div>
                      <div className="grid h-full grid-rows-2 gap-1.5 sm:gap-2">
                        <div className="relative h-full w-full overflow-hidden rounded-[16px] border border-white/10 shadow-[0_20px_40px_rgba(0,0,0,0.6)] sm:rounded-[24px]">
                          <img src={collageSources[1]} alt="" className="h-full w-full object-cover" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-white/[0.05] mix-blend-overlay" />
                        </div>
                        <div className="relative h-full w-full overflow-hidden rounded-[16px] border border-white/10 shadow-[0_20px_40px_rgba(0,0,0,0.6)] sm:rounded-[24px]">
                          <img src={collageSources[2] || heroCover} alt="" className="h-full w-full object-cover" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-white/[0.05] mix-blend-overlay" />
                        </div>
                      </div>
                    </div>
                  ) : heroCover ? (
                    <motion.div
                      key={heroCover}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 1.1 }}
                      className="absolute inset-0"
                    >
                      <motion.img
                        src={heroCover}
                        alt=""
                        className="h-full w-full object-cover"
                        animate={!reduced ? { scale: [1, 1.07] } : { scale: 1 }}
                        transition={
                          !reduced
                            ? { duration: 25, repeat: Infinity, repeatType: 'reverse', ease: 'linear' }
                            : { duration: 0.4 }
                        }
                      />
                    </motion.div>
                  ) : (
                    <EmptyCover />
                  )}

                  <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-r from-black/80 via-black/20 to-transparent" />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-3/4 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                  <div className="pointer-events-none absolute inset-0 z-20 border border-white/[0.08] shadow-[inset_0_0_80px_rgba(0,0,0,0.6)]" />
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                </div>

                <div className="absolute inset-0 z-10 bg-gradient-to-t from-[#050505] via-[#050505]/40 to-transparent sm:bg-gradient-to-r sm:from-[#050505]/90 sm:via-[#050505]/20 sm:to-transparent" />
                <div
                  className="pointer-events-none absolute -left-20 bottom-[-90px] z-10 h-72 w-72 rounded-full blur-3xl"
                  style={{ background: hexToRgba(derivedAccent, 0.18) }}
                />

                <div className="absolute left-3 right-3 top-3 z-20 flex items-center justify-between gap-2 sm:left-4 sm:right-4 sm:top-4">
                  <Link
                    to="/activity?section=lists"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-xl transition active:scale-95 sm:h-11 sm:w-11 sm:hover:bg-black/60"
                    aria-label="Back to Cinescape"
                  >
                    <ArrowLeft className="h-4 w-4 sm:h-5 sm:w-5" />
                  </Link>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleLike()}
                      disabled={!user?.uid || user.uid === ownerUid || likeBusy}
                      aria-pressed={likes.liked}
                      className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold tabular-nums backdrop-blur-xl transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sm:h-11 sm:px-4 ${
                        likes.liked
                          ? 'border-rose-400/40 bg-rose-500/25 text-rose-100'
                          : 'border-white/20 bg-black/40 text-zinc-100 hover:bg-black/60'
                      }`}
                    >
                      <Heart
                        className={`h-4 w-4 transition-transform ${
                          likes.liked ? 'scale-110 fill-rose-400 text-rose-400' : 'text-zinc-200'
                        }`}
                      />
                      <span>{likes.count}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleShare()}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-xl transition active:scale-95 sm:h-11 sm:w-11 sm:hover:bg-black/60"
                      aria-label="Share collection"
                      title={copiedLink ? 'Link copied' : 'Share collection'}
                    >
                      {copiedLink ? <Check className="h-4 w-4 text-emerald-400" /> : <Share2 className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="relative z-10 flex min-h-[280px] items-end p-4 sm:min-h-[390px] sm:p-8">
                  <div className="w-full max-w-3xl">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-black/50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-200 backdrop-blur-md">
                        <Globe2 className="h-3.5 w-3.5 text-emerald-400" />
                        {list.visibility === 'public' ? 'Public Collection' : 'Unlisted Collection'}
                      </span>

                      <Link
                        to={`/members/${ownerUid}`}
                        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/50 py-1 pl-1.5 pr-3 text-[11px] font-semibold text-zinc-200 backdrop-blur-md transition hover:border-white/25 hover:text-white"
                      >
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-zinc-900">
                          {owner?.avatarUrl ? (
                            <img src={owner.avatarUrl} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
                          ) : (
                            <User className="h-3 w-3 text-zinc-400" />
                          )}
                        </span>
                        <span className="max-w-[170px] truncate sm:max-w-[240px]">
                          {owner?.displayName || 'Cinescape Member'}
                        </span>
                        {isFounderUid(ownerUid) && <FounderBadge size="sm" />}
                      </Link>
                    </div>

                    <h1 className="break-words text-2xl font-black tracking-tight sm:text-5xl">{list.name}</h1>

                    <p className="mt-1 line-clamp-2 max-w-xl text-xs text-zinc-300 sm:mt-2 sm:line-clamp-none sm:text-sm">
                      {list.description || 'A curated collection of films and series shared on Cinescape.'}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[10px] font-bold sm:mt-4 sm:gap-2">
                      <span className="rounded-full border border-white/10 bg-black/50 px-2.5 py-1 backdrop-blur-md sm:py-1.5">
                        {titles.length} {titles.length === 1 ? 'Title' : 'Titles'}
                      </span>
                      <span className="rounded-full border border-white/10 bg-black/50 px-2.5 py-1 backdrop-blur-md sm:py-1.5">
                        {stats.movies} Films
                      </span>
                      <span className="rounded-full border border-white/10 bg-black/50 px-2.5 py-1 backdrop-blur-md sm:py-1.5">
                        {stats.series} Series
                      </span>
                      {stats.totalRuntime > 0 && (
                        <span className="rounded-full border border-white/10 bg-black/50 px-2.5 py-1 backdrop-blur-md sm:py-1.5">
                          {formatRuntime(stats.totalRuntime)}
                        </span>
                      )}
                      {stats.average > 0 && (
                        <span className="flex items-center gap-1 rounded-full border border-white/10 bg-black/50 px-2.5 py-1 text-amber-300 backdrop-blur-md sm:py-1.5">
                          <Star className="h-3 w-3 fill-amber-300" />
                          {stats.average.toFixed(1)}
                        </span>
                      )}
                    </div>

                    {likeError && (
                      <p role="alert" className="mt-2.5 text-xs font-medium text-rose-300">
                        {likeError}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2.5 sm:mt-5 sm:flex-row sm:items-center sm:gap-3">
                <div
                  className="relative flex min-h-11 flex-1 items-center overflow-hidden rounded-xl border bg-white/[0.045] shadow-[inset_0_1px_1px_rgba(255,255,255,.05)] backdrop-blur-2xl transition-all duration-200 sm:min-h-12 sm:rounded-2xl"
                  style={{
                    borderColor: isSearchFocused
                      ? hexToRgba(derivedAccent, 0.55)
                      : searchQuery
                        ? hexToRgba(derivedAccent, 0.24)
                        : 'rgba(255,255,255,.10)',
                    boxShadow: isSearchFocused
                      ? `0 0 0 3px ${hexToRgba(derivedAccent, 0.09)}, inset 0 1px 1px rgba(255,255,255,.06)`
                      : 'inset 0 1px 1px rgba(255,255,255,.05)',
                  }}
                >
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 transition-colors"
                    style={{ color: isSearchFocused || searchQuery ? derivedAccent : '#71717a' }}
                  />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onFocus={() => setIsSearchFocused(true)}
                    onBlur={() => setIsSearchFocused(false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setSearchQuery('');
                      }
                    }}
                    placeholder="Search this collection..."
                    className="h-full min-w-0 flex-1 bg-transparent py-2.5 pl-10 pr-11 text-xs text-white outline-none placeholder:text-zinc-600 sm:py-3 sm:text-sm"
                  />
                  <AnimatePresence initial={false}>
                    {searchQuery && (
                      <motion.button
                        type="button"
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.055] text-zinc-400 transition hover:bg-white/[0.10] hover:text-white active:scale-90 sm:right-2.5 sm:h-8 sm:w-8"
                        aria-label="Clear search"
                      >
                        <X className="h-3.5 w-3.5" />
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>

                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <div className="flex flex-1 items-center rounded-xl border border-white/15 bg-white/[0.08] p-1 shadow-[inset_0_1px_1px_rgba(255,255,255,0.25),0_10px_28px_rgba(0,0,0,0.24)] backdrop-blur-3xl sm:flex-initial sm:rounded-2xl">
                    {([
                      ['all', 'All', Layers],
                      ['movie', 'Films', Clapperboard],
                      ['tv', 'Series', Tv],
                    ] as const).map(([value, label, Icon]) => {
                      const active = filterType === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setFilterType(value)}
                          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-all duration-300 active:scale-95 sm:flex-initial sm:gap-2 sm:px-4 sm:text-xs ${
                            active
                              ? 'text-white'
                              : 'border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-white'
                          }`}
                          style={
                            active
                              ? {
                                  borderColor: hexToRgba(derivedAccent, 0.44),
                                  background: `linear-gradient(180deg, ${mixHex(derivedAccent, '#ffffff', 0.12)} 0%, ${derivedAccent} 48%, ${mixHex(derivedAccent, '#000000', 0.22)} 100%)`,
                                  boxShadow: `0 4px 15px ${hexToRgba(derivedAccent, 0.34)}, inset 0 1px 1px rgba(255,255,255,.38)`,
                                }
                              : undefined
                          }
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowSortMenu((prev) => !prev)}
                      className={`flex h-10 items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold backdrop-blur-2xl transition active:scale-[0.98] sm:h-11 sm:text-xs ${
                        showSortMenu
                          ? 'border-white/20 bg-white/[0.12] text-white'
                          : 'border-white/10 bg-white/[0.06] text-zinc-300 hover:bg-white/[0.09] hover:text-white'
                      }`}
                    >
                      <span className="max-w-[110px] truncate sm:max-w-none">
                        {SORT_OPTIONS.find((option) => option.value === sortBy)?.label}
                      </span>
                      <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${showSortMenu ? 'rotate-180' : ''}`} />
                    </button>

                    <AnimatePresence>
                      {showSortMenu && (
                        <>
                          <div className="fixed inset-0 z-30" onClick={() => setShowSortMenu(false)} />
                          <motion.div
                            initial={{ opacity: 0, y: -6, scale: 0.97 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -6, scale: 0.97 }}
                            className="absolute right-0 top-12 z-40 w-48 overflow-hidden rounded-2xl border border-white/15 bg-zinc-950/95 p-1.5 shadow-[0_24px_70px_rgba(0,0,0,0.75)] backdrop-blur-3xl"
                          >
                            {SORT_OPTIONS.map((option) => {
                              const selected = sortBy === option.value;
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  onClick={() => {
                                    setSortBy(option.value);
                                    setShowSortMenu(false);
                                  }}
                                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold transition hover:bg-white/[0.07]"
                                  style={
                                    selected
                                      ? {
                                          background: hexToRgba(derivedAccent, 0.14),
                                          color: '#ffffff',
                                        }
                                      : { color: '#d4d4d8' }
                                  }
                                >
                                  <span>{option.label}</span>
                                  {selected && <Check className="h-3.5 w-3.5" style={{ color: derivedAccent }} />}
                                </button>
                              );
                            })}
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewMode((mode) => (mode === 'grid' ? 'list' : 'grid'))}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-zinc-900/70 text-zinc-300 transition hover:text-white sm:h-11 sm:w-11"
                    title={viewMode === 'grid' ? 'List view' : 'Grid view'}
                  >
                    {viewMode === 'grid' ? <List className="h-4 w-4" /> : <Grid3X3 className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {availableGenres.length > 0 && (
                <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  <button
                    type="button"
                    onClick={() => setSelectedGenre('all')}
                    className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition ${
                      selectedGenre === 'all'
                        ? 'text-white'
                        : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
                    }`}
                    style={
                      selectedGenre === 'all'
                        ? {
                            borderColor: hexToRgba(derivedAccent, 0.35),
                            background: hexToRgba(derivedAccent, 0.15),
                          }
                        : undefined
                    }
                  >
                    All genres
                  </button>
                  {availableGenres.map((genre) => {
                    const active = selectedGenre === genre;
                    return (
                      <button
                        key={genre}
                        type="button"
                        onClick={() => setSelectedGenre(active ? 'all' : genre)}
                        className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition ${
                          active
                            ? 'text-white'
                            : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
                        }`}
                        style={
                          active
                            ? {
                                borderColor: hexToRgba(derivedAccent, 0.35),
                                background: hexToRgba(derivedAccent, 0.15),
                              }
                            : undefined
                        }
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
              )}

              <div
                className="mt-2 h-px w-full opacity-70"
                style={{ background: `linear-gradient(90deg, ${hexToRgba(derivedAccent, 0.7)}, transparent 72%)` }}
              />

              {filteredTitles.length ? (
                viewMode === 'grid' ? (
                  <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6 sm:mt-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-7 md:grid-cols-4 lg:grid-cols-5">
                    {filteredTitles.map((title) => (
                      <motion.article
                        key={`${title.type}-${title.id}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        whileHover={{ y: -3 }}
                        className="group relative min-w-0 rounded-2xl border border-zinc-900 bg-zinc-950 shadow-md transition hover:border-zinc-800 hover:shadow-[0_14px_34px_rgba(0,0,0,0.42)]"
                      >
                        <Link
                          to={mediaRoutePath(title.type === 'tv' ? 'tv' : 'movie', normalizeMediaRouteId(title.id))}
                          className="block"
                        >
                          <div className="relative aspect-[2/3] overflow-hidden rounded-t-2xl bg-zinc-900">
                            <PosterImage
                              src={title.poster || ''}
                              size="w342"
                              alt={title.title}
                              fallbackLabel="Missing poster"
                              sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 18vw"
                              imageClassName="transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                            />
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-20 bg-gradient-to-t from-black/60 to-transparent" />
                            <span className="pointer-events-none absolute left-2 top-2 z-20 flex items-center gap-1 rounded-lg border border-white/10 bg-black/70 px-2 py-1 text-[9px] font-black text-white backdrop-blur-md">
                              <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                              {title.voteAverage > 0 ? title.voteAverage.toFixed(1) : '—'}
                            </span>
                            <span className="pointer-events-none absolute right-2 top-2 z-20 rounded-lg border border-white/10 bg-black/70 p-1.5 backdrop-blur-md">
                              {title.type === 'tv' ? (
                                <Tv className="h-3 w-3 text-cyan-300" />
                              ) : (
                                <Clapperboard className="h-3 w-3 text-red-500" />
                              )}
                            </span>
                          </div>

                          <div className="px-3 pb-3 pt-2.5">
                            <h2 className="line-clamp-1 text-xs font-bold tracking-tight text-zinc-200 transition group-hover:text-white sm:text-sm">
                              {title.title}
                            </h2>
                            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-500">
                              <span>{yearOf(title.releaseYear)}</span>
                              {title.runtimeMinutes > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{formatRuntime(title.runtimeMinutes)}</span>
                                </>
                              )}
                            </div>
                            {title.genres.length > 0 && (
                              <div className="mt-2 flex min-h-[20px] flex-wrap gap-1">
                                {title.genres.slice(0, 2).map((genre) => (
                                  <span
                                    key={genre}
                                    className="rounded-md border border-zinc-800/70 bg-zinc-900 px-2 py-0.5 text-[9px] font-medium text-zinc-500"
                                  >
                                    {genre}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </Link>
                      </motion.article>
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 space-y-2.5 sm:mt-6">
                    {filteredTitles.map((title) => (
                      <motion.article
                        key={`${title.type}-${title.id}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.24 }}
                      >
                        <Link
                          to={mediaRoutePath(title.type === 'tv' ? 'tv' : 'movie', normalizeMediaRouteId(title.id))}
                          className="group relative flex min-h-[96px] items-center gap-3 overflow-hidden rounded-[18px] border border-white/[0.055] bg-[#08090b]/95 px-2.5 py-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.18)] transition-all duration-300 hover:border-white/[0.10] hover:bg-[#0b0c0f] sm:min-h-[102px] sm:gap-3.5 sm:px-3"
                        >
                          <div className="relative h-[80px] w-[56px] shrink-0 overflow-hidden rounded-[12px] border border-white/[0.08] bg-zinc-900 shadow-[0_7px_18px_rgba(0,0,0,.30)] transition-transform duration-300 group-hover:scale-[1.02] sm:h-[82px] sm:w-[57px]">
                            <PosterImage
                              src={title.poster || ''}
                              size="w342"
                              alt={title.title}
                              fallbackLabel="Missing poster"
                            />
                          </div>

                          <div className="flex min-w-0 flex-1 flex-col justify-center text-left">
                            <h3 className="truncate text-[13px] font-extrabold tracking-[-0.01em] text-zinc-100 transition-colors group-hover:text-white sm:text-sm">
                              {title.title}
                            </h3>
                            <div className="mt-1 flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[9px] font-medium text-zinc-500 sm:text-[10px]">
                              <span>{yearOf(title.releaseYear)}</span>
                              {title.runtimeMinutes > 0 && (
                                <>
                                  <span className="text-zinc-700">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Clock3 className="h-2.5 w-2.5 stroke-[1.8] text-zinc-600 sm:h-3 sm:w-3" />
                                    {formatRuntime(title.runtimeMinutes)}
                                  </span>
                                </>
                              )}
                              {title.voteAverage > 0 && (
                                <>
                                  <span className="text-zinc-700">·</span>
                                  <span>{title.voteAverage.toFixed(1)} TMDB</span>
                                </>
                              )}
                            </div>
                            {title.genres.length > 0 && (
                              <div className="mt-1.5 flex min-h-[18px] items-center gap-1 overflow-hidden">
                                {title.genres.slice(0, 3).map((genre) => (
                                  <span
                                    key={genre}
                                    className="max-w-[92px] truncate rounded-md border border-white/[0.045] bg-white/[0.035] px-2 py-[3px] text-[8px] font-medium text-zinc-500 sm:max-w-[120px] sm:text-[9px]"
                                  >
                                    {genre}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="ml-auto flex shrink-0 items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-semibold text-zinc-300">
                              {title.type === 'tv' ? (
                                <Tv className="h-3 w-3 text-cyan-300" />
                              ) : (
                                <Clapperboard className="h-3 w-3 text-red-500" />
                              )}
                              <span className="hidden sm:inline">{title.type === 'tv' ? 'Series' : 'Film'}</span>
                            </span>
                          </div>
                        </Link>
                      </motion.article>
                    ))}
                  </div>
                )
              ) : (
                <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.025] px-4 py-12 text-center sm:mt-6 sm:rounded-3xl sm:px-6 sm:py-16">
                  <Search className="mx-auto mb-2 h-7 w-7 text-zinc-700 sm:mb-3 sm:h-8 sm:w-8" />
                  <h2 className="text-sm font-black text-zinc-200 sm:text-lg">
                    {titles.length ? 'No titles match your filters' : 'This collection is empty'}
                  </h2>
                  <p className="mt-1 text-[11px] text-zinc-500 sm:text-xs">
                    {titles.length
                      ? 'Try clearing your search or switching back to All titles.'
                      : 'The owner hasn’t added any films or series here yet.'}
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-4 rounded-xl px-4 py-2 text-xs font-black transition hover:brightness-110"
                      style={{ background: hexToRgba(derivedAccent, 0.16), color: derivedAccent }}
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              )}
            </>
          )
        )}
        {!loading && !unavailable && (
          <section aria-label="Comments" className="mt-6 rounded-[22px] border border-white/10 bg-white/[0.03] p-4 backdrop-blur-2xl sm:mt-8 sm:rounded-[26px] sm:p-6">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-zinc-400" aria-hidden="true" />
              <h2 className="text-sm font-black text-zinc-100 sm:text-base">Comments</h2>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-bold tabular-nums text-zinc-400">{comments.length}</span>
            </div>

            {user?.uid ? (
              <form onSubmit={(event) => void handleComment(event)} className="mt-3">
                <label htmlFor="shared-list-comment" className="sr-only">Write a comment</label>
                <textarea
                  id="shared-list-comment"
                  value={commentText}
                  onChange={(event) => setCommentText(event.target.value.slice(0, 500))}
                  rows={3}
                  placeholder="Share your thoughts on this collection…"
                  className="w-full resize-none rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-white/25"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] tabular-nums text-zinc-500">{commentText.length}/500</span>
                  <button
                    type="submit"
                    disabled={commentBusy || !commentText.trim()}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-zinc-900 transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {commentBusy ? 'Posting…' : 'Post comment'}
                  </button>
                </div>
              </form>
            ) : (
              <p className="mt-3 text-xs text-zinc-400">
                <Link to="/login" className="font-semibold text-white underline decoration-white/25 underline-offset-2">Sign in</Link> to like and comment on this collection.
              </p>
            )}

            {commentError && <p role="alert" className="mt-2 text-xs font-medium text-rose-300">{commentError}</p>}

            {comments.length > 0 ? (
              <ol className="mt-4 divide-y divide-white/[0.06]">
                {comments.map((comment) => (
                  <li key={comment.id} className="flex items-start gap-3 py-3 first:pt-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-zinc-900">
                      {comment.avatarUrl ? (
                        <img src={comment.avatarUrl} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
                      ) : (
                        <User className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link to={'/members/' + comment.authorUid} className="truncate text-xs font-bold text-zinc-100 hover:text-white">{comment.authorName}</Link>
                        {isFounderUid(comment.authorUid) && <FounderBadge size="sm" />}
                        {commentTime(comment.createdAt) && <span className="text-[10px] text-zinc-500">{commentTime(comment.createdAt)}</span>}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-zinc-300">{comment.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 text-xs text-zinc-500">No comments yet. Be the first to comment.</p>
            )}
          </section>
        )}
      </main>
    </div>
  );
};

export default SharedList;