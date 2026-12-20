import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Activity as ActivityIcon,
  ArrowUpRight,
  Compass,
  Globe2,
  Heart,
  ListVideo,
  LockKeyhole,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import ActivityFeedList from '../components/ActivityFeedList.tsx';
import EmptyState from '../components/EmptyState.tsx';
import UserAvatar from '../components/UserAvatar.tsx';
import FounderBadge from '../components/FounderBadge.tsx';
import { isFounderUid } from '../config/founder.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  backfillFollowerEdges,
  followUser,
  FollowingRecord,
  PublicProfileRecord,
  publishOwnLibraryActivity,
  searchPublicProfiles,
  SharedListDirectoryRecord,
  SocialActivity,
  SocialServiceError,
  subscribeFollowers,
  subscribeFollowing,
  subscribeGlobalSocialFeed,
  subscribeLikedPublicCollections,
  subscribeMemberDirectory,
  subscribeMemberVisibility,
  subscribePopularMembers,
  subscribeSharedListsDirectory,
  subscribeSocialActivity,
  subscribeTasteMatches,
  unfollowUser,
} from '../services/socialService.ts';

type Section = 'feed' | 'lists' | 'members';
type Feedback = { message: string; error?: boolean } | null;
type Visibility = 'public' | 'private' | 'unknown';

const timestamp = (value: unknown) => {
  if (value instanceof Date) return value.getTime();
  if (typeof (value as { toMillis?: unknown })?.toMillis === 'function') return (value as { toMillis: () => number }).toMillis();
  if (typeof (value as { toDate?: unknown })?.toDate === 'function') return (value as { toDate: () => Date }).toDate().getTime();
  return 0;
};

const SECTION_TABS = [
  ['feed', 'Feed', ActivityIcon],
  ['lists', 'Lists', ListVideo],
  ['members', 'Members', Users],
] as const;

const segmentedButton = (active: boolean) => active
  ? 'min-h-10 rounded-xl bg-white px-4 text-[13px] font-semibold text-zinc-900 shadow-[0_2px_10px_rgba(0,0,0,0.35)] transition-colors duration-200 focus-ring sm:min-w-[104px]'
  : 'min-h-10 rounded-xl px-4 text-[13px] font-semibold text-zinc-400 transition-colors duration-200 hover:text-white focus-ring sm:min-w-[104px]';

const SectionHeader: React.FC<{ title: string; description: string; children?: React.ReactNode }> = ({ title, description, children }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0">
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-white">{title}</h2>
      <p className="mt-1 max-w-md text-[13px] leading-relaxed text-zinc-400">{description}</p>
    </div>
    {children}
  </div>
);

const pillGroup = (active: boolean) => active
  ? 'min-h-8 rounded-full bg-white/15 px-3 text-[12px] font-semibold capitalize text-white transition-colors duration-200 focus-ring'
  : 'min-h-8 rounded-full px-3 text-[12px] font-semibold capitalize text-zinc-400 transition-colors duration-200 hover:text-white focus-ring';

const LoadingRows: React.FC<{ count?: number }> = ({ count = 3 }) => (
  <div role="status" aria-label="Loading" className="space-y-2">
    {Array.from({ length: count }).map((_, index) => <span key={index} className="media-skeleton block h-[74px] rounded-[22px]" />)}
  </div>
);

