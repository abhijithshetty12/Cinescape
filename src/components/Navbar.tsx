import { TMDB_API_KEY } from '../config/env.ts';
import React, { useState, useEffect, useRef } from 'react';
import { Search, Menu, X, Compass, Users, Heart, Award, Clapperboard, User, Loader2, AlertCircle, SearchX, ListPlus, ListChecks, LogOut, Settings, ChevronRight, Film, Eye, Bookmark, BookmarkCheck, Check, Activity, Keyboard } from 'lucide-react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { getAmbientSnapshot, subscribeAmbient, type AmbientState } from './AmbientBackground.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { db } from '../config/firebase.ts';
import { getAuth, signOut } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import UserAvatar, { getGoogleName, getGooglePhoto, type AvatarMode } from '../components/UserAvatar.tsx';
import FounderBadge from '../components/FounderBadge.tsx';
import NotificationBell from '../components/NotificationBell.tsx';
import { isFounderUid } from '../config/founder.ts';
import { PublicProfileRecord, searchPublicProfiles } from '../services/socialService.ts';
import { mediaLabel } from '../constants/terminology.ts';

type FolderOption = { id: string; name: string; smartList?: boolean };

interface SearchResult {
  id: number;
  title?: string;
  name?: string;
  poster_path?: string;
  profile_path?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  vote_average?: number;
  media_type: string;
  known_for_department?: string;
  ownerUid?: string;
  username?: string;
  avatarUrl?: string | null;
  followersCount?: number;
}

const mediaKey = (item: SearchResult) => `${item.media_type === 'tv' ? 'tv' : 'movie'}-${item.id}`;

const storedKey = (data: Record<string, any> | undefined, docId: string) => {
  const fallback = docId.match(/^(movie|tv)[-_](\d+)$/i);
  const numeric = Number(data?.movieId ?? data?.mediaId ?? data?.id ?? fallback?.[2]);
  if (!Number.isFinite(numeric) || numeric <= 0) return '';
  const rawType = data?.mediaType ?? data?.type ?? fallback?.[1];
  return `${rawType === 'tv' ? 'tv' : 'movie'}-${numeric}`;
};

const libraryState = () => ({ watchlist: {} as Record<string, string>, history: {} as Record<string, string>, favourite: {} as Record<string, string>, favouriteTalents: {} as Record<string, string>, myListFolders: {} as Record<string, Record<string, string>> });

