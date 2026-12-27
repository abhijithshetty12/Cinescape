import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { memberPath, readMemberUid , mediaRoutePath } from '../utils/routes.ts';
import {
  Activity as ActivityIcon,
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ExternalLink,
  Film,
  Link2,
  ListVideo,
  MapPin,
  Star,
  Tv,
  Users,
} from 'lucide-react';
import ActivityFeedList from '../components/ActivityFeedList.tsx';
import EmptyState from '../components/EmptyState.tsx';
import PosterImage from '../components/PosterImage.tsx';
import UserAvatar from '../components/UserAvatar.tsx';
import FounderBadge from '../components/FounderBadge.tsx';
import FounderPicks from '../components/FounderPicks.tsx';
import CreatorNote from '../components/CreatorNote.tsx';
import { isFounderUid } from '../config/founder.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  findMemberUidByName,
  followUser,
  FollowingRecord,
  getPublicProfile,
  PublicProfileRecord,
  SharedListDirectoryRecord,
  SocialActivity,
  subscribeFollowing,
  subscribeMemberFeed,
  subscribeMemberPublicCollections,
  unfollowUser,
} from '../services/socialService.ts';

type MemberTab = 'lists' | 'activity' | 'watched';
type WatchedType = 'movie' | 'tv';

type MediaCardItem = {
  id: string;
  title: string;
  posterPath: string;
  mediaType: 'movie' | 'tv';
  year?: string;
  watchedDate?: unknown;
};

const timestamp = (value: unknown) => {
  if (value instanceof Date) return value.getTime();
  if (typeof (value as { toMillis?: unknown })?.toMillis === 'function') return (value as { toMillis: () => number }).toMillis();
  if (typeof (value as { toDate?: unknown })?.toDate === 'function') return (value as { toDate: () => Date }).toDate().getTime();
  return 0;
};

const imageUrl = (value: string) => {
  if (!value) return '';
  if (/^(https?:|data:)/i.test(value)) return value;
  return 'https://image.tmdb.org/t/p/w1280' + (value.startsWith('/') ? value : '/' + value);
};

const normalizeMediaRouteId = (value: unknown) => String(value ?? '').replace(/^(movie|tv)[-_]/i, '');

const toList = <T,>(value: unknown): T[] => {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === 'object') return Object.values(value as Record<string, T>);
  return [];
};

const isSocialProfileLink = (item: { label: string; url: string }) => {
  const label = item.label.trim().toLowerCase();
  const url = item.url.trim();
  return label === 'instagram' || label === 'x' || /^https?:\/\/(www\.)?(instagram\.com|x\.com|twitter\.com)\//i.test(url);
};

const normalizeMediaItems = (value: unknown, fallbackType: 'movie' | 'tv'): MediaCardItem[] =>
  toList<Record<string, unknown>>(value)
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const rawType = item.mediaType ?? item.type;
      const mediaType: 'movie' | 'tv' = rawType === 'tv' ? 'tv' : rawType === 'movie' ? 'movie' : fallbackType;
      const rawYear = String(item.year ?? item.releaseYear ?? item.releaseDate ?? '').trim();
      return {
        id: String(item.id ?? item.movieId ?? item.mediaId ?? ''),
        title: String(item.title ?? item.name ?? 'Untitled'),
        posterPath: String(item.posterPath ?? item.poster ?? item.poster_path ?? ''),
        mediaType,
        year: rawYear ? rawYear.slice(0, 4) : '',
        watchedDate: item.watchedDate,
      };
    })
    .filter((item) => Boolean(item.id || item.title));

