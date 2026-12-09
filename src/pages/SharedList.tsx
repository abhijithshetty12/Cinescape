import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { readDocumentId, readMemberUid, sharedListPath } from '../utils/routes.ts';
import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import { ArrowLeft, Heart, LockKeyhole } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { db } from '../config/firebase.ts';
import PosterImage from '../components/PosterImage.tsx';
import {
  getPublicProfile,
  PublicProfileRecord,
  SharedCollectionLikeState,
  subscribeSharedCollectionLikes,
  toggleSharedCollectionLike,
} from '../services/socialService.ts';

type SharedTitle = {
  id: number;
  title: string;
  type: 'movie' | 'tv';
  poster?: string | null;
  backdrop?: string | null;
  releaseYear?: string;
  overview?: string;
};

type CollectionDetails = {
  name: string;
  description: string;
  visibility: string;
  coverImage: string;
  coverBackdrops: string[];
  coverMode: 'auto' | 'single' | 'collage' | 'rotate';
  accent: string;
};

const collectionAccents: Record<string, string> = { amber: '#f59e0b', red: '#ef4444', cyan: '#06b6d4', violet: '#8b5cf6', emerald: '#10b981', blue: '#3b82f6', auto: '#f59e0b' };

const imageUrl = (value: string) => {
  if (!value) return '';
  if (/^(https?:|data:)/i.test(value)) return value;
  return 'https://image.tmdb.org/t/p/w1280' + (value.startsWith('/') ? value : '/' + value);
};

const normalizeMediaRouteId = (value: unknown) => String(value ?? '').replace(/^(movie|tv)[-_]/i, '');