const Activity: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const [params, setParams] = useSearchParams();
  const section = (params.get('section') || 'feed') as Section;
  const scopeParam = params.get('scope');
  const feedScope: 'you' | 'everyone' | 'following' = scopeParam === 'following'
    ? 'following'
    : scopeParam === 'you'
      ? 'you'
      : scopeParam === 'everyone'
        ? 'everyone'
        : embedded
          ? 'you'
          : 'everyone';
  const circleList = params.get('list') === 'followers' ? 'followers' : 'following';
  const discoverModeParam = params.get('discover');
  const discoverMode = discoverModeParam === 'popular' ? 'popular' : discoverModeParam === 'for-you' ? 'for-you' : 'all';
  const listSort = ['trending', 'popular', 'new'].includes(params.get('sort') || '') ? params.get('sort') as 'trending' | 'popular' | 'new' : 'trending';
  const listView = params.get('lists') === 'liked' ? 'liked' : 'shared';
  const [following, setFollowing] = useState<FollowingRecord[]>([]);
  const [followers, setFollowers] = useState<FollowingRecord[]>([]);
  const [feed, setFeed] = useState<SocialActivity[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState('');
  const [myActivity, setMyActivity] = useState<SocialActivity[]>([]);
  const [myActivityLoading, setMyActivityLoading] = useState(true);
  const [sharedLists, setSharedLists] = useState<SharedListDirectoryRecord[]>([]);
  const [likedLists, setLikedLists] = useState<SharedListDirectoryRecord[]>([]);
  const [likedListsLoading, setLikedListsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<PublicProfileRecord[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [popularMembers, setPopularMembers] = useState<PublicProfileRecord[]>([]);
  const [popularLoading, setPopularLoading] = useState(true);
  const [allMembers, setAllMembers] = useState<PublicProfileRecord[]>([]);
  const [allMembersLoading, setAllMembersLoading] = useState(true);
  const [tasteMatches, setTasteMatches] = useState<PublicProfileRecord[]>([]);
  const [tasteLoading, setTasteLoading] = useState(true);
  const [visibility, setVisibility] = useState<Visibility>('unknown');
  const [tasteRevision, setTasteRevision] = useState(0);
  const [feedRevision, setFeedRevision] = useState(0);
  const [busyUid, setBusyUid] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);

  const updateParams = (values: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    Object.entries(values).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (!user?.uid) return;
    void backfillFollowerEdges(user.uid).catch(() => undefined);
    void publishOwnLibraryActivity(user).catch(() => undefined);
    const stopFollowing = subscribeFollowing(user.uid, setFollowing, () => setFollowing([]));
    const stopFollowers = subscribeFollowers(user.uid, setFollowers, () => setFollowers([]));
    return () => { stopFollowing(); stopFollowers(); };
  }, [user?.uid]);

  useEffect(() => {
    const stopFeed = subscribeGlobalSocialFeed((events) => {
      setFeed(events);
      setFeedError('');
      setFeedLoading(false);
    }, () => {
      setFeedError('The community feed is unavailable right now.');
      setFeedLoading(false);
    });
    const stopLists = subscribeSharedListsDirectory(setSharedLists, () => setSharedLists([]));
    return () => { stopFeed(); stopLists(); };
  }, [feedRevision]);

  useEffect(() => {
    if (!user?.uid) {
      setMyActivity([]);
      setMyActivityLoading(false);
      return;
    }
    setMyActivityLoading(true);
    return subscribeSocialActivity(user.uid, (events) => {
      setMyActivity(events);
      setMyActivityLoading(false);
    }, () => {
      setMyActivity([]);
      setMyActivityLoading(false);
    });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setLikedLists([]);
      setLikedListsLoading(false);
      return;
    }
    setLikedListsLoading(true);
    return subscribeLikedPublicCollections(user.uid, (lists) => {
      setLikedLists(lists);
      setLikedListsLoading(false);
    }, () => {
      setLikedLists([]);
      setLikedListsLoading(false);
    });
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setAllMembers([]);
      setAllMembersLoading(false);
      setPopularMembers([]);
      setPopularLoading(false);
      setTasteMatches([]);
      setTasteLoading(false);
      setVisibility('unknown');
      return;
    }
    setAllMembersLoading(true);
    setPopularLoading(true);
    setTasteLoading(true);
    const stopAllMembers = subscribeMemberDirectory(user.uid, (members) => {
      setAllMembers(members);
      setAllMembersLoading(false);
    }, () => {
      setAllMembers([]);
      setAllMembersLoading(false);
    });
    const stopPopularMembers = subscribePopularMembers((members) => {
      setPopularMembers(members);
      setPopularLoading(false);
    }, () => {
      setPopularMembers([]);
      setPopularLoading(false);
    });
    const stopTasteMatches = subscribeTasteMatches(user.uid, (matches) => {
      setTasteMatches(matches);
      setTasteLoading(false);
    }, () => {
      setTasteMatches([]);
      setTasteLoading(false);
    });
    const stopVisibility = subscribeMemberVisibility(user.uid, (nextVisibility) => {
      setVisibility(nextVisibility);
    }, () => setVisibility('unknown'));
    return () => {
      stopAllMembers();
      stopPopularMembers();
      stopTasteMatches();
      stopVisibility();
    };
  }, [user?.uid, tasteRevision]);

  useEffect(() => {
    const term = searchTerm.replace(/^@/, '').trim();
    if (!user?.uid || term.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError('');
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      setSearchError('');
      void searchPublicProfiles(searchTerm, user.uid).then((results) => {
        if (active) setSearchResults(results);
      }).catch(() => {
        if (active) setSearchError('Member search is unavailable right now.');
      }).finally(() => { if (active) setSearchLoading(false); });
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, [searchTerm, user?.uid]);

  const followingIds = useMemo(() => new Set(following.map((person) => person.ownerUid)), [following]);
  const feedEvents = useMemo(() => feedScope === 'you'
    ? myActivity
    : feedScope === 'everyone'
      ? feed
      : feed.filter((event) => event.actorUid === user?.uid || followingIds.has(event.actorUid)), [feed, feedScope, followingIds, user?.uid, myActivity]);
  const sortedLists = useMemo(() => {
    const lists = [...(listView === 'liked' ? likedLists : sharedLists)];
    if (listSort === 'popular') return lists.sort((a, b) => b.itemCount - a.itemCount || timestamp(b.updatedAt) - timestamp(a.updatedAt));
    if (listSort === 'trending') return lists.sort((a, b) => timestamp(b.updatedAt) - timestamp(a.updatedAt) || b.itemCount - a.itemCount);
    return lists.sort((a, b) => timestamp(b.updatedAt) - timestamp(a.updatedAt));
  }, [listSort, listView, likedLists, sharedLists]);

  const toggleFollow = async (person: PublicProfileRecord | FollowingRecord, followed: boolean) => {
    if (!user?.uid) return;
    setBusyUid(person.ownerUid);
    setFeedback(null);
    try {
      if (followed) await unfollowUser(user.uid, person.ownerUid);
      else await followUser(user.uid, person.ownerUid);
      setFeedback({ message: followed ? 'Member unfollowed.' : 'Member added to your CineCircle.' });
    } catch (error) {
      setFeedback({ message: error instanceof SocialServiceError ? error.message : 'Could not update your CineCircle.', error: true });
    } finally {
      setBusyUid('');
    }
  };

  const memberCard = (person: PublicProfileRecord | FollowingRecord, showCount = false, showTaste = false) => {
    const isFollowing = followingIds.has(person.ownerUid);
    const meta = [
      person.username ? '@' + person.username : 'Cinescape Member',
      person.memberSinceYear ? 'Member since ' + person.memberSinceYear : '',
      showCount ? (person.followersCount || 0) + (person.followersCount === 1 ? ' follower' : ' followers') : '',
    ].filter(Boolean).join(' · ');
    return <article key={person.ownerUid} className="flex min-w-0 items-center gap-3 rounded-[22px] border border-white/[0.08] bg-white/[0.035] p-3 backdrop-blur-xl transition-colors duration-200 hover:border-white/[0.14] hover:bg-white/[0.055]">
      <Link to={'/members/' + person.ownerUid} aria-label={'View ' + person.displayName + "'s profile"} className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/[0.06] text-zinc-500 ring-1 ring-white/10">
        <UserAvatar name={person.displayName || 'Cinescape Member'} photo={person.avatarUrl} mode={person.avatarUrl ? 'google' : 'initial'} className="h-11 w-11 rounded-full text-sm" />
      </Link>
      <div className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <Link to={'/members/' + person.ownerUid} className="min-w-0 truncate text-[15px] font-semibold tracking-[-0.01em] text-zinc-100 hover:text-white">{person.displayName || 'Cinescape Member'}</Link>
          {isFounderUid(person.ownerUid) && <FounderBadge size="sm" className="shrink-0" />}
        </span>
        <span className="mt-0.5 block truncate text-[12px] text-zinc-400">{meta}</span>
        {showTaste && <span className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          {person.tasteMatchPercent || 0}% taste · {person.matchedTitleCount || 0} {(person.matchedTitleCount || 0) === 1 ? 'title' : 'titles'} matched
        </span>}
        {!showTaste && person.profileVisibility === 'private' && <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-medium text-zinc-500">
          <LockKeyhole className="h-3 w-3" aria-hidden="true" />Private profile</span>}
      </div>
      {person.profileVisibility === 'private'
        ? <span className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[11px] font-medium text-zinc-400"><LockKeyhole className="h-3 w-3" aria-hidden="true" />Private</span>
        : <button type="button" onClick={() => void toggleFollow(person, isFollowing)} disabled={Boolean(busyUid)} aria-label={(isFollowing ? 'Unfollow ' : 'Follow ') + (person.displayName || 'member')} className={isFollowing ? 'min-h-10 shrink-0 rounded-full border border-white/12 px-4 text-[13px] font-semibold text-zinc-300 transition-colors duration-200 hover:border-red-400/30 hover:text-red-200 disabled:opacity-40 focus-ring' : 'min-h-10 shrink-0 rounded-full bg-white px-4 text-[13px] font-semibold text-zinc-900 transition-colors duration-200 hover:bg-zinc-200 disabled:opacity-40 focus-ring'}>{busyUid === person.ownerUid ? '…' : isFollowing ? 'Following' : 'Follow'}</button>}
    </article>;
  };

  const visibilityBadge = visibility === 'public'
    ? <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-400/[0.08] px-3 py-1.5 text-[11px] font-semibold text-emerald-200"><Globe2 className="h-3.5 w-3.5" aria-hidden="true" />Profile public</span>
    : visibility === 'private'
      ? <Link to="/settings" className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-400/10 px-3 py-1.5 text-[11px] font-semibold text-amber-200 transition-colors hover:bg-amber-400/15 focus-ring"><LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />Profile private</Link>
      : null;

  if (!user) return null;

  return <main className={embedded
    ? 'relative overflow-x-clip text-zinc-100'
    : 'relative min-h-[calc(100dvh-var(--navbar-height,76px))] overflow-x-clip bg-[#08080a] pb-24 text-zinc-100'}>
    {!embedded && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[560px] overflow-hidden">
      <div className="absolute -top-52 left-1/2 h-[440px] w-[760px] -translate-x-1/2 rounded-full bg-rose-500/[0.13] blur-[130px]" />
      <div className="absolute -top-40 right-0 h-[320px] w-[460px] rounded-full bg-indigo-500/[0.10] blur-[110px]" />
      <div className="absolute inset-x-0 top-0 h-full bg-gradient-to-b from-black/30 via-transparent to-[#08080a]" />
    </div>}

    <div className={embedded ? 'relative z-10' : 'relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8'}>
      {!embedded && <header className="pt-8 sm:pt-12">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-300/70">Cinescape community</p>
            <h1 className="mt-2.5 text-[38px] font-semibold leading-none tracking-[-0.03em] text-white sm:text-[56px]">Activity</h1>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-zinc-400 sm:text-base">Follow what members watch, collect, and share.</p>
          </div>
          <div className="shrink-0 pt-1">{visibilityBadge}</div>
        </div>
      </header>}

      <nav aria-label="Activity sections" className={embedded ? 'grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-white/[0.05] p-1 backdrop-blur-xl sm:inline-flex' : 'mt-7 grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-white/[0.05] p-1 backdrop-blur-xl sm:mt-8 sm:inline-flex'}>
        {SECTION_TABS.map(([key, label, Icon]) => <button key={key} type="button" onClick={() => updateParams({ section: key, owner: null })} aria-pressed={section === key} className={segmentedButton(section === key)}>
          <span className="flex items-center justify-center gap-1.5"><Icon className="h-4 w-4" aria-hidden="true" />{label}</span>
        </button>)}
      </nav>

      {feedback && <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'mt-4 rounded-2xl border border-red-400/20 bg-red-500/[0.08] px-4 py-3 text-[13px] text-red-200 backdrop-blur-xl' : 'mt-4 rounded-2xl border border-emerald-400/20 bg-emerald-500/[0.08] px-4 py-3 text-[13px] text-emerald-200 backdrop-blur-xl'}>{feedback.message}</p>}

      <motion.div
        key={section}
        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className={embedded ? 'mt-5' : 'mt-7 sm:mt-9'}
      >
        {section === 'feed' && <section aria-label="Member activity feed">
          <SectionHeader title="Feed" description={feedScope === 'you' ? 'Your recent activity on Cinescape. Only you can see it when your profile is private.' : 'Recent activity shared by Cinescape members.'}>
            <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 backdrop-blur-xl">
              {(['you', 'everyone', 'following'] as const).map((scope) => <button key={scope} type="button" onClick={() => updateParams({ scope })} aria-pressed={feedScope === scope} className={pillGroup(feedScope === scope)}>{scope}</button>)}
            </div>
          </SectionHeader>
          {(feedScope === 'you' ? myActivityLoading : feedLoading) ? <LoadingRows /> : feedScope !== 'you' && feedError ? <EmptyState icon={<ActivityIcon className="h-5 w-5" />} title="Feed unavailable" description={feedError} tone="error" action={<button type="button" onClick={() => { setFeedLoading(true); setFeedRevision((value) => value + 1); }} className="rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-zinc-200 transition-colors hover:bg-white/[0.1] focus-ring">Refresh</button>} /> : feedEvents.length === 0 ? <EmptyState icon={<ActivityIcon className="h-5 w-5" />} title={feedScope === 'you' ? 'No activity yet' : 'Nothing in your feed yet'} description={feedScope === 'you' ? 'Your recent activity will show up here.' : feedScope === 'following' ? 'Follow members to see their activity here.' : 'Activity appears when members add titles or share a public collection.'} /> : <ActivityFeedList events={feedEvents} showActor={feedScope !== 'you'} />}
        </section>}

        {section === 'lists' && <section aria-label="Shared My Lists collections">
          <SectionHeader title={listView === 'liked' ? 'Liked Lists' : 'Lists'} description="Public collections shared from members’ My Lists.">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 backdrop-blur-xl">
                {([['shared', 'Shared'], ['liked', 'Liked']] as const).map(([view, label]) => <button key={view} type="button" onClick={() => updateParams({ lists: view })} aria-pressed={listView === view} className={pillGroup(listView === view)}><span className="flex items-center gap-1">{view === 'liked' && <Heart className="h-3 w-3" aria-hidden="true" />}{label}</span></button>)}
              </div>
              {listView === 'shared' && <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 backdrop-blur-xl">
                {(['trending', 'popular', 'new'] as const).map((sort) => <button key={sort} type="button" onClick={() => updateParams({ sort })} aria-pressed={listSort === sort} className={pillGroup(listSort === sort)}>{sort}</button>)}
              </div>}
            </div>
          </SectionHeader>
          {listView === 'liked' && likedListsLoading ? <LoadingRows /> : sortedLists.length === 0 ? <EmptyState icon={listView === 'liked' ? <Heart className="h-5 w-5" /> : <ListVideo className="h-5 w-5" />} title={listView === 'liked' ? 'No liked lists yet' : 'No public collections yet'} description={listView === 'liked' ? 'Like a public collection to find it here.' : 'When a member sets a My Lists collection to Public, it appears here.'} action={listView === 'liked' ? <Link to="/activity?section=lists" className="rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-zinc-200 transition-colors hover:bg-white/[0.1] focus-ring">Browse collections</Link> : undefined} /> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sortedLists.map((list) => <Link key={list.ownerUid + '-' + list.folderId} to={'/shared-list/' + list.ownerUid + '/' + list.folderId} className="group flex flex-col overflow-hidden rounded-[26px] border border-white/[0.08] bg-white/[0.035] p-4 shadow-[0_24px_60px_-34px_rgba(0,0,0,0.95)] backdrop-blur-2xl transition-colors duration-200 hover:border-white/[0.16] hover:bg-white/[0.06] focus-ring">
              <span className="flex items-start justify-between gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white/[0.06] text-rose-200">
                  {list.avatarUrl ? <img src={list.avatarUrl} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : <ListVideo className="h-5 w-5" aria-hidden="true" />}
                </span>
                <span className="rounded-full border border-white/10 bg-black/30 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">{list.itemCount} {list.itemCount === 1 ? 'title' : 'titles'}</span>
              </span>
              <span className="mt-4 block truncate text-[15px] font-semibold tracking-[-0.01em] text-white">{list.listName}</span>
              <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-zinc-400">
                <span className="min-w-0 truncate">{list.ownerName || 'Cinescape Member'}</span>
                {isFounderUid(list.ownerUid) && <FounderBadge size="sm" className="shrink-0" />}
              </span>
              {list.description && <span className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-zinc-500">{list.description}</span>}
              <span className="mt-4 inline-flex items-center gap-1 text-[12px] font-semibold text-rose-200/90 transition-colors group-hover:text-rose-100">View collection <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /></span>
            </Link>)}
          </div>}
        </section>}

        {section === 'members' && <section aria-label="Cinescape members">
          <SectionHeader title="Members" description="Build your CineCircle and discover other members.">
            <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 backdrop-blur-xl">
              {(['following', 'followers'] as const).map((mode) => <button key={mode} type="button" onClick={() => updateParams({ list: mode })} aria-pressed={circleList === mode} className={pillGroup(circleList === mode)}>
                <span className="flex items-center gap-1.5 capitalize">{mode}<span className="text-[10px] font-semibold text-zinc-500">{(mode === 'following' ? following : followers).length}</span></span>
              </button>)}
            </div>
          </SectionHeader>

          <h3 className="mb-2.5 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Your CineCircle</h3>
          {(circleList === 'following' ? following : followers).length
            ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{(circleList === 'following' ? following : followers).map((person) => memberCard(person))}</div>
            : <EmptyState icon={<Users className="h-5 w-5" />} title={circleList === 'following' ? 'You are not following any members yet' : 'No followers yet'} description="Discover members below to grow your CineCircle." className="min-h-0 py-9" />}

          <div className="mt-8 border-t border-white/[0.07] pt-7">
            <SectionHeader title="Discover Members" description="Every member shows a picture, name and username. Members who set their profile to Public share more.">
              <div className="flex rounded-full border border-white/10 bg-white/[0.04] p-0.5 backdrop-blur-xl">
                {([['for-you', 'For You'], ['all', 'All'], ['popular', 'Popular']] as const).map(([mode, label]) => <button key={mode} type="button" onClick={() => updateParams({ discover: mode })} aria-pressed={discoverMode === mode} className={pillGroup(discoverMode === mode)}>{label}</button>)}
              </div>
            </SectionHeader>

            <label className="relative mb-4 block">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search members by name or @username"
                aria-label="Search members"
                className="min-h-12 w-full rounded-2xl border border-white/10 bg-black/40 pl-11 pr-4 text-[15px] text-white outline-none backdrop-blur-xl transition-colors placeholder:text-zinc-500 focus:border-rose-300/30 focus:ring-2 focus:ring-rose-300/15"
              />
            </label>
            {searchError && <p role="alert" className="mb-3 text-[12px] text-red-300">{searchError}</p>}

            {searchTerm.replace(/^@/, '').trim().length >= 2
              ? searchLoading
                ? <LoadingRows count={2} />
                : searchResults.length
                  ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{searchResults.map((person) => memberCard(person, true))}</div>
                  : <EmptyState icon={<Search className="h-5 w-5" />} title="No members found" description="Only members who set their profile to Public appear in search. Try another name or username." className="min-h-0 py-9" />
              : discoverMode === 'for-you'
                ? tasteLoading
                  ? <LoadingRows count={2} />
                  : tasteMatches.length
                    ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{tasteMatches.map((person) => memberCard(person, false, true))}</div>
                    : visibility === 'private'
                      ? <EmptyState icon={<LockKeyhole className="h-5 w-5" />} title="Your profile is private" description="Taste matches compare your watch history with other members. Set your profile to Public in Settings to see them." className="min-h-0 py-9" action={<Link to="/settings" className="rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-zinc-900 transition-colors hover:bg-zinc-200 focus-ring">Open Settings</Link>} />
                      : visibility === 'unknown'
                        ? <EmptyState icon={<Compass className="h-5 w-5" />} title="Taste matches unavailable" description="We could not check your profile visibility. Check your connection and try again." className="min-h-0 py-9" action={<button type="button" onClick={() => setTasteRevision((value) => value + 1)} className="rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-zinc-200 transition-colors hover:bg-white/[0.1] focus-ring">Try again</button>} />
                        : <EmptyState icon={<Sparkles className="h-5 w-5" />} title="No taste matches yet" description="Taste matches appear when public members watch the same titles as you. Add more titles to your history to improve them." className="min-h-0 py-9" action={<Link to="/activity?section=members&discover=popular" className="rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[13px] font-semibold text-zinc-200 transition-colors hover:bg-white/[0.1] focus-ring">See popular members</Link>} />
                : discoverMode === 'all'
                  ? allMembersLoading
                    ? <LoadingRows count={3} />
                    : allMembers.length
                      ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{allMembers.map((person) => memberCard(person))}</div>
                      : <EmptyState icon={<Users className="h-5 w-5" />} title="No members yet" description="Members appear here after they sign in once. Private profiles show only their picture, name and username." className="min-h-0 py-9" />
                  : popularLoading
                    ? <LoadingRows count={2} />
                    : popularMembers.length
                      ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{popularMembers.map((person) => memberCard(person, true))}</div>
                      : <EmptyState icon={<Users className="h-5 w-5" />} title="No popular members yet" description="Popular members appear here as your CineCircle grows." className="min-h-0 py-9" />}
          </div>
        </section>}
      </motion.div>
    </div>
  </main>;
};

export default Activity;
