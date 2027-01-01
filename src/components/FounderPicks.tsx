import React, { useEffect, useMemo, useState } from 'react';
import { mediaRoutePath } from '../utils/routes.ts';
import { Link } from 'react-router-dom';
import { HiMagnifyingGlass, HiPlus, HiStar, HiTrash, HiXMark } from 'react-icons/hi2';
import { CircleNotchIcon } from '@phosphor-icons/react';
import { motion, useReducedMotion } from 'framer-motion';
import { TMDB_API_KEY } from '../config/env.ts';
import { FOUNDER_PICKS, FounderPickTitle } from '../config/founder.ts';
import {
  defaultFounderPickTitles,
  saveFounderPickMeta,
  saveFounderPickTitles,
  subscribeFounderPicks,
  type FounderPickMeta,
  type FounderPickTitles,
} from '../services/founderPicksService.ts';
import PosterImage from './PosterImage.tsx';
import BatIcon from './BatIcon.tsx';

type TitleDetails = {
  title: string;
  posterPath: string;
  year: string;
};

type SearchResult = {
  id: string;
  mediaType: 'movie' | 'tv';
  name: string;
  posterPath: string;
  year: string;
};

const detailsCache = new Map<string, TitleDetails>();

const keyOf = (item: FounderPickTitle) => `${item.mediaType}-${item.id}`;

const fetchDetails = async (item: FounderPickTitle): Promise<TitleDetails> => {
  const key = keyOf(item);
  const cached = detailsCache.get(key);
  if (cached) return cached;
  if (!TMDB_API_KEY) return { title: item.name, posterPath: item.posterPath ?? '', year: item.year ?? '' };
  const response = await fetch(
    `https://api.themoviedb.org/3/${item.mediaType}/${item.id}?api_key=${TMDB_API_KEY}&language=en-US`,
  );
  if (!response.ok) throw new Error('TMDB request failed');
  const data = await response.json();
  const details: TitleDetails = {
    title: String(data.title ?? data.name ?? item.name),
    posterPath: typeof data.poster_path === 'string' ? data.poster_path : item.posterPath ?? '',
    year: String(data.release_date ?? data.first_air_date ?? '').slice(0, 4),
  };
  detailsCache.set(key, details);
  return details;
};

type FounderPicksProps = {
  className?: string;
  compact?: boolean;
  editable?: boolean;
};