const Navbar: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [memberResults, setMemberResults] = useState<PublicProfileRecord[]>([]);
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberError, setMemberError] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isTrayOpen, setIsTrayOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTab, setSearchTab] = useState<'movie' | 'tv' | 'person' | 'members'>('movie');
  const [profileOpen, setProfileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [profileName, setProfileName] = useState('');
  const [avatarMode, setAvatarMode] = useState<AvatarMode>('initial');
  const [profilePrivate, setProfilePrivate] = useState(false);
  const [library, setLibrary] = useState(libraryState);
  const [actionBusy, setActionBusy] = useState('');
  const [listPickerKey, setListPickerKey] = useState('');
  const [folderOptions, setFolderOptions] = useState<FolderOption[]>([]);
  const [folderMember, setFolderMember] = useState<Record<string, boolean>>({});
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const searchRef = useRef<HTMLInputElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);
  const reduceMotion = useReducedMotion();
  const [ambient, setAmbient] = useState<AmbientState | null>(null);

  useEffect(() => {
    setAmbient(getAmbientSnapshot());
    return subscribeAmbient(setAmbient);
  }, []);

  useEffect(() => {
    if (!user?.uid) { setPhotoUrl(null); setProfileName(''); setAvatarMode('initial'); return; }
    return onSnapshot(doc(db, 'users', user.uid), snap => {
      const data = snap.exists() ? snap.data() : null;
      const customPhoto = typeof data?.photoDataUrl === 'string' && data.photoDataUrl ? data.photoDataUrl : null;
      const googlePhoto = getGooglePhoto(user);
      const removed = data?.avatarMode === 'removed' || data?.photoRemoved === true;
      const mode: AvatarMode = removed ? 'removed' : data?.avatarMode === 'initial' ? 'initial' : data?.avatarMode === 'google' ? 'google' : customPhoto ? 'custom' : googlePhoto ? 'google' : 'initial';
      setAvatarMode(mode);
      setPhotoUrl(mode === 'custom' ? customPhoto : mode === 'google' ? googlePhoto : null);
      setProfileName(getGoogleName(user));
      setProfilePrivate(data?.profileVisibility === 'private');
    }, () => { setPhotoUrl(getGooglePhoto(user)); setAvatarMode(getGooglePhoto(user) ? 'google' : 'initial'); setProfileName(getGoogleName(user)); setProfilePrivate(false); });
  }, [user?.uid]);

  useEffect(() => {
    document.body.style.overflow = isTrayOpen || (searchOpen && window.innerWidth < 768) ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isTrayOpen, searchOpen]);

  useEffect(() => {
    setIsTrayOpen(false);
    setProfileOpen(false);
    setSearchOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (searchOpen) requestAnimationFrame(() => searchRef.current?.focus());
  }, [searchOpen]);

  useEffect(() => {
    const onQuickSearch = () => {
      setIsTrayOpen(false);
      setProfileOpen(false);
      setSearchOpen(true);
    };
    window.addEventListener('cinescape:search', onQuickSearch);
    return () => window.removeEventListener('cinescape:search', onQuickSearch);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setIsTrayOpen(false); setSearchOpen(false); setProfileOpen(false); }
    };
    const onClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const scrollPosition = window.scrollY + 100;
      let current = '';
      document.querySelectorAll<HTMLElement>('section[id], div[id]').forEach(section => {
        if (scrollPosition >= section.offsetTop && scrollPosition < section.offsetTop + section.offsetHeight) current = section.id;
      });
      setActiveSection(current);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, [location.pathname]);

  useEffect(() => {
    if (!searchOpen || !searchQuery.trim()) { setSearchResults([]); setLoading(false); setError(''); return; }
    const current = ++requestRef.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const key = TMDB_API_KEY;
        const response = await fetch(`https://api.themoviedb.org/3/search/multi?api_key=${key}&query=${encodeURIComponent(searchQuery.trim())}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Search failed');
        const data = await response.json();
        if (current === requestRef.current) setSearchResults((data.results || []).filter((item: SearchResult) => ['movie', 'tv', 'person'].includes(item.media_type)));
      } catch (e) {
        if (!controller.signal.aborted && current === requestRef.current) setError('Search is unavailable. Please try again.');
      } finally {
        if (current === requestRef.current) setLoading(false);
      }
    }, 280);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searchQuery, searchOpen]);

  useEffect(() => {
    const term = searchQuery.trim();
    if (!searchOpen || term.replace(/^@/, '').length < 2) {
      setMemberResults([]);
      setMemberLoading(false);
      setMemberError('');
      return;
    }
    if (!user?.uid) {
      setMemberResults([]);
      setMemberLoading(false);
      setMemberError('Sign in to search members.');
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setMemberLoading(true);
      setMemberError('');
      void searchPublicProfiles(term, user.uid).then((results) => {
        if (active) setMemberResults(results);
      }).catch(() => {
        if (active) setMemberError('Member search is unavailable. Please try again.');
      }).finally(() => {
        if (active) setMemberLoading(false);
      });
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, [searchQuery, searchOpen, user?.uid]);

  useEffect(() => {
    if (!searchOpen || !user?.uid) return;
    const uid = user.uid;
    const watch = (name: string, apply: (values: Record<string, string>) => void) => onSnapshot(
      collection(db, 'users', uid, name),
      (snapshot) => {
        const next: Record<string, string> = {};
        snapshot.docs.forEach((entry) => {
          const key = storedKey(entry.data(), entry.id);
          if (key) next[key] = entry.id;
        });
        apply(next);
      },
      () => apply({}),
    );
    const stops = [
      watch('watchlist', (values) => setLibrary((current) => ({ ...current, watchlist: values }))),
      watch('history', (values) => setLibrary((current) => ({ ...current, history: values }))),
      watch('favouriteMedia', (values) => setLibrary((current) => ({ ...current, favourite: values }))),
      onSnapshot(
        collection(db, 'users', uid, 'favouriteTalents'),
        (snapshot) => {
          const values: Record<string, string> = {};
          snapshot.docs.forEach((entry) => {
            const data = entry.data();
            const rawId = data.talentId ?? data.id ?? entry.id.replace(/^talent-/, '');
            if (rawId !== undefined && rawId !== null && String(rawId)) values[String(rawId)] = entry.id;
          });
          setLibrary((current) => ({ ...current, favouriteTalents: values }));
        },
        () => setLibrary((current) => ({ ...current, favouriteTalents: {} })),
      ),
    ];
    const legacyFolders = new Map<string, Record<string, string>>();
    const liveFolders = new Map<string, Record<string, string>>();
    const folderStops = new Map<string, () => void>();
    const publishFolders = () => setLibrary((current) => {
      const next: Record<string, Record<string, string>> = {};
      legacyFolders.forEach((keys, folderId) => { next[folderId] = { ...keys, ...(liveFolders.get(folderId) || {}) }; });
      return { ...current, myListFolders: next };
    });
    const foldersStop = onSnapshot(
      collection(db, 'users', uid, 'customWatchlists'),
      (snapshot) => {
        const liveIds = new Set<string>();
        snapshot.docs.forEach((folderDoc) => {
          const folderData = folderDoc.data();
          if (folderData?.smartList) return;
          const folderId = folderDoc.id;
          liveIds.add(folderId);
          const legacy: Record<string, string> = {};
          if (Array.isArray(folderData.items)) folderData.items.forEach((entry: any) => {
            const key = storedKey(entry, '');
            if (key) legacy[key] = key;
          });
          legacyFolders.set(folderId, legacy);
          if (!folderStops.has(folderId)) {
            const stop = onSnapshot(
              collection(db, `users/${uid}/customWatchlists/${folderId}/items`),
              (itemsSnapshot) => {
                const live: Record<string, string> = {};
                itemsSnapshot.docs.forEach((entry) => {
                  const key = storedKey(entry.data(), entry.id);
                  if (key) live[key] = key;
                });
                liveFolders.set(folderId, live);
                publishFolders();
              },
              () => { liveFolders.set(folderId, {}); publishFolders(); },
            );
            folderStops.set(folderId, stop);
          }
        });
        [...folderStops.keys()].forEach((folderId) => {
          if (liveIds.has(folderId)) return;
          folderStops.get(folderId)?.();
          folderStops.delete(folderId);
          legacyFolders.delete(folderId);
          liveFolders.delete(folderId);
        });
        publishFolders();
      },
      () => { legacyFolders.clear(); liveFolders.clear(); publishFolders(); },
    );
    stops.push(foldersStop);
    return () => { stops.forEach((stop) => stop()); folderStops.forEach((stop) => stop()); };
  }, [searchOpen, user?.uid]);

  useEffect(() => { setListPickerKey(''); }, [searchOpen, searchTab]);

  const closePanels = () => { setIsTrayOpen(false); setSearchOpen(false); setProfileOpen(false); };
  const openSearch = () => { setIsTrayOpen(false); setProfileOpen(false); setSearchOpen(true); };
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    navigate(`/search?query=${encodeURIComponent(searchQuery.trim())}${searchTab === 'members' ? '&category=members' : ''}`);
    setSearchQuery('');
    closePanels();
  };
  const handleResultClick = (id: number, mediaType: string) => {
    navigate(mediaType === 'person' ? `/talent/${id}` : mediaType === 'tv' ? `/series/${id}` : `/film/${id}`);
    setSearchQuery('');
    closePanels();
  };
  const handleSignOut = async () => {
    try { await signOut(getAuth()); closePanels(); navigate('/home'); }
    catch (e) { setError('Unable to sign out. Please try again.'); }
  };

  const canEditLibrary = () => {
    if (user?.uid) return true;
    setError('Sign in to save titles to your library.');
    return false;
  };

  const payloadFor = (item: SearchResult) => ({
    movieId: item.id,
    mediaId: item.id,
    mediaType: item.media_type === 'tv' ? 'tv' : 'movie',
    title: item.title || item.name || 'Untitled',
    name: item.name || '',
    posterPath: item.poster_path || '',
    releaseDate: item.release_date || '',
    first_air_date: item.first_air_date || '',
    overview: item.overview || '',
    vote_average: Number(item.vote_average) || 0,
  });

  const toggleWatchlist = async (item: SearchResult) => {
    if (!canEditLibrary() || !user?.uid) return;
    const key = mediaKey(item);
    const existingDoc = library.watchlist[key];
    setActionBusy('watchlist:' + key);
    setLibrary((current) => {
      const next = { ...current.watchlist };
      if (existingDoc) delete next[key]; else next[key] = key;
      return { ...current, watchlist: next };
    });
    try {
      if (existingDoc) await deleteDoc(doc(db, `users/${user.uid}/watchlist/${existingDoc}`));
      else await setDoc(doc(db, `users/${user.uid}/watchlist/${key}`), { ...payloadFor(item), addedAt: serverTimestamp() }, { merge: true });
      setError('');
    } catch {
      setError('Could not update Watchlist.');
    } finally { setActionBusy(''); }
  };

  const toggleHistory = async (item: SearchResult) => {
    if (!canEditLibrary() || !user?.uid) return;
    const key = mediaKey(item);
    const existingDoc = library.history[key];
    setActionBusy('history:' + key);
    setLibrary((current) => {
      const next = { ...current.history };
      if (existingDoc) delete next[key]; else next[key] = key;
      return { ...current, history: next };
    });
    try {
      if (existingDoc) await deleteDoc(doc(db, `users/${user.uid}/history/${existingDoc}`));
      else await setDoc(doc(db, `users/${user.uid}/history/${key}`), { ...payloadFor(item), watchedDate: new Date().toISOString(), watchedDates: [new Date().toISOString()], timestamp: serverTimestamp() }, { merge: true });
      setError('');
    } catch {
      setError('Could not update History.');
    } finally { setActionBusy(''); }
  };

  const toggleFavorite = async (item: SearchResult) => {
    if (!canEditLibrary() || !user?.uid) return;
    const key = mediaKey(item);
    const existingDoc = library.favourite[key];
    setActionBusy('favourite:' + key);
    setLibrary((current) => {
      const next = { ...current.favourite };
      if (existingDoc) delete next[key]; else next[key] = key;
      return { ...current, favourite: next };
    });
    try {
      if (existingDoc) await deleteDoc(doc(db, `users/${user.uid}/favouriteMedia/${existingDoc}`));
      else await setDoc(doc(db, `users/${user.uid}/favouriteMedia/${key}`), { ...payloadFor(item), addedAt: serverTimestamp() }, { merge: true });
      setError('');
    } catch {
      setError('Could not update Favorites.');
    } finally { setActionBusy(''); }
  };

  const toggleTalentFavorite = async (item: SearchResult) => {
    if (!user?.uid) {
      setError('Sign in to add talents to your favorites.');
      return;
    }
    const talentKey = String(item.id);
    const existingDoc = library.favouriteTalents[talentKey];
    setActionBusy('favourite-talent:' + talentKey);
    setLibrary((current) => {
      const next = { ...current.favouriteTalents };
      if (existingDoc) delete next[talentKey]; else next[talentKey] = 'talent-' + talentKey;
      return { ...current, favouriteTalents: next };
    });
    try {
      if (existingDoc) await deleteDoc(doc(db, `users/${user.uid}/favouriteTalents/${existingDoc}`));
      else await setDoc(doc(db, `users/${user.uid}/favouriteTalents/talent-${talentKey}`), {
        talentId: item.id,
        id: item.id,
        name: item.name || item.title || 'Untitled',
        profile_path: item.profile_path || '',
        profilePath: item.profile_path || '',
        knownForDepartment: item.known_for_department || '',
        addedAt: serverTimestamp(),
      }, { merge: true });
      setError('');
    } catch {
      setLibrary((current) => {
        const next = { ...current.favouriteTalents };
        if (existingDoc) next[talentKey] = existingDoc; else delete next[talentKey];
        return { ...current, favouriteTalents: next };
      });
      setError('Could not update Favorite Talents.');
    } finally { setActionBusy(''); }
  };

  const openListPicker = async (item: SearchResult) => {
    if (!canEditLibrary() || !user?.uid) return;
    const key = mediaKey(item);
    if (listPickerKey === key) { setListPickerKey(''); return; }
    setError('');
    setListPickerKey(key);
    setFolderOptions([]);
    setFolderMember({});
    try {
      const snapshot = await getDocs(collection(db, `users/${user.uid}/customWatchlists`));
      const folders = snapshot.docs
        .map((entry) => ({ id: entry.id, name: String(entry.data().name || 'Untitled List'), smartList: Boolean(entry.data().smartList) }))
        .filter((folder) => !folder.smartList);
      setFolderOptions(folders);
      const pairs = await Promise.all(folders.map(async (folder) => {
        const stored = await getDoc(doc(db, `users/${user.uid}/customWatchlists/${folder.id}/items/${key}`)).catch(() => null);
        return [folder.id, Boolean(stored?.exists())] as const;
      }));
      setFolderMember(Object.fromEntries(pairs));
    } catch {
      setError('Could not load your lists.');
    }
  };

  const toggleFolderItem = async (item: SearchResult, folder: FolderOption) => {
    if (!user?.uid) return;
    const key = mediaKey(item);
    const present = Boolean(folderMember[folder.id]);
    setActionBusy('folder:' + folder.id + ':' + key);
    try {
      if (present) await deleteDoc(doc(db, `users/${user.uid}/customWatchlists/${folder.id}/items/${key}`));
      else await setDoc(doc(db, `users/${user.uid}/customWatchlists/${folder.id}/items/${key}`), {
        id: item.id,
        movieId: item.id,
        mediaId: item.id,
        type: item.media_type === 'tv' ? 'tv' : 'movie',
        mediaType: item.media_type === 'tv' ? 'tv' : 'movie',
        title: item.title || item.name || 'Untitled',
        poster: item.poster_path || '',
        posterPath: item.poster_path || '',
        releaseYear: (item.release_date || item.first_air_date || '').slice(0, 4),
        releaseDate: item.release_date || item.first_air_date || '',
        overview: item.overview || '',
        voteAverage: Number(item.vote_average) || 0,
        genres: [],
        addedAt: serverTimestamp(),
      }, { merge: true });
      await updateDoc(doc(db, `users/${user.uid}/customWatchlists/${folder.id}`), { updatedAt: serverTimestamp() }).catch(() => undefined);
      setFolderMember((current) => ({ ...current, [folder.id]: !present }));
      setLibrary((current) => {
        const folderKeys = { ...(current.myListFolders[folder.id] || {}) };
        if (present) delete folderKeys[key]; else folderKeys[key] = key;
        return { ...current, myListFolders: { ...current.myListFolders, [folder.id]: folderKeys } };
      });
    } catch {
      setError('Could not update that list.');
    } finally { setActionBusy(''); }
  };

  const navItems = [
    { label: 'Explore', path: '/explore', sectionId: 'explore', icon: Compass },
    { label: 'Top Rated', path: '/top-rated', sectionId: 'top-rated', icon: Award },
    { label: 'My List', path: '/mylist', sectionId: 'mylist', icon: ListPlus },
    { label: 'Talents', path: '/talents', sectionId: 'talents', icon: Users },
    { label: 'Activity', path: '/activity', sectionId: 'activity', icon: Activity },
  ];
  const movies = searchResults.filter(result => result.media_type === 'movie');
  const tvShows = searchResults.filter(result => result.media_type === 'tv');
  const talents = searchResults.filter(result => result.media_type === 'person');
  const members: SearchResult[] = memberResults.map((person, index) => ({
    id: index,
    media_type: 'member',
    name: person.displayName,
    ownerUid: person.ownerUid,
    username: person.username,
    avatarUrl: person.avatarUrl,
    followersCount: person.followersCount,
  }));

  const searchGroups = [
    { id: 'movie' as const, label: mediaLabel('movie', true), items: movies },
    { id: 'tv' as const, label: mediaLabel('tv', true), items: tvShows },
    { id: 'person' as const, label: mediaLabel('person', true), items: talents },
    { id: 'members' as const, label: 'Members', items: members },
  ];
  const activeGroup = searchGroups.find(group => group.id === searchTab) || searchGroups[0];
  const SearchDropdownContent = () => (
    <div className="mt-2 overflow-hidden rounded-2xl border border-white/[0.11] bg-[#0c0d10]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_12px_35px_rgba(0,0,0,0.32)] backdrop-blur-2xl">
      <div role="tablist" aria-label="Search categories" className="flex items-center justify-between gap-1 overflow-x-auto border-b border-white/[0.08] px-2 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-2.5">
        {searchGroups.map(group => {
          const isActive = searchTab === group.id;
          return (
            <button
              key={group.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSearchTab(group.id)}
              className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] leading-none whitespace-nowrap transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/30 sm:px-3.5 sm:py-1.5 sm:text-[12.5px] ${isActive
                  ? 'bg-white/[0.11] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                  : 'font-medium text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200'
                }`}
            >
              <span>{group.label}</span>
              <span
                className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-medium tabular-nums leading-none transition-colors sm:h-5 sm:min-w-[20px] sm:text-[11px] ${isActive
                    ? 'bg-white/[0.14] text-zinc-200'
                    : 'bg-white/[0.07] text-zinc-400'
                  }`}
              >
                {group.items.length}
              </span>
            </button>
          );
        })}
      </div>
      {searchTab === 'members' && <p className="border-b border-white/5 px-3 py-2 text-[10px] leading-snug text-zinc-500">Members who set their profile to Public appear here{user?.uid ? '' : ' (sign in to search)'}.</p>}
      <div className="max-h-[min(55dvh,490px)] overflow-y-auto overscroll-contain p-1.5 [scrollbar-width:thin] [scrollbar-color:#555_transparent]">
        {searchTab === 'members' ? memberLoading ? <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin text-violet-300" />Searching members...</div> : memberError ? <div className="flex items-center gap-2 px-3 py-8 text-sm text-rose-300"><AlertCircle className="h-4 w-4" />{memberError}</div> : memberResults.length === 0 ? <div className="flex flex-col items-center gap-2 py-10 text-sm text-zinc-500"><SearchX className="h-6 w-6" />No members found</div> : memberResults.map(person => <button type="button" key={person.ownerUid} onClick={() => { navigate('/members/' + person.ownerUid); closePanels(); }} className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/[0.075] focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400/60"><UserAvatar name={person.displayName || 'Cinescape Member'} photo={person.avatarUrl} mode={person.avatarUrl ? 'google' : 'initial'} className="h-11 w-11 rounded-full text-sm" /><span className="min-w-0 flex-1"><span className="flex min-w-0 items-center gap-1.5"><span className="min-w-0 truncate text-[13px] font-semibold text-zinc-200 group-hover:text-white">{person.displayName}</span>{isFounderUid(person.ownerUid) && <FounderBadge size="sm" className="shrink-0" />}</span><span className="mt-0.5 block truncate text-[10px] text-zinc-500">{person.username ? '@' + person.username : 'Cinescape Member'}{person.memberSinceYear ? ' · Member since ' + person.memberSinceYear : ''} · {person.followersCount || 0} followers</span></span><ChevronRight className="h-4 w-4 shrink-0 text-zinc-600" /></button>) : loading ? <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin text-red-400" />Searching...</div> : error ? <div className="flex items-center gap-2 px-3 py-8 text-sm text-rose-300"><AlertCircle className="h-4 w-4" />{error}</div> : activeGroup.items.length === 0 ? <div className="flex flex-col items-center gap-2 py-10 text-sm text-zinc-500"><SearchX className="h-6 w-6" />No {activeGroup.label.toLowerCase()} found</div> : activeGroup.items.map(result => {
          const imagePath = result.media_type === 'person' ? result.profile_path : result.poster_path;
          const year = (result.release_date || result.first_air_date || '').slice(0, 4);
          const department = result.known_for_department?.trim() || 'Talent';
          const key = mediaKey(result);
          const isTitle = result.media_type !== 'person';
          const inWatchlist = Boolean(library.watchlist[key]);
          const inHistory = Boolean(library.history[key]);
          const isFavorite = Boolean(library.favourite[key]);
          const isTalentFavorite = Boolean(library.favouriteTalents[String(result.id)]);
          const listOpen = listPickerKey === key;
          const inMyList = Object.values(library.myListFolders).some((keys) => Boolean(keys[key]));
          const actionButton = 'group/btn flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-transform duration-150 hover:scale-110 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500/60 disabled:opacity-40';
          return <div key={`${result.media_type}-${result.id}`} className="rounded-xl transition-colors hover:bg-white/[0.075]">
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => handleResultClick(result.id, result.media_type)} className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500/60 sm:gap-3 sm:px-2.5">
                <div className="h-12 w-9 shrink-0 overflow-hidden rounded-md border border-white/10 bg-zinc-900">{imagePath ? <img src={`https://image.tmdb.org/t/p/w92${imagePath}`} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-zinc-600"><Film className="h-4 w-4" /></div>}</div>
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-zinc-200 transition group-hover:text-white">{result.title || result.name}</span>
                <span className="max-w-[70px] shrink-0 text-right text-[10px] leading-tight text-zinc-400 sm:max-w-[110px] sm:text-[11px]">{result.media_type === 'person' ? department : (year || '—')}</span>
              </button>
              {isTitle && <div className="flex shrink-0 items-center gap-0.5 pr-1.5">
                <button type="button" disabled={actionBusy === 'watchlist:' + key} onClick={() => void toggleWatchlist(result)} aria-pressed={inWatchlist} aria-label={inWatchlist ? `Remove ${result.title || result.name} from Watchlist` : `Add ${result.title || result.name} to Watchlist`} title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'} className={actionButton}>{inWatchlist ? <BookmarkCheck className="h-4 w-4 shrink-0 text-blue-400 drop-shadow-[0_0_6px_rgba(96,165,250,0.65)]" /> : <Bookmark className="h-4 w-4 shrink-0 text-zinc-400 transition-colors duration-200 group-hover/btn:text-blue-400" />}</button>
                <button type="button" disabled={actionBusy === 'history:' + key} onClick={() => void toggleHistory(result)} aria-pressed={inHistory} aria-label={inHistory ? `Remove ${result.title || result.name} from History` : `Mark ${result.title || result.name} as watched`} title={inHistory ? 'Remove from History' : 'Mark as watched'} className={actionButton}><Eye className={`h-4 w-4 shrink-0 transition-colors duration-200 ${inHistory ? 'text-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.65)]' : 'text-zinc-400 group-hover/btn:text-emerald-400'}`} /></button>
                <button type="button" disabled={actionBusy === 'favourite:' + key} onClick={() => void toggleFavorite(result)} aria-pressed={isFavorite} aria-label={isFavorite ? `Remove ${result.title || result.name} from Favorites` : `Add ${result.title || result.name} to Favorites`} title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'} className={actionButton}><Heart className={`h-4 w-4 shrink-0 transition-colors duration-200 ${isFavorite ? 'fill-current text-red-500 drop-shadow-[0_0_6px_rgba(239,68,68,0.65)]' : 'text-zinc-400 group-hover/btn:text-red-400'}`} /></button>
                <button type="button" onClick={() => void openListPicker(result)} aria-expanded={listOpen} aria-pressed={inMyList} aria-label={inMyList ? `In My List. Manage lists for ${result.title || result.name}` : `Manage lists for ${result.title || result.name}`} title={inMyList ? 'In My List' : 'Manage list'} className={actionButton}>{listOpen || inMyList ? <ListChecks className="h-4 w-4 shrink-0 text-fuchsia-400 drop-shadow-[0_0_6px_rgba(232,121,249,0.65)]" /> : <ListPlus className="h-4 w-4 shrink-0 text-zinc-400 transition-colors duration-200 group-hover/btn:text-fuchsia-400" />}</button>
              </div>}
              {result.media_type === 'person' && <div className="flex shrink-0 items-center pr-1.5">
                <button type="button" disabled={actionBusy === 'favourite-talent:' + String(result.id)} onClick={() => void toggleTalentFavorite(result)} aria-pressed={isTalentFavorite} aria-label={isTalentFavorite ? `Remove ${result.name || result.title} from Favorites` : `Add ${result.name || result.title} to Favorites`} title={isTalentFavorite ? 'Remove from Favorites' : 'Add to Favorites'} className={actionButton}><Heart className={`h-4 w-4 shrink-0 transition-colors duration-200 ${isTalentFavorite ? 'fill-current text-red-500 drop-shadow-[0_0_6px_rgba(239,68,68,0.65)]' : 'text-zinc-400 group-hover/btn:text-red-400'}`} /></button>
              </div>}
            </div>
            {isTitle && <AnimatePresence initial={false}>
              {listPickerKey === key && <motion.div
                key="list-picker"
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -6, scale: 0.98 }}
                animate={reduceMotion ? { opacity: 1 } : { opacity: 1, height: 'auto', y: 0, scale: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -4, scale: 0.98 }}
                transition={reduceMotion ? { duration: 0.15 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: 'top center' }}
                className="overflow-hidden"
              >
                <div className="relative mx-2 mb-2 overflow-hidden rounded-[20px] border border-white/[0.12] bg-[#0c0d10]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_20px_45px_-18px_rgba(0,0,0,0.95)] backdrop-blur-2xl backdrop-saturate-150">
                  <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                  <div className="pointer-events-none absolute -top-16 right-4 h-28 w-40 rounded-full bg-fuchsia-500/20 blur-3xl" />
                  <div className="relative flex items-center gap-2 px-3 pb-2 pt-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-[0_2px_10px_rgba(217,70,239,0.45)]">
                      <ListChecks className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                    </span>
                    <span className="flex-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-300">Manage list</span>
                    {folderOptions.length > 0 && <span className="rounded-full border border-fuchsia-400/20 bg-fuchsia-500/10 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-fuchsia-200">{folderOptions.filter((folder) => folderMember[folder.id]).length}/{folderOptions.length}</span>}
                  </div>
                  <div className="relative space-y-0.5 px-1.5 pb-1.5">
                    {folderOptions.length
                      ? folderOptions.map((folder, index) => {
                        const selected = Boolean(folderMember[folder.id]);
                        return <motion.button
                          key={folder.id}
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() => void toggleFolderItem(result, folder)}
                          aria-pressed={selected}
                          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, delay: reduceMotion ? 0 : 0.04 + index * 0.035, ease: [0.22, 1, 0.36, 1] }}
                          whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                          className={`group flex min-h-[44px] w-full items-center gap-3 rounded-[14px] px-2.5 py-2 text-left text-[13px] font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400/60 disabled:opacity-60 ${selected ? 'bg-gradient-to-r from-fuchsia-500/[0.22] via-violet-500/[0.12] to-transparent text-white ring-1 ring-inset ring-fuchsia-400/25' : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'}`}
                        >
                          <motion.span
                            whileTap={reduceMotion ? undefined : { scale: 0.82 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 26, mass: 0.7 }}
                            className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[8px] transition-[background-color,border-color,box-shadow] duration-200 ${selected ? 'border border-fuchsia-300/60 bg-gradient-to-br from-fuchsia-500 to-violet-600 text-white shadow-[0_2px_12px_rgba(217,70,239,0.55)]' : 'border border-white/20 bg-white/[0.04] text-transparent group-hover:border-fuchsia-400/50 group-hover:bg-fuchsia-500/10'}`}
                          >
                            <Check className={`h-3.5 w-3.5 stroke-[3.5] transition-all duration-200 ${selected ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`} aria-hidden="true" />
                          </motion.span>
                          <span className={`min-w-0 flex-1 truncate transition-colors duration-200 ${selected ? 'font-semibold' : ''}`}>{folder.name}</span>
                          <span className={`shrink-0 text-[10px] font-semibold uppercase tracking-[0.1em] transition-all duration-200 ${selected ? 'translate-x-0 text-fuchsia-300 opacity-100' : 'translate-x-1 text-zinc-500 opacity-0 group-hover:opacity-60'}`}>In list</span>
                        </motion.button>;
                      })
                      : <div className="flex flex-col items-center gap-1.5 px-3 py-4 text-center">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-500"><ListPlus className="h-4 w-4" aria-hidden="true" /></span>
                        <p className="text-[12px] font-medium text-zinc-300">No custom lists yet</p>
                        <p className="text-[11px] text-zinc-500">Create one in My List to group titles here.</p>
                      </div>}
                  </div>
                </div>
              </motion.div>}
            </AnimatePresence>}
          </div>;
        })}
      </div>
    </div>
  );

  const quickLinks = [
    { label: 'My List', detail: 'Saved for later', icon: ListPlus, path: '/mylist' },
    { label: 'Watched', detail: 'Your viewing history', icon: Eye, path: '/history' },
    { label: 'Watchlist', detail: 'Your watchlist', icon: Bookmark, path: '/watchlist' },
    { label: 'Favorites', detail: 'Loved it', icon: Heart, path: '/favourites' },
    { label: 'Film Diary', detail: 'Notes, stats & Year in Film', icon: Film, path: '/diary' },
    { label: 'Franchises', detail: 'Release & story watch order', icon: Clapperboard, path: '/franchises' },
    { label: 'Community', detail: 'Polls & weekly club pick', icon: Users, path: '/community' },
    { label: "Director's Cut", detail: 'Cinematic lineage map', icon: Clapperboard, path: '/directors-cut' }
  ];

  return (
    <>
      <nav className="pointer-events-none fixed inset-x-0 top-0 z-[80] w-full border-0 bg-black/45 pt-safe text-white backdrop-blur-2xl backdrop-saturate-150">
        {ambient?.src && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
            <motion.img
              key={ambient.src}
              src={ambient.src}
              alt=""
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.6 }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
              className="absolute inset-0 h-full w-full scale-110 object-cover blur-[60px] saturate-[1.75] brightness-[0.78]"
            />
            <div
              className="absolute inset-0"
              style={{
                background: ambient.palette
                  ? `linear-gradient(90deg, hsl(${ambient.palette.primary} / 0.45), transparent 45%, hsl(${ambient.palette.secondary} / 0.4))`
                  : 'linear-gradient(180deg, rgba(5,6,8,0.35), rgba(5,6,8,0.55))',
              }}
            />
            <div className="absolute inset-0 bg-black/25" />
          </div>
        )}
        <div className="pointer-events-auto relative mx-auto flex h-[62px] max-w-[1500px] items-center gap-2 px-3 sm:px-6 lg:h-[76px]">
          <Link to="/home" onClick={closePanels} aria-label="Cinescape home" className="flex shrink-0 items-center gap-2 rounded-xl py-1.5">
            <img src="/Cinescape_Logo.svg" alt="" className="h-8 w-8 object-contain drop-shadow-[0_0_12px_rgba(239,68,68,0.6)]" />
            <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="hidden h-5 w-auto sm:block" />
          </Link>
          <div className="absolute left-[62px] top-0 flex h-[53px] items-center rounded-b-[23px] border border-t-0 border-white/[0.12] bg-black/90 px-2 shadow-[0_10px_28px_rgba(0,0,0,0.35),inset_0_-1px_0_rgba(255,255,255,0.07)] backdrop-blur-xl sm:left-[78px] lg:hidden">
            <button type="button" onClick={() => searchOpen ? setSearchOpen(false) : openSearch()} aria-label="Search" className="press-sm flex h-11 w-11 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-white/10 hover:text-white"><Search className="h-[18px] w-[18px]" /></button>
          </div>
          <div className="hidden lg:flex absolute left-1/2 top-0 z-10 -translate-x-1/2 items-center gap-1 rounded-b-[34px] border border-t-0 border-white/[0.08] bg-black px-4 pb-3 pt-3 shadow-[0_16px_35px_rgba(0,0,0,0.35)] before:pointer-events-none before:absolute before:-left-8 before:top-0 before:h-8 before:w-8 before:bg-[radial-gradient(circle_at_0_100%,transparent_32px,#000_33px)] after:pointer-events-none after:absolute after:-right-8 after:top-0 after:h-8 after:w-8 after:bg-[radial-gradient(circle_at_100%_100%,transparent_32px,#000_33px)]">
            <button type="button" onClick={() => searchOpen ? setSearchOpen(false) : openSearch()} aria-label="Search" className="relative flex items-center justify-center rounded-xl p-3 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"><Search className="h-[17px] w-[17px]" /></button>
            {navItems.map(item => {
              const active = location.pathname === item.path || activeSection === item.sectionId;
              return <Link key={item.path} to={item.path} title={item.label} aria-label={item.label} className={`relative rounded-xl p-3 transition-colors ${active ? 'bg-white/10 text-red-400' : 'text-zinc-400 hover:bg-white/10 hover:text-white'}`}><item.icon className="h-[17px] w-[17px]" />{active && <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-red-500" />}</Link>;
            })}
          </div>
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <NotificationBell />
            <button type="button" onClick={() => { setIsTrayOpen(v => !v); setSearchOpen(false); setProfileOpen(false); }} aria-label={isTrayOpen ? 'Close menu' : 'Open menu'} aria-expanded={isTrayOpen} className="press-sm flex h-11 w-11 items-center justify-center rounded-full text-zinc-200 transition hover:bg-black/60 lg:hidden">{isTrayOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
            <div ref={profileRef} className="relative">
              <button type="button" onClick={() => { setProfileOpen(v => !v); setIsTrayOpen(false); setSearchOpen(false); }} aria-label="Account menu" aria-expanded={profileOpen} className="press-sm flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-black/70 transition hover:border-white/40">
                <UserAvatar name={profileName || getGoogleName(user)} photo={photoUrl} mode={avatarMode} className="h-full w-full rounded-full text-base" />
              </button>
              {profileOpen && <div className="absolute right-0 top-full mt-3 w-[min(300px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-white/10 bg-[#090909] p-2 shadow-[0_20px_65px_rgba(0,0,0,0.8)]">
                <div className="border-b border-white/10 px-3 py-3"><div className="flex min-w-0 items-center gap-1.5"><p className="truncate text-sm font-semibold text-white">{profileName || user?.displayName || 'Cinescape account'}</p>{isFounderUid(user?.uid) && <FounderBadge size="sm" className="shrink-0" />}</div><p className="mt-1 truncate text-xs text-zinc-500">{user?.email || 'Your account'}</p></div>
                {profilePrivate && <Link to="/settings" onClick={closePanels} className="mt-2 flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-[11px] leading-snug text-amber-200 hover:bg-amber-400/15"><AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>Your profile is private. Turn it public to show up in member search and activity.</span></Link>}
                <Link to="/profile" onClick={closePanels} className="mt-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-zinc-300 hover:bg-white/10 hover:text-white"><User className="h-4 w-4" />Profile</Link>
                <Link to="/settings" onClick={closePanels} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-zinc-300 hover:bg-white/10 hover:text-white"><Settings className="h-4 w-4" />Settings</Link>
                <button type="button" onClick={() => { closePanels(); window.dispatchEvent(new CustomEvent('cinescape:shortcuts')); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-zinc-300 hover:bg-white/10 hover:text-white"><Keyboard className="h-4 w-4" />Keyboard shortcuts<span className="ml-auto rounded border border-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-500">?</span></button>
                <button type="button" onClick={handleSignOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-zinc-300 hover:bg-red-500/10 hover:text-red-400"><LogOut className="h-4 w-4" />Sign out</button>
                {error && <p className="px-3 py-2 text-xs text-red-400">{error}</p>}
              </div>}
            </div>
          </div>
        </div>
      </nav>
      <div aria-hidden="true" className="h-[calc(62px+env(safe-area-inset-top,0px))] w-full shrink-0 lg:h-[calc(76px+env(safe-area-inset-top,0px))]" />
      <div className={`fixed inset-0 z-[75] transition-all duration-300 lg:hidden ${isTrayOpen ? 'visible opacity-100' : 'invisible pointer-events-none opacity-0'}`}>
        <button aria-label="Close navigation" onClick={() => setIsTrayOpen(false)} className="absolute inset-0 bg-black/70" />
        <div className={`absolute inset-x-2 top-[calc(62px+env(safe-area-inset-top,0px))] max-h-[calc(100dvh-72px)] overflow-hidden rounded-b-[28px] border border-t-0 border-white/[0.14] bg-[#08090b]/85 px-4 pb-4 pt-3 shadow-[0_24px_65px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.09)] backdrop-blur-[32px] backdrop-saturate-150 transition-transform duration-300 ${isTrayOpen ? 'translate-y-0' : '-translate-y-5'}`}>
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-12 top-0 h-40 w-40 rounded-full bg-red-500/[0.055] blur-[65px]" />
          <div className="relative space-y-1">
            {navItems.map(item => { const active = location.pathname === item.path; return <Link key={item.path} to={item.path} onClick={closePanels} className={`flex items-center gap-4 rounded-xl px-3 py-2.5 text-[14px] transition ${active ? 'border border-red-400/20 bg-gradient-to-r from-red-500/15 to-white/[0.035] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]' : 'border border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-white'}`}><item.icon className={`h-[19px] w-[19px] ${active ? 'text-red-500' : ''}`} /><span>{item.label}</span>{active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-red-500" />}</Link>; })}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <Link to="/diary" onClick={closePanels} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.035] px-2 py-2.5 text-[11px] font-semibold text-zinc-300 transition hover:bg-white/[0.07] hover:text-white"><Film className="h-3.5 w-3.5" />Diary</Link>
            <Link to="/franchises" onClick={closePanels} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.035] px-2 py-2.5 text-[11px] font-semibold text-zinc-300 transition hover:bg-white/[0.07] hover:text-white"><Clapperboard className="h-3.5 w-3.5" />Franchises</Link>
            <Link to="/community" onClick={closePanels} className="flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.035] px-2 py-2.5 text-[11px] font-semibold text-zinc-300 transition hover:bg-white/[0.07] hover:text-white"><Users className="h-3.5 w-3.5" />Community</Link>
          </div>
          <div className="my-2 h-px bg-white/10" />
          <button type="button" onClick={() => { closePanels(); window.dispatchEvent(new CustomEvent('cinescape:shortcuts')); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] text-zinc-400 hover:bg-white/5 hover:text-white"><Keyboard className="h-[18px] w-[18px]" /><span>Keyboard shortcuts</span><span className="ml-auto rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-zinc-500">?</span></button>
          <Link to="/profile" onClick={closePanels} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] text-zinc-300 hover:bg-white/5 hover:text-white"><UserAvatar name={profileName || getGoogleName(user)} photo={photoUrl} mode={avatarMode} className="h-8 w-8 rounded-full text-sm" /><span className="min-w-0 flex-1 truncate font-medium">{profileName || user?.displayName || user?.email?.split("@")[0] || "Profile"}</span><ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" /></Link>
          <div className="mt-2 flex items-center justify-center gap-2">
            <img src="/Cinescape_Logo.svg" alt="" className="h-4 w-4 object-contain" />
            <img src="/Cinescape_Wordmark.svg" alt="Cinescape" className="h-4 w-auto object-contain" />
          </div>
        </div>
      </div>
      <div className={`fixed inset-0 z-[90] transition-all duration-300 ${searchOpen ? 'visible opacity-100' : 'invisible pointer-events-none opacity-0'}`}>
        <button type="button" aria-label="Close search" onClick={() => setSearchOpen(false)} className="absolute inset-0 bg-black/45 backdrop-blur-[9px]" />
        <div className={`absolute left-1/2 top-[calc(70px+env(safe-area-inset-top,0px))] w-[calc(100%-28px)] max-w-[460px] -translate-x-1/2 transition-all duration-300 md:top-[calc(90px+env(safe-area-inset-top,0px))] ${searchOpen ? 'translate-y-0 scale-100 opacity-100' : '-translate-y-3 scale-[0.98] opacity-0'}`}>
          <div className="relative isolate overflow-hidden rounded-[22px] border border-white/[0.18] bg-[#0a0a0d]/65 p-3 shadow-[0_30px_100px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-[36px] backdrop-saturate-[1.6] sm:p-4">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
            <div aria-hidden="true" className="pointer-events-none absolute -left-20 -top-24 h-48 w-48 rounded-full bg-red-500/[0.09] blur-[65px]" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -right-20 h-48 w-48 rounded-full bg-blue-500/[0.06] blur-[70px]" />
            <form onSubmit={handleSearch} className="flex items-center gap-2 border-b border-white/10 pb-3">
              <Search className="ml-2 h-5 w-5 shrink-0 text-zinc-500" />
              <input ref={searchRef} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search titles or jump to..." aria-label="Search films, series and talents" className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[15px] text-white outline-none placeholder:text-zinc-500" />
              {searchQuery && <button type="button" onClick={() => setSearchQuery('')} aria-label="Clear search text" title="Clear search text" className="flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"><X className="h-3.5 w-3.5" /><span className="hidden sm:inline">Clear</span></button>}
              <button type="button" onClick={() => setSearchOpen(false)} aria-label="Close search" title="Close search (Esc)" className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-2.5 text-[11px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] transition hover:bg-white/[0.16] active:scale-95"><span>Close</span><X className="h-3.5 w-3.5" /></button>
            </form>
            <div className="relative max-h-[min(75dvh,650px)] overflow-y-auto overscroll-contain pt-2">
              {!searchQuery.trim() ? <div className="space-y-0.5">{quickLinks.map(link => <Link key={link.label} to={link.path} onClick={closePanels} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-zinc-400 transition hover:bg-white/5 hover:text-white"><link.icon className="h-[17px] w-[17px]" /><span>{link.label}</span><span className="ml-auto text-xs text-zinc-600">{link.detail}</span></Link>)}</div> : <div className="relative min-h-[80px] pb-2"><SearchDropdownContent /></div>}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default Navbar;