const SharedList: React.FC<{ routeOwnerUid?: string; routeFolderId?: string }> = ({ routeOwnerUid, routeFolderId }) => {
  const { ownerUid: ownerUidParam = '', folderId: folderIdParam = '' } = useParams();
  const ownerUid = routeOwnerUid || readMemberUid(ownerUidParam);
  const folderId = routeFolderId || readDocumentId(folderIdParam);
  const navigate = useNavigate();
  const { user } = useAuth();
  const [list, setList] = useState<CollectionDetails | null>(null);
  const [owner, setOwner] = useState<PublicProfileRecord | null>(null);
  const [titles, setTitles] = useState<SharedTitle[]>([]);
  const [likes, setLikes] = useState<SharedCollectionLikeState>({ liked: false, count: 0 });
  const [likeBusy, setLikeBusy] = useState(false);
  const [likeError, setLikeError] = useState('');
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [coverIndex, setCoverIndex] = useState(0);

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
        const directoryProfile: PublicProfileRecord | null = directorySnapshot.exists() ? {
          ownerUid,
          displayName: String(directory?.ownerName || 'Cinescape Member'),
          username: '',
          avatarUrl: typeof directory?.avatarUrl === 'string' ? directory.avatarUrl : null,
        } : null;
        setOwner(ownerProfile?.displayName && ownerProfile.displayName !== 'Cinescape Member' ? ownerProfile : directoryProfile || ownerProfile);
        setList({
          name: String(data.name || 'My List'),
          description: String(data.description || ''),
          visibility: String(data.visibility || 'private'),
          coverImage: String(data.coverImage || ''),
          coverBackdrops: Array.isArray(data.coverBackdrops) ? data.coverBackdrops.filter((item: unknown): item is string => typeof item === 'string') : [],
          coverMode: ['single', 'collage', 'rotate'].includes(data.coverMode) ? data.coverMode : 'auto',
          accent: String(data.accent || 'auto'),
        });
        setTitles(itemSnapshot.docs.map((entry) => {
          const item = entry.data();
          const parsedId = Number(normalizeMediaRouteId(item.id ?? item.movieId ?? item.mediaId));
          return {
            id: parsedId,
            title: String(item.title || 'Untitled'),
            type: item.type === 'tv' || item.mediaType === 'tv' ? 'tv' : 'movie',
            poster: typeof (item.poster ?? item.posterPath) === 'string' ? (item.poster ?? item.posterPath) : null,
            backdrop: typeof item.backdrop === 'string' ? item.backdrop : null,
            releaseYear: String(item.releaseYear || ''),
            overview: String(item.overview || ''),
          };
        }).filter((item) => Number.isFinite(item.id) && item.id > 0));
      } catch {
        if (active) setUnavailable(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [ownerUid, folderId, user?.uid]);

  const coverCandidates = list ? (list.coverBackdrops.length ? list.coverBackdrops : titles.map((title) => title.backdrop || title.poster || '').filter(Boolean)) : [];
  const coverMode = list?.coverMode || 'auto';
  const heroCover = list ? coverMode === 'single' ? list.coverImage || coverCandidates[0] || '' : coverMode === 'rotate' ? coverCandidates[coverIndex % Math.max(coverCandidates.length, 1)] || list.coverImage : list.coverImage || coverCandidates[0] || '' : '';

  useEffect(() => {
    if (coverMode !== 'rotate' || coverCandidates.length < 2) return;
    const timer = window.setInterval(() => setCoverIndex((index) => (index + 1) % coverCandidates.length), 5200);
    return () => window.clearInterval(timer);
  }, [coverMode, coverCandidates.length]);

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

  const accent = collectionAccents[list?.accent || 'auto'] || collectionAccents.auto;

  return (
    <main className="min-h-screen bg-[#080809] px-4 pb-16 pt-24 text-white sm:px-8 sm:pt-28">
      <div className="mx-auto max-w-7xl">
        <Link to="/" className="mb-7 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-zinc-400 transition hover:text-white"><ArrowLeft className="h-4 w-4" />Cinescape</Link>
        {loading ? <div role="status" className="py-24 text-center text-sm text-zinc-500">Loading collection…</div> : unavailable ? (
          <section className="mx-auto max-w-md rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-center">
            <LockKeyhole className="mx-auto h-8 w-8 text-zinc-500" />
            <h1 className="mt-4 text-xl font-black">This collection isn’t available</h1>
            <p className="mt-2 text-sm text-zinc-500">The owner may have made it private or the link may be out of date.</p>
          </section>
        ) : list && (
          <>
            <header className="relative mb-8 min-h-[280px] overflow-hidden rounded-[20px] border border-white/10 bg-[#050505] shadow-[0_20px_60px_rgba(0,0,0,.6)] sm:min-h-[390px] sm:rounded-3xl" style={{ borderColor: `${accent}40` }}>
              {coverMode === 'collage' && coverCandidates.length > 1 ? <div className="absolute inset-0 z-0 grid grid-cols-[1.5fr_1fr] gap-1.5 p-1.5 sm:gap-2 sm:p-2"><img src={imageUrl(coverCandidates[0])} alt="" className="h-full w-full rounded-xl object-cover sm:rounded-2xl" /><div className="grid grid-rows-2 gap-1.5 sm:gap-2">{coverCandidates.slice(1, 3).map((image, index) => <img key={image + index} src={imageUrl(image)} alt="" className="h-full w-full rounded-xl object-cover sm:rounded-2xl" />)}</div></div> : heroCover ? <img key={heroCover} src={imageUrl(heroCover)} alt="" className="absolute inset-0 z-0 h-full w-full object-cover transition-opacity duration-700" /> : <div className="absolute inset-0 z-0" style={{ background: `radial-gradient(ellipse at 70% 15%, ${accent}55, transparent 55%), linear-gradient(130deg, #171717, #050505)` }} />}
              <div aria-hidden="true" className="absolute inset-0 z-[1] bg-gradient-to-r from-black via-black/75 to-black/20" />
              <div aria-hidden="true" className="absolute inset-0 z-[1] bg-gradient-to-t from-[#080809] via-transparent to-black/20" />
              <div className="relative z-10 flex min-h-[280px] flex-col justify-end p-4 sm:min-h-[390px] sm:p-10">
                <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-black/40 px-3 py-1 text-[10px] font-bold uppercase tracking-[.16em] text-rose-100 backdrop-blur">{list.visibility === 'public' ? 'Public collection' : 'Unlisted collection'}</span>
                <h1 className="mt-4 max-w-4xl break-words text-3xl font-black tracking-tight text-white sm:text-5xl">{list.name}</h1>
                {list.description && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-200 sm:text-base">{list.description}</p>}
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Link to={'/members/' + ownerUid} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 bg-black/35 py-1.5 pl-1.5 pr-4 text-sm font-semibold text-white backdrop-blur hover:bg-black/55">
                    <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-zinc-800">{owner?.avatarUrl ? <img src={owner.avatarUrl} alt="" className="h-full w-full object-cover" /> : <i className="fa-solid fa-user text-xs text-zinc-500" aria-hidden="true" />}</span>
                    {owner?.displayName || 'Cinescape Member'}
                  </Link>
                  <span className="text-xs text-zinc-300">{titles.length} {titles.length === 1 ? 'title' : 'titles'}</span>
                  <button type="button" onClick={() => void handleLike()} disabled={!user?.uid || user.uid === ownerUid || likeBusy} aria-pressed={likes.liked} className={likes.liked ? 'inline-flex min-h-10 items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/20 px-4 text-xs font-bold text-rose-100 disabled:opacity-50' : 'inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 bg-black/35 px-4 text-xs font-bold text-zinc-200 backdrop-blur hover:bg-black/55 disabled:opacity-50'}><Heart className={likes.liked ? 'h-4 w-4 fill-current' : 'h-4 w-4'} />{likes.liked ? 'Liked' : 'Like'} · {likes.count}</button>
                </div>
                {likeError && <p role="alert" className="mt-3 text-xs text-red-300">{likeError}</p>}
              </div>
            </header>
            {titles.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
              {titles.map((title) => (
                <Link
                  key={`${title.type}-${title.id}`}
                  to={`/${title.type === 'tv' ? 'tv' : 'movie'}/${normalizeMediaRouteId(title.id)}`}
                  className="group block min-w-0 overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] transition hover:-translate-y-1 hover:border-white/20"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
                    <PosterImage
                      src={title.poster || ''}
                      size="w342"
                      alt={title.title}
                      fallbackLabel="Missing poster"
                      sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 18vw"
                      imageClassName="transition duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-3">
                    <h2 className="truncate text-sm font-bold text-zinc-100 group-hover:text-white">{title.title}</h2>
                    <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                      {title.type === 'tv' ? 'Series' : 'Movie'}{title.releaseYear ? ' · ' + title.releaseYear.slice(0, 4) : ''}
                    </p>
                  </div>
                </Link>
              ))}
            </div> : <div className="rounded-3xl border border-white/10 bg-white/[0.025] py-16 text-center text-sm text-zinc-500">This collection is empty.</div>}
          </>
        )}
      </div>
    </main>
  );
};

export default SharedList;