const FounderPicks: React.FC<FounderPicksProps> = ({ className = '', compact = false, editable = false }) => {
  const [activeId, setActiveId] = useState(
    FOUNDER_PICKS.find((collection) => collection.featured)?.id ?? FOUNDER_PICKS[0]?.id ?? '',
  );
  const [titles, setTitles] = useState<FounderPickTitles>(() =>
    Object.fromEntries(FOUNDER_PICKS.map((collection) => [collection.id, collection.titles])),
  );
  const [meta, setMeta] = useState<Record<string, FounderPickMeta>>({});
  const [draft, setDraft] = useState({ title: '', tagline: '', description: '' });
  const [details, setDetails] = useState<Record<string, TitleDetails>>({});
  const [editing, setEditing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  const collections = useMemo(
    () => FOUNDER_PICKS.map((collection) => ({
      ...collection,
      title: meta[collection.id]?.title ?? collection.title,
      tagline: meta[collection.id]?.tagline ?? collection.tagline,
      description: meta[collection.id]?.description ?? collection.description,
    })),
    [meta],
  );

  const active = useMemo(
    () => collections.find((collection) => collection.id === activeId) ?? collections[0],
    [activeId, collections],
  );

  const activeTitles = useMemo(
    () => (active ? titles[active.id] ?? [] : []),
    [active, titles],
  );

  useEffect(() => {
    const unsubscribe = subscribeFounderPicks(
      (state) => {
        setTitles(state.titles);
        setMeta(state.meta);
      },
      () => {
        setTitles(defaultFounderPickTitles());
        setMeta({});
      },
    );
    return () => unsubscribe();
  }, []);

  const activeIdValue = active?.id ?? '';
  const activeTitle = active?.title ?? '';
  const activeTagline = active?.tagline ?? '';
  const activeDescription = active?.description ?? '';

  useEffect(() => {
    if (!activeIdValue) return;
    setDraft({ title: activeTitle, tagline: activeTagline, description: activeDescription });
  }, [activeIdValue, activeTitle, activeTagline, activeDescription]);

  useEffect(() => {
    if (!editable || !editing) return;
    const term = searchTerm.trim();
    if (term.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `https://api.themoviedb.org/3/search/multi?api_key=${TMDB_API_KEY}&language=en-US&query=${encodeURIComponent(term)}&page=1&include_adult=false`,
        );
        if (!response.ok) throw new Error('TMDB search failed');
        const data = await response.json();
        const mapped: SearchResult[] = (Array.isArray(data?.results) ? data.results : [])
          .filter((item: any) => item?.media_type === 'movie' || item?.media_type === 'tv')
          .slice(0, 12)
          .map((item: any) => ({
            id: String(item.id),
            mediaType: item.media_type,
            name: String(item.title ?? item.name ?? 'Untitled'),
            posterPath: typeof item.poster_path === 'string' ? item.poster_path : '',
            year: String(item.release_date ?? item.first_air_date ?? '').slice(0, 4),
          }));
        if (alive) {
          setResults(mapped);
          setMessage('');
        }
      } catch {
        if (alive) {
          setResults([]);
          setMessage('Search is unavailable now. Try again in a moment.');
        }
      } finally {
        if (alive) setSearching(false);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [searchTerm, editable, editing]);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    const reason = (item: FounderPickTitle): TitleDetails => ({
      title: item.name,
      posterPath: item.posterPath ?? '',
      year: item.year ?? '',
    });
    const apply = () => {
      setDetails(Object.fromEntries(
        activeTitles.map((item) => [keyOf(item), detailsCache.get(keyOf(item)) ?? reason(item)]),
      ));
    };
    const missing = activeTitles.filter((item) => !detailsCache.has(keyOf(item)));
    if (!missing.length) {
      apply();
      return;
    }
    void Promise.allSettled(missing.map((item) => fetchDetails(item))).then(() => {
      if (alive) apply();
    });
    return () => { alive = false; };
  }, [active, activeTitles]);

  if (!active) return null;

  const commit = async (next: FounderPickTitle[]) => {
    const collectionId = active.id;
    const previous = titles;
    setTitles((current) => ({ ...current, [collectionId]: next }));
    setSaving(true);
    setMessage('');
    try {
      await saveFounderPickTitles(collectionId, next);
    } catch {
      setTitles(previous);
      setMessage('Could not save. Publish the Firestore rules, then try again.');
    } finally {
      setSaving(false);
    }
  };

  const commitDetails = async () => {
    const collectionId = active.id;
    const previous = meta;
    setMeta({
      ...meta,
      [collectionId]: {
        title: draft.title.trim(),
        tagline: draft.tagline.trim(),
        description: draft.description.trim(),
      },
    });
    setSaving(true);
    setMessage('');
    try {
      await saveFounderPickMeta(collectionId, draft);
    } catch {
      setMeta(previous);
      setMessage('Could not save the details. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const addTitle = (item: FounderPickTitle) => {
    if (activeTitles.some((title) => title.id === item.id && title.mediaType === item.mediaType)) return;
    void commit([...activeTitles, item]);
  };

  const removeTitle = (item: FounderPickTitle) => {
    void commit(activeTitles.filter((title) => !(title.id === item.id && title.mediaType === item.mediaType)));
  };

  const moveTitle = (target: FounderPickTitle) => {
    if (!draggedKey) return;
    const from = activeTitles.findIndex((title) => keyOf(title) === draggedKey);
    const to = activeTitles.findIndex((title) => keyOf(title) === keyOf(target));
    setDraggedKey(null);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...activeTitles];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    void commit(next);
  };

  return (
    <section aria-labelledby="founder-picks-title" className={`founder-picks ${className}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="founder-eyebrow">
            <BatIcon className="h-3 w-[27px]" />
            Founder&rsquo;s Picks
          </p>
          <h2 id="founder-picks-title" className="mt-2 text-lg font-extrabold tracking-tight text-white sm:text-xl">
            Stories that stay with you.
          </h2>
        </div>
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <p className="max-w-xs text-[11px] leading-relaxed text-zinc-400">
            Hand-picked by the founder. No algorithm, only films worth your evening.
          </p>
          {editable && (
            <button
              type="button"
              onClick={() => {
                setEditing((value) => !value);
                setDraggedKey(null);
                setMessage('');
              }}
              className="press-sm focus-ring inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition duration-200 hover:border-white/20 hover:bg-white/[0.07]"
            >
                              {editing ? <HiXMark className="h-3 w-3" aria-hidden="true" /> : <HiMagnifyingGlass className="h-3 w-3" aria-hidden="true" />}
              {editing ? 'Close editor' : 'Edit picks'}
            </button>
          )}
        </div>
      </div>

      <div className={`founder-pick-rail mt-5 grid gap-2 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
        {collections.map((collection, index) => {
          const isActive = collection.id === active.id;
          const count = (titles[collection.id] ?? []).length;
          return (
            <button
              key={collection.id}
              type="button"
              onClick={() => {
                setActiveId(collection.id);
                setDraggedKey(null);
                setMessage('');
              }}
              aria-pressed={isActive}
              className={`founder-pick-card focus-ring ${isActive ? 'is-active' : ''}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="founder-pick-index">{String(index + 1).padStart(2, '0')}</span>
                {collection.featured && (
                  <span className="founder-pin">
                    <HiStar size={11} aria-hidden="true" />
                    Pinned
                  </span>
                )}
              </span>
              <span className="mt-2 block text-sm font-bold leading-snug text-white">{collection.title}</span>
              <span className="mt-1 block text-[11px] leading-relaxed text-zinc-400">{collection.tagline}</span>
              <span className="mt-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 tabular-nums">{count} titles</span>
            </button>
          );
        })}
      </div>

      <div className="founder-panel mt-5 p-4 sm:p-5">
        <motion.div
          key={active.id}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, ease: [0.2, 0.8, 0.2, 1] }}
        >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[15px] font-semibold tracking-tight text-white">{active.title}</h3>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 tabular-nums">
            {saving ? 'Saving…' : `${activeTitles.length} titles`}
          </span>
        </div>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-zinc-400 sm:text-xs">{active.description}</p>

        {editable && editing && (
          <div className="founder-reveal mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Collection details</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Title
                <input
                  type="text"
                  value={draft.title}
                  onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                  maxLength={60}
                  className="focus-ring mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-base font-normal normal-case tracking-normal text-white transition duration-200 focus:border-white/25 sm:text-xs"
                />
              </label>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Tagline
                <input
                  type="text"
                  value={draft.tagline}
                  onChange={(event) => setDraft((current) => ({ ...current, tagline: event.target.value }))}
                  maxLength={120}
                  className="focus-ring mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-base font-normal normal-case tracking-normal text-white transition duration-200 focus:border-white/25 sm:text-xs"
                />
              </label>
            </div>
            <label className="mt-2 block text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Description
              <textarea
                rows={2}
                value={draft.description}
                onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
                maxLength={240}
                className="focus-ring mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-base font-normal normal-case tracking-normal leading-relaxed text-white transition duration-200 focus:border-white/25 sm:text-xs"
              />
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={commitDetails}
                disabled={saving || !draft.title.trim()}
                className="press-sm focus-ring inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white transition duration-200 hover:bg-red-500 disabled:opacity-60"
              >
                {saving && <CircleNotchIcon className="h-3 w-3 animate-spin" weight="bold" aria-hidden="true" />}
                Save details
              </button>
              <button
                type="button"
                onClick={() => setDraft({ title: activeTitle, tagline: activeTagline, description: activeDescription })}
                className="press-sm focus-ring rounded-full border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-zinc-300 transition duration-200 hover:border-white/25 hover:text-white"
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {editable && editing && (
          <div className="founder-reveal mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <label htmlFor="founder-pick-search" className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Add to {active.title}
            </label>
            <div className="relative mt-2">
              <HiMagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
              <input
                id="founder-pick-search"
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search a film or series by name"
                className="focus-ring w-full rounded-lg border border-white/10 bg-black/40 py-2 pl-9 pr-9 text-base text-white placeholder:text-zinc-500 transition duration-200 focus:border-white/25 sm:text-xs"
              />
              {searching && <CircleNotchIcon className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-red-300" weight="bold" aria-hidden="true" />}
            </div>
            {message && <p className="mt-2 text-[11px] text-red-200/90">{message}</p>}
            {!searching && searchTerm.trim().length < 2 && (
              <p className="mt-2 text-[11px] text-zinc-500">Type at least two letters. Results come from TMDB.</p>
            )}
            {results.length > 0 && (
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {results.map((item) => {
                  const added = activeTitles.some((title) => title.id === item.id && title.mediaType === item.mediaType);
                  return (
                    <li key={`${item.mediaType}-${item.id}`}>
                      <button
                        type="button"
                        onClick={() => addTitle(item)}
                        disabled={added}
                        className={`focus-ring group flex w-full items-center gap-2 rounded-lg border p-1.5 text-left transition ${
                          added
                            ? 'border-emerald-400/30 bg-emerald-400/10'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="relative block h-14 w-10 shrink-0 overflow-hidden rounded-md bg-zinc-900">
                          <PosterImage
                            src={item.posterPath}
                            size="w92"
                            alt={item.name}
                            fallbackLabel={item.name}
                            className="h-full w-full"
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 block text-[11px] font-semibold leading-snug text-zinc-200">{item.name}</span>
                          <span className="mt-0.5 block text-[11px] text-zinc-500">
                            {item.mediaType === 'tv' ? 'Series' : 'Film'}{item.year ? ` · ${item.year}` : ''}
                          </span>
                        </span>
                        <span className="mr-0.5 text-zinc-500 group-hover:text-zinc-200" aria-hidden="true">
                          {added ? (
                            <HiStar size={14} aria-hidden="true" />
                          ) : (
                            <HiPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {activeTitles.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-white/10 px-3 py-6 text-center text-xs text-zinc-500">
            No titles yet. {editable ? 'Use Search & add titles to build this collection.' : 'Check back soon.'}
          </p>
        ) : (
          <div className="mt-4 -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-6">
            {activeTitles.map((item, index) => {
              const key = keyOf(item);
              const info = details[key];
              const displayTitle = item.name || info?.title || 'Untitled';
              const displayYear = item.year || info?.year;
              const dragMode = editable && editing;
              return (
                <div
                  key={key}
                  draggable={dragMode}
                  onDragStart={(event) => { if (!dragMode) return; event.dataTransfer.effectAllowed = 'move'; setDraggedKey(key); }}
                  onDragEnd={() => setDraggedKey(null)}
                  onDragOver={(event) => { if (dragMode && draggedKey && draggedKey !== key) event.preventDefault(); }}
                  onDrop={(event) => { if (!dragMode) return; event.preventDefault(); moveTitle(item); }}
                  className={`relative shrink-0 snap-start ${dragMode ? 'cursor-grab active:cursor-grabbing' : ''} ${draggedKey === key ? 'opacity-45' : ''}`}
                >
                  <Link to={mediaRoutePath(item.mediaType, item.id)} draggable={false} className="group block focus-ring rounded-xl">
                    <div className="founder-tile aspect-[2/3]">
                      {dragMode && (
                        <span className="pointer-events-none absolute left-2 top-2 z-10 flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/70 px-2 py-1 text-[9px] font-black text-zinc-200 backdrop-blur-md">
                          <span className="grid grid-cols-2 gap-[1.5px]" aria-hidden="true">
                            {Array.from({ length: 6 }).map((_, dot) => (
                              <span key={dot} className="h-[2.5px] w-[2.5px] rounded-full bg-zinc-400" />
                            ))}
                          </span>
                          {index + 1}
                        </span>
                      )}
                      <PosterImage
                        src={info?.posterPath ?? item.posterPath}
                        size="w342"
                        alt={displayTitle}
                        fallbackLabel={displayTitle}
                        className="h-full w-full"
                        imageClassName="transition duration-500 group-hover:scale-105"
                      />
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[11px] font-semibold leading-snug text-zinc-300 group-hover:text-white">
                      {displayTitle}
                    </p>
                    {displayYear && <p className="text-[11px] text-zinc-500 tabular-nums">{displayYear}</p>}
                  </Link>
                  {dragMode && (
                    <button
                      type="button"
                      onClick={() => removeTitle(item)}
                      disabled={saving}
                      aria-label={`Delete ${displayTitle} from ${active.title}`}
                      title="Delete"
                      className="mt-1.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] text-[11px] font-semibold text-zinc-300 transition duration-200 hover:border-rose-400/60 hover:bg-rose-500/80 hover:text-white active:scale-95 disabled:pointer-events-none disabled:opacity-35"
                    >
                      <HiTrash className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        </motion.div>
      </div>
    </section>
  );
};

export default FounderPicks;