const MemberProfile: React.FC<{ routeUid?: string }> = ({ routeUid }) => {
  const { uid: uidParam = '' } = useParams();
  const uid = routeUid || readMemberUid(uidParam);
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const { user } = useAuth();
  const [profile, setProfile] = useState<PublicProfileRecord | null>(null);
  const [following, setFollowing] = useState<FollowingRecord[]>([]);
  const [publicLists, setPublicLists] = useState<SharedListDirectoryRecord[]>([]);
  const [events, setEvents] = useState<SocialActivity[]>([]);
  const [feedError, setFeedError] = useState('');
  const [feedRevision, setFeedRevision] = useState(0);
  const [tab, setTab] = useState<MemberTab>('lists');
  const [watchedType, setWatchedType] = useState<WatchedType>('movie');
  const [portraitCreditsOpen, setPortraitCreditsOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isSelf = Boolean(user?.uid) && user?.uid === uid;
  const isFounder = isFounderUid(uid);

  useEffect(() => {
    if (isSelf) navigate('/profile', { replace: true });
  }, [isSelf, navigate]);

  useEffect(() => {
    if (!profile?.displayName || isSelf) return;
    const canonical = memberPath(profile.displayName);
    if (!canonical || window.location.pathname === canonical) return;
    let active = true;
    void findMemberUidByName(canonical.split('/').pop() || '').then((resolved) => {
      if (active && resolved === uid) navigate(canonical, { replace: true });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [uid, profile, isSelf, navigate]);

  useEffect(() => {
    let active = true;
    setFeedError('');
    setLoading(true);
    setPortraitCreditsOpen(false);
    setLinksOpen(false);
    void getPublicProfile(uid).then((record) => {
      if (!active) return;
      setProfile(record);
      if (record) {
        const recordData = record as PublicProfileRecord & Record<string, unknown>;
        const films = normalizeMediaItems(recordData.topFiveFilms ?? recordData.topFiveMovies, 'movie');
        const shows = normalizeMediaItems(recordData.topFiveShows ?? recordData.topFiveSeries, 'tv');
        if (!films.length && shows.length) setWatchedType('tv');
      }
    }).catch(() => {
      if (active) setProfile(null);
    }).finally(() => {
      if (active) setLoading(false);
    });
    const feedStop = subscribeMemberFeed(uid, (items) => {
      if (!active) return;
      setEvents(items);
      setFeedError('');
    }, (feedFailure) => {
      if (!active) return;
      const code = String((feedFailure as { code?: string })?.code || '').trim();
      setEvents([]);
      setFeedError('Could not load this member activity feed.' + (code ? ' (' + code + ')' : '') + ' Check your connection and try again.');
    });
    const listsStop = subscribeMemberPublicCollections(uid, (lists) => {
      if (active) setPublicLists(lists);
    }, () => { if (active) setPublicLists([]); });
    return () => { active = false; feedStop(); listsStop(); };
  }, [uid, feedRevision]);

  useEffect(() => {
    if (!user?.uid) return;
    return subscribeFollowing(user.uid, setFollowing, () => setFollowing([]));
  }, [user?.uid]);

  const isFollowing = useMemo(() => following.some((entry) => entry.ownerUid === uid), [following, uid]);

  const { socialItems, customProfileLinks } = useMemo(() => {
    if (!profile) return { socialItems: [], customProfileLinks: [] };
    const profileRecord = profile as PublicProfileRecord & Record<string, unknown>;
    const rawLinks = Array.isArray(profile.profileLinks) ? profile.profileLinks : [];
    const savedSocials = profileRecord.socialHandles && typeof profileRecord.socialHandles === 'object'
      ? (profileRecord.socialHandles as Record<string, unknown>)
      : {};

    const extractHandle = (pattern: RegExp) => {
      const match = rawLinks.find((item) => pattern.test(item.url.trim()));
      return match ? match.url.replace(/^https?:\/\/(www\.)?[^/]+\//i, '').replace(/\/+$/, '').replace(/^@/, '') : '';
    };

    const socials: Array<{ label: 'Instagram' | 'X'; url: string; handle: string }> = [];
    const igHandle = String(savedSocials.instagram || extractHandle(/^https?:\/\/(www\.)?instagram\.com\//i) || '').replace(/^@/, '').trim();
    if (igHandle) {
      socials.push({ label: 'Instagram', url: `https://instagram.com/${igHandle}`, handle: igHandle });
    } else {
      const igLink = rawLinks.find((item) => item.label.trim().toLowerCase() === 'instagram' || /^https?:\/\/(www\.)?instagram\.com\//i.test(item.url.trim()));
      if (igLink) socials.push({ label: 'Instagram', url: igLink.url, handle: extractHandle(/^https?:\/\/(www\.)?instagram\.com\//i) });
    }

    const xHandle = String(savedSocials.x || extractHandle(/^https?:\/\/(www\.)?(x\.com|twitter\.com)\//i) || '').replace(/^@/, '').trim();
    if (xHandle) {
      socials.push({ label: 'X', url: `https://x.com/${xHandle}`, handle: xHandle });
    } else {
      const xLink = rawLinks.find((item) => item.label.trim().toLowerCase() === 'x' || /^https?:\/\/(www\.)?(x\.com|twitter\.com)\//i.test(item.url.trim()));
      if (xLink) socials.push({ label: 'X', url: xLink.url, handle: extractHandle(/^https?:\/\/(www\.)?(x\.com|twitter\.com)\//i) });
    }

    return {
      socialItems: socials,
      customProfileLinks: rawLinks.filter((item) => !isSocialProfileLink(item)),
    };
  }, [profile]);

  const toggleFollow = async () => {
    if (!user?.uid || !profile || isSelf || busy) return;
    setBusy(true);
    setError('');
    try {
      if (isFollowing) {
        await unfollowUser(user.uid, uid);
        setProfile((current) => current ? { ...current, followersCount: Math.max(0, Number(current.followersCount || 0) - 1) } : current);
      } else {
        await followUser(user.uid, uid);
        setProfile((current) => current ? { ...current, followersCount: Number(current.followersCount || 0) + 1 } : current);
      }
    } catch {
      setError(isFollowing ? 'Could not unfollow this member.' : 'Could not follow this member.');
    } finally {
      setBusy(false);
    }
  };

  const pageFontClass = "font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Helvetica_Neue',sans-serif] antialiased";

  if (isSelf) return <main className={`min-h-[100dvh] bg-black ${pageFontClass}`} aria-label="Opening your profile" />;
  if (loading) return <main className={`min-h-[100dvh] bg-black px-4 pt-28 text-center text-xs text-zinc-500 ${pageFontClass}`}>Loading member profile…</main>;
  if (!profile) return <main className={`min-h-[100dvh] bg-black px-4 pt-28 ${pageFontClass}`}><div className="mx-auto max-w-xl"><EmptyState icon={<Users className="h-5 w-5" />} title="Member profile unavailable" description="This member may have a private profile, or the profile could not be found." action={<Link to="/activity?section=members" className="rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-zinc-200">Back to Members</Link>} /></div></main>;

  const profileData = profile as PublicProfileRecord & Record<string, unknown>;
  const showcase = isSelf || profile.profileVisibility !== 'private' || profile.showcaseEnabled === true;
  const scene = showcase ? imageUrl(profile.profileBannerUrl || '') : '';
  const favouriteFallback = normalizeMediaItems(profile.favouriteMedia, watchedType).filter((item) => item.mediaType === watchedType);
  const topFiveFilms = normalizeMediaItems(profileData.topFiveFilms ?? profileData.topFiveMovies, 'movie');
  const topFiveShows = normalizeMediaItems(profileData.topFiveShows ?? profileData.topFiveSeries, 'tv');
  const topFive = (watchedType === 'movie' ? topFiveFilms : topFiveShows).length
    ? (watchedType === 'movie' ? topFiveFilms : topFiveShows)
    : favouriteFallback.slice(0, 5);
  const topFiveActors = toList<{ id: string | number; name: string; profilePath?: string }>(profile.topFiveActors);
  const highestRated = toList<{ id: string | number; title: string; rating: number }>(profile.highestRated);
  const watched = normalizeMediaItems(profile.recentlyWatched, watchedType)
    .filter((item) => item.mediaType === watchedType)
    .sort((left, right) => timestamp(right.watchedDate) - timestamp(left.watchedDate));
  const activitySource = events.length
    ? events
    : publicLists.map((list) => ({
      id: 'list-' + list.folderId,
      type: 'list_shared',
      folderId: list.folderId,
      title: list.listName,
      listName: list.listName,
      actorUid: uid,
      actorName: profile.displayName || '',
      createdAt: list.updatedAt,
    } as unknown as SocialActivity));
  const recentActivity = [...activitySource].sort((left, right) => timestamp(right.createdAt) - timestamp(left.createdAt)).slice(0, 16);

  const countLabel = (count: unknown) => {
    const value = Math.max(0, Number(count) || 0);
    return value === 1 ? '1 title' : value + ' titles';
  };

  const stats = [
    ['SEEN', String(profile.seenCount || 0)],
    ['VERDICTS', String(profile.verdictCount || 0)],
    ['QUEUED', String(profile.queuedCount || 0)],
    ['AVG VERDICT', Number(profile.averageRating || 0).toFixed(1)],
  ];

  const titleCard = (item: MediaCardItem, key: string) => {
    const routeType = item.mediaType === 'tv' ? 'tv' : 'movie';
    const routeId = normalizeMediaRouteId(item.id);
    return (
      <Link
        key={key}
        to={mediaRoutePath(routeType, routeId)}
        className="group block w-[132px] min-w-0 shrink-0 snap-start overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.035] transition-colors duration-200 hover:border-white/[0.18] sm:w-auto"
      >
        <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
          <PosterImage
            src={item.posterPath}
            size="w342"
            alt={item.title}
            fallbackLabel="Missing poster"
            sizes="(max-width: 640px) 132px, (max-width: 1024px) 22vw, 16vw"
            imageClassName="transition duration-500 group-hover:scale-105"
          />
        </div>
        <div className="p-2.5">
          <p className="line-clamp-1 text-xs font-semibold text-zinc-200 group-hover:text-white">{item.title}</p>
          {item.year && <p className="mt-1 text-[10px] text-zinc-500">{item.year}</p>}
        </div>
      </Link>
    );
  };

  const tabButton = (active: boolean) => active
    ? 'min-h-10 rounded-xl bg-white px-4 text-xs sm:text-sm font-semibold tracking-wide text-zinc-900 shadow-[0_2px_10px_rgba(0,0,0,0.35)] transition-colors duration-200 focus-ring sm:min-w-[132px]'
    : 'min-h-10 rounded-xl px-4 text-xs sm:text-sm font-semibold tracking-wide text-zinc-400 transition-colors duration-200 hover:text-zinc-200 focus-ring sm:min-w-[132px]';

  const profileTabs: Array<[MemberTab, string, typeof ListVideo]> = profile.profileVisibility === 'private'
    ? [
      ['lists', 'Lists', ListVideo],
      ['watched', 'Recently Watched', Film],
    ]
    : [
      ['lists', 'Lists', ListVideo],
      ['activity', 'Activity', ActivityIcon],
      ['watched', 'Recently Watched', Film],
    ];

  return (
    <main className={`relative min-h-[100dvh] overflow-x-clip bg-black pb-16 text-white ${pageFontClass}`}>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[420px] overflow-hidden lg:h-[480px]">
        {scene
          ? <div className="absolute inset-0 bg-cover bg-no-repeat" style={{ backgroundImage: `url("${scene}")`, backgroundPosition: `center ${profile.profileScenePosition || 'center'}` }} />
          : <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_60%_10%,rgba(220,38,38,0.65),transparent_65%),linear-gradient(130deg,#5f1717,#100607)]" />}
        <div className="absolute inset-0 bg-gradient-to-b from-black/5 via-black/25 via-55% to-black" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-7xl px-3 pb-14 pt-4 sm:px-6 sm:pt-7">
        <Link to="/activity?section=members" className="mb-4 inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-zinc-400 transition-colors hover:text-white focus-ring">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Members
        </Link>

        <section className="relative mb-6 pt-[200px] sm:pt-32 lg:pt-36">
          <div className={`relative grid rounded-[26px] border border-white/10 bg-[#050505]/95 shadow-[0_25px_90px_rgba(0,0,0,.5)] backdrop-blur-2xl lg:grid-cols-[280px_minmax(0,1fr)]${isFounder ? ' founder-frame' : ''}`}>
            <aside className="relative min-w-0 rounded-t-[26px] border-b border-white/10 px-4 pb-6 sm:px-6 lg:rounded-l-[26px] lg:rounded-tr-none lg:border-b-0 lg:border-r lg:px-5 lg:pb-6">
              <div className="relative z-20 -mt-24 mb-1 w-[112px] [perspective:900px] sm:-mt-28 sm:w-32 lg:mx-auto lg:-mt-28 lg:w-[174px]">
                <motion.div
                  initial={false}
                  animate={{
                    rotateY: portraitCreditsOpen ? -7 : 0,
                    rotateX: portraitCreditsOpen ? 3 : 0,
                    y: portraitCreditsOpen ? -5 : 0,
                  }}
                  whileHover={reducedMotion ? undefined : { rotateY: -9, rotateX: 5, y: -7, scale: 1.025 }}
                  whileTap={reducedMotion ? undefined : { scale: 0.975 }}
                  transition={{ type: 'spring', stiffness: 210, damping: 20 }}
                  className="group relative [transform-style:preserve-3d]"
                >
                  <div className="pointer-events-none absolute -inset-3 rounded-2xl bg-gradient-to-br from-amber-300/25 via-red-500/10 to-transparent blur-xl transition-opacity duration-500 group-hover:opacity-100" />
                  <div
                    className="relative overflow-hidden bg-[#17100c] shadow-[7px_15px_0_-7px_#493020,12px_25px_36px_rgba(0,0,0,.85),inset_0_1px_0_rgba(255,230,180,.5)]"
                    style={{ clipPath: 'polygon(0 0,100% 0,100% 42%,94% 46%,94% 54%,100% 58%,100% 100%,0 100%,0 58%,6% 54%,6% 46%,0 42%)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setPortraitCreditsOpen((value) => !value)}
                      aria-expanded={portraitCreditsOpen}
                      aria-label={portraitCreditsOpen ? 'Hide ticket holder' : 'Reveal ticket holder'}
                      className="relative block w-full overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    >
                      <div className="flex h-[19px] items-center justify-between gap-1 border-b border-dashed border-amber-200/45 bg-[#20140e] px-2 font-mono text-[6px] font-bold tracking-[.08em] text-amber-100 sm:h-[23px] sm:text-[8px]">
                        <span>CINESCAPE</span>
                        <span>ADMIT ONE</span>
                      </div>
                      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#120e0c]">
                        <UserAvatar
                          name={profile.displayName}
                          photo={profile.avatarUrl}
                          mode={profile.avatarUrl ? 'google' : 'initial'}
                          className="absolute inset-0 h-full w-full rounded-none text-6xl transition-transform duration-700 group-hover:scale-[1.06]"
                        />
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-black/10" />
                        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[.10] mix-blend-screen [background:repeating-linear-gradient(110deg,transparent_0px,transparent_3px,rgba(255,245,210,.3)_4px,transparent_5px)]" />
                      </div>
                      <div className="flex h-[19px] items-center justify-between gap-1 border-t border-dashed border-amber-200/45 bg-[#20140e] px-2 font-mono text-[6px] font-semibold tracking-[.03em] text-amber-100 sm:h-[23px] sm:text-[7px]">
                        <span>PREMIERE PASS</span>
                        <span>01 / 01</span>
                      </div>
                      <div aria-hidden="true" className="pointer-events-none absolute inset-[2px] border border-amber-100/30" />
                      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-full w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-1000 group-hover:translate-x-[480%] motion-reduce:hidden" />
                    </button>
                  </div>

                  <AnimatePresence initial={false}>
                    {portraitCreditsOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0, y: -8 }}
                        animate={{ height: 'auto', opacity: 1, y: 0 }}
                        exit={{ height: 0, opacity: 0, y: -8 }}
                        transition={{ duration: 0.3 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-1 border-x border-b border-dashed border-amber-200/40 bg-[#21160f] px-2 py-3 text-center shadow-xl">
                          <p className="font-mono text-[8px] tracking-[.2em] text-amber-300">TICKET HOLDER</p>
                          <p className="mt-1 break-words text-xs font-bold text-white">{profile.displayName}</p>
                          {profile.username && <p className="mt-1 truncate text-[9px] text-amber-100/60">@{profile.username}</p>}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              </div>

              <div className="mt-5">
                <div className="min-w-0"><h1 className="break-words text-xl font-extrabold tracking-tight sm:text-2xl">{profile.displayName}</h1>{isFounder && <div className="mt-1.5"><FounderBadge showRole /></div>}</div>
                {profile.username && <p className="mt-0.5 truncate text-xs text-zinc-400">@{profile.username}</p>}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                  <span>{profile.followersCount || 0} followers</span>
                  <span aria-hidden="true" className="text-zinc-600">·</span>
                  <span>{profile.followingCount || 0} following</span>
                </div>
                {profile.memberSinceYear && <p className="mt-3 flex items-center gap-1.5 text-xs text-zinc-400"><CalendarDays className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />Member since {profile.memberSinceYear}</p>}
                {profile.location && <p className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-400"><MapPin className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />{profile.location}</p>}
                {profile.bio && <p className="mt-4 whitespace-pre-wrap text-xs leading-relaxed text-zinc-400">{profile.bio}</p>}

                {showcase && (socialItems.length > 0 || customProfileLinks.length > 0) && (
                  <div className="mt-4 flex flex-wrap items-center gap-2.5 pt-1">
                    {socialItems.map((item) => (
                      <a
                        key={item.label}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={item.handle ? `${item.label} (@${item.handle})` : item.label}
                        title={item.handle ? `${item.label} (@${item.handle})` : item.label}
                        className="group inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition-all duration-200 hover:scale-105 hover:border-white/25 hover:bg-white/[0.09] active:scale-95 focus-ring"
                      >
                        {item.label === 'Instagram' ? (
                          <img src="/insta-icon.png" alt="Instagram" className="h-6 w-6 object-contain opacity-80 transition-opacity group-hover:opacity-100" />
                        ) : (
                          <img src="/x-icon.png" alt="X" className="h-6 w-6 object-contain opacity-80 transition-opacity group-hover:opacity-100" />
                        )}
                      </a>
                    ))}

                    {customProfileLinks.length > 0 && (
                      <div className="relative w-fit max-w-full">
                        <button
                          type="button"
                          onClick={() => setLinksOpen((value) => !value)}
                          aria-expanded={linksOpen}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-zinc-200 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition hover:border-white/25 hover:bg-white/[0.09] active:scale-95 focus-ring"
                        >
                          <Link2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                          <span>Links</span>
                          <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-300">
                            {customProfileLinks.length}
                          </span>
                          <ChevronDown className={`h-3 w-3 text-zinc-400 transition-transform duration-200 ${linksOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </button>

                        <AnimatePresence>
                          {linksOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: -6, scale: 0.97 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -6, scale: 0.97 }}
                              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                              className="absolute left-0 top-full z-40 mt-2 w-[min(280px,calc(100vw-36px))] overflow-hidden rounded-2xl border border-white/15 bg-[#121215]/95 p-1.5 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)]"
                            >
                              {customProfileLinks.map((item, index) => (
                                <a
                                  key={`${item.url}-${index}`}
                                  href={item.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex min-h-10 items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
                                >
                                  <span className="min-w-0 truncate">{item.label}</span>
                                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
                                </a>
                              ))}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                )}

                {!isSelf && showcase && <button type="button" onClick={() => void toggleFollow()} disabled={busy} className={isFollowing ? 'mt-5 min-h-11 w-full rounded-full border border-white/12 bg-white/[0.06] px-5 text-xs font-semibold text-zinc-200 transition-colors hover:text-rose-100 disabled:opacity-50 focus-ring lg:w-auto' : 'mt-5 min-h-11 w-full rounded-full bg-white px-5 text-xs font-bold text-zinc-900 transition-colors hover:bg-zinc-200 disabled:opacity-50 focus-ring lg:w-auto'}>{busy ? 'Updating…' : isFollowing ? 'Following' : 'Follow'}</button>}
                {!isSelf && !showcase && <p className="mt-5 flex items-start gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-xs leading-relaxed text-zinc-400"><Users className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />This member keeps their profile private.</p>}
                {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}
              </div>
            </aside>

            <div className="min-w-0 rounded-b-[26px] lg:rounded-r-[26px] lg:rounded-bl-none">
              {showcase && <section className="grid grid-cols-2 gap-2 border-b border-white/10 p-4 sm:grid-cols-4 sm:p-6">
                {stats.map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3 backdrop-blur-xl"><p className="text-lg font-extrabold tabular-nums text-white sm:text-xl">{value}</p><p className="mt-1 text-[9px] font-semibold tracking-wider text-zinc-500 uppercase sm:text-[10px]">{label}</p></div>)}
              </section>}

              {showcase && <section className="border-b border-white/10 p-4 sm:p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="text-sm font-bold text-white">The Top Five</h2><p className="mt-0.5 text-xs text-zinc-500">Member-selected favourites</p></div>
                  <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 backdrop-blur-xl">
                    {(['movie', 'tv'] as const).map((kind) => <button key={kind} type="button" onClick={() => setWatchedType(kind)} aria-pressed={watchedType === kind} className={watchedType === kind ? 'min-h-8 rounded-full bg-white/15 px-4 text-xs font-semibold text-white transition-colors focus-ring' : 'min-h-8 rounded-full px-4 text-xs font-semibold text-zinc-500 transition-colors hover:text-white focus-ring'}>{kind === 'movie' ? 'Films' : 'Series'}</button>)}
                  </div>
                </div>
                {topFive.length
                  ? <div className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0 lg:grid-cols-5">{topFive.map((item, index) => titleCard(item, 'top-' + index))}</div>
                  : <p className="py-6 text-center text-xs text-zinc-500">No Top Five picks shared.</p>}
              </section>}

              {showcase && <section className="grid gap-6 p-4 sm:grid-cols-2 sm:p-6">
                <div>
                  <h2 className="mb-3 text-sm font-bold text-white">Top Five Talents</h2>
                  {topFiveActors.length
                    ? <div className="flex flex-wrap gap-2">{topFiveActors.map((talent) => <span key={talent.id} className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-white/5 py-1 pl-1 pr-3 text-xs text-zinc-300 backdrop-blur-xl">{talent.profilePath ? <img src={imageUrl(talent.profilePath)} alt="" className="h-7 w-7 rounded-full object-cover" /> : <Users className="ml-1 h-4 w-4 text-zinc-500" aria-hidden="true" />}<span className="truncate">{talent.name}</span></span>)}</div>
                    : <p className="text-xs text-zinc-500">No talents added.</p>}
                </div>
                <div>
                  <h2 className="mb-3 text-sm font-bold text-white">Highest Rated</h2>
                  {highestRated.length
                    ? <ol className="space-y-2">{highestRated.slice(0, 5).map((item) => <li key={item.id} className="flex items-center justify-between gap-2 text-xs"><span className="min-w-0 flex-1 truncate text-zinc-400">{item.title}</span><span className="inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums text-amber-400"><Star className="h-3 w-3 fill-current" aria-hidden="true" />{Number(item.rating || 0).toFixed(1)}</span></li>)}</ol>
                    : <p className="text-xs leading-relaxed text-zinc-500">No ratings shared.</p>}
                </div>
              </section>}
            </div>
          </div>
        </section>

        {showcase && isFounder && <div className="mt-6 space-y-4"><CreatorNote /><FounderPicks /></div>}

        <nav aria-label="Member profile sections" className="mt-4 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-white/[0.02] p-1 backdrop-blur-2xl sm:inline-flex">
          {profileTabs.map(([key, label, Icon]) => <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key} className={tabButton(tab === key)}><span className="flex items-center justify-center gap-2"><Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}</span></button>)}
        </nav>

        <motion.section
          key={tab}
          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="mt-4 min-h-64 rounded-[26px] border border-white/10 bg-white/[0.025] p-4 backdrop-blur-xl sm:p-6"
        >
          {tab === 'lists' && <div>
            <div className="mb-4 flex items-center gap-2"><ListVideo className="h-4 w-4 text-rose-400" aria-hidden="true" /><h2 className="text-sm font-bold text-white">Public Lists</h2></div>
            {publicLists.length
              ? <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">{publicLists.map((list) => {
                const image = imageUrl(list.coverImage || list.coverBackdrops?.[0] || '');
                return <Link key={list.folderId} to={'/shared-list/' + uid + '/' + list.folderId} className="group relative isolate flex min-h-40 w-[260px] shrink-0 snap-start items-end overflow-hidden rounded-[22px] border border-white/10 bg-zinc-900 p-4 transition-colors hover:border-white/20 sm:w-auto focus-ring">
                  {image && <img src={image} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-500 group-hover:scale-105" />}
                  <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black via-black/70 to-transparent" />
                  <div><span className="mb-1 inline-flex rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-100">{list.visibility || 'public'}</span><h3 className="text-sm font-bold text-white">{list.listName}</h3><p className="mt-1 line-clamp-2 text-xs text-zinc-300">{list.description}</p><p className="mt-2 text-[10px] text-zinc-400">{countLabel(list.itemCount)}</p></div>
                </Link>;
              })}</div>
              : <EmptyState icon={<ListVideo className="h-5 w-5" />} title="No public lists" description="This member has not shared any My Lists collections publicly." className="min-h-0 py-10" />}
          </div>}

          {tab === 'activity' && profile.profileVisibility !== 'private' && <div>
            <div className="mb-4 flex items-center gap-2"><ActivityIcon className="h-4 w-4 text-rose-400" aria-hidden="true" /><h2 className="text-sm font-bold text-white">Activity</h2></div>
            {feedError && <div role="alert" className="mb-4 rounded-2xl border border-red-400/20 bg-red-500/[0.08] px-4 py-3 text-[13px] text-red-200">
              <p>{feedError}</p>
              <button type="button" onClick={() => setFeedRevision((value) => value + 1)} className="mt-2 rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-zinc-200 transition-colors hover:bg-white/[0.1] focus-ring">Try again</button>
            </div>}
            {recentActivity.length
              ? <ActivityFeedList events={recentActivity} showActor={false} />
              : <EmptyState icon={<ActivityIcon className="h-5 w-5" />} title="No recent activity" description="Shared activity will appear here." className="min-h-0 py-10" />}
          </div>}

          {tab === 'watched' && <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2"><Film className="h-4 w-4 text-rose-400" aria-hidden="true" /><h2 className="text-sm font-bold text-white">Recently Watched</h2></div>
              <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 backdrop-blur-xl">{([['movie', 'Films'], ['tv', 'Series']] as const).map(([kind, label]) => <button key={kind} type="button" onClick={() => setWatchedType(kind)} aria-pressed={watchedType === kind} className={watchedType === kind ? 'min-h-8 rounded-full bg-white/15 px-3 text-xs font-semibold text-white transition-colors focus-ring' : 'min-h-8 rounded-full px-3 text-xs font-semibold text-zinc-400 transition-colors hover:text-white focus-ring'}>{kind === 'tv' && <Tv className="mr-1 inline h-3 w-3" aria-hidden="true" />}{label}</button>)}</div>
            </div>
            {showcase
              ? watched.length
                ? <div className="-mx-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-6">{watched.map((item, index) => titleCard(item, 'watched-' + index))}</div>
                : <EmptyState icon={<Film className="h-5 w-5" />} title={'No recent ' + (watchedType === 'tv' ? 'series' : 'movies')} description="Recently watched titles appear here." className="min-h-0 py-10" />
              : <EmptyState icon={<Film className="h-5 w-5" />} title="Watch history is private" description="This member has not enabled profile showcase sharing." className="min-h-0 py-10" />}
          </div>}
        </motion.section>
      </div>
    </main>
  );
};

export default MemberProfile;