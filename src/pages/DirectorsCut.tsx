import { TMDB_API_KEY } from '../config/env.ts';
import { mediaRoutePath } from '../utils/routes.ts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { Network } from 'vis-network/standalone';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Clapperboard,
  Search,
  User,
  X,
  AlertCircle,
  Film,
  Tv,
  SlidersHorizontal,
  ChevronRight,
  Loader2,
  Maximize2,
  Sparkles,
} from 'lucide-react';

type MediaType = 'movie' | 'tv';
type PersonKind = 'director' | 'actor';

type TMDBPerson = {
  id: number;
  name: string;
  profile_path?: string | null;
};

type GraphNode = {
  id: string;
  label: string;
  group: string;
  mediaType?: MediaType;
  posterPath?: string | null;
  profilePath?: string | null;
  color: { background: string; border: string; highlight: { background: string; border: string } };
  shape: 'dot' | 'box';
  title?: string;
  genres?: string[];
  year?: string;
};

type GraphEdge = {
  id: string;
  from: string;
  to: string;
  value: number;
  width: number;
  color: { color: string; opacity: number };
  title: string;
};

const API_KEY = TMDB_API_KEY;
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p/w185';
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const nodeColors = {
  director: {
    background: '#f59e0b',
    border: '#fde68a',
    highlight: { background: '#fbbf24', border: '#ffffff' },
  },
  actor: {
    background: '#f43f5e',
    border: '#fecdd3',
    highlight: { background: '#fb7185', border: '#ffffff' },
  },
  title: {
    background: '#12141c',
    border: 'rgba(255, 255, 255, 0.28)',
    highlight: { background: '#1e2230', border: '#fbbf24' },
  },
};

function safeYear(dateStr?: string) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return String(d.getFullYear());
}

async function fetchTMDBJSON<T>(url: string) {
  const res = await axios.get(url);
  return res.data as T;
}

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktop(mediaQuery.matches);
    onChange();
    mediaQuery.addEventListener('change', onChange);
    return () => mediaQuery.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export default function DirectorsCut() {
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const prefersReducedMotion = useReducedMotion();

  const containerRef = useRef<HTMLDivElement>(null);
  const networkRef = useRef<Network | null>(null);
  const desktopSearchRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);

  const [kind, setKind] = useState<PersonKind>('director');
  const [query, setQuery] = useState('Christopher Nolan');
  const [selectedPerson, setSelectedPerson] = useState<TMDBPerson | null>(null);

  const [depth, setDepth] = useState(2);
  const [maxNodes, setMaxNodes] = useState(45);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspector, setInspector] = useState<GraphNode | null>(null);
  const [sidebarGallery, setSidebarGallery] = useState<GraphNode[]>([]);
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);

  const [suggestions, setSuggestions] = useState<TMDBPerson[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isFetchingSuggestions, setIsFetchingSuggestions] = useState(false);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideDesktop = desktopSearchRef.current?.contains(target);
      const insideMobile = mobileSearchRef.current?.contains(target);
      if (!insideDesktop && !insideMobile) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!query.trim() || !showSuggestions) {
      setSuggestions([]);
      return;
    }

    const delayDebounce = setTimeout(async () => {
      setIsFetchingSuggestions(true);
      try {
        const url = `https://api.themoviedb.org/3/search/person?api_key=${API_KEY}&query=${encodeURIComponent(query)}&include_adult=false`;
        type Resp = { results: { id: number; name: string; profile_path?: string | null }[] };
        const data = await fetchTMDBJSON<Resp>(url);
        setSuggestions((data?.results ?? []).slice(0, 5));
      } catch {
        setSuggestions([]);
      } finally {
        setIsFetchingSuggestions(false);
      }
    }, 320);

    return () => clearTimeout(delayDebounce);
  }, [query, showSuggestions]);

  async function searchPerson(q: string): Promise<TMDBPerson[]> {
    const url = `https://api.themoviedb.org/3/search/person?api_key=${API_KEY}&query=${encodeURIComponent(q)}&include_adult=false`;
    type Resp = { results: { id: number; name: string; profile_path?: string | null }[] };
    const data = await fetchTMDBJSON<Resp>(url);
    return (data?.results ?? []).slice(0, 8).map((r) => ({
      id: r.id,
      name: r.name,
      profile_path: r.profile_path,
    }));
  }

  async function fetchDirectorGraph(person: TMDBPerson) {
    type CreditItem = {
      id: number;
      media_type: MediaType;
      title?: string;
      name?: string;
      release_date?: string;
      first_air_date?: string;
      job?: string;
      known_for_department?: string;
      poster_path?: string | null;
    };

    const credits = await fetchTMDBJSON<{ crew: CreditItem[]; id: number }>(
      `https://api.themoviedb.org/3/person/${person.id}/combined_credits?api_key=${API_KEY}`
    );

    const directed = (credits.crew ?? []).filter(
      (c) => c.job === 'Director' || c.known_for_department === 'Directing'
    );
    const picked = directed.slice(0, Math.max(8, depth * 6));
    const nodePeople = new Map<number, { kind: PersonKind; name: string; profilePath?: string | null }>();
    const edgeWeight = new Map<string, number>();
    const edgeByPair = new Map<string, { from: string; to: string }>();

    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];

    const rootId = `person:${person.id}`;
    const directorLabel = person.name || 'Director';

    nodes.push({
      id: rootId,
      label: directorLabel,
      group: 'director',
      profilePath: person.profile_path,
      color: nodeColors.director,
      shape: 'dot',
      title: `${directorLabel}\nDirector`,
    });

    for (let i = 0; i < picked.length; i++) {
      const c = picked[i];
      const mediaType = c.media_type;
      const title = c.title ?? c.name ?? 'Untitled';
      const titleId = c.id;
      const titleNodeId = `title:${mediaType}:${titleId}`;

      if (nodes.length > maxNodes) break;

      let titleData: {
        genres?: { name?: string }[];
        poster_path?: string | null;
        credits?: { cast?: { id?: number; name?: string; profile_path?: string | null }[] };
      } | null = null;
      try {
        titleData = await fetchTMDBJSON(
          `https://api.themoviedb.org/3/${mediaType}/${titleId}?api_key=${API_KEY}&append_to_response=credits`
        );
      } catch {
        continue;
      }

      const genres = Array.isArray(titleData?.genres)
        ? titleData.genres.map((g) => String(g?.name ?? '')).filter(Boolean)
        : [];
      const year = safeYear(c.release_date ?? c.first_air_date);
      const titleLabel = year ? `${title} (${year})` : title;

      nodes.push({
        id: titleNodeId,
        label: titleLabel,
        group: mediaType === 'movie' ? 'movie' : 'series',
        mediaType,
        posterPath: titleData?.poster_path ?? c.poster_path,
        genres,
        year,
        color: nodeColors.title,
        shape: 'box',
        title: `${titleLabel}\nGenres: ${genres.length ? genres.join(', ') : 'Unknown'}`,
      });

      edges.push({
        id: `edge:root->${titleNodeId}`,
        from: rootId,
        to: titleNodeId,
        value: 1,
        width: 1.5,
        color: { color: '#f59e0b', opacity: 0.55 },
        title: 'Directed',
      });

      const cast = (titleData?.credits?.cast ?? [])
        .slice(0, 10)
        .filter((m): m is { id: number; name: string; profile_path?: string | null } => typeof m?.id === 'number' && Boolean(m?.name));
      const actorIds: number[] = [];

      for (const m of cast) {
        const actorId = m.id;
        actorIds.push(actorId);
        if (!nodePeople.has(actorId)) {
          nodePeople.set(actorId, { kind: 'actor', name: m.name, profilePath: m.profile_path });
        }
      }

      for (const actorId of actorIds) {
        if (nodes.length >= maxNodes) break;
        if (nodes.some((n) => n.id === `person:${actorId}`)) continue;

        const p = nodePeople.get(actorId)!;
        nodes.push({
          id: `person:${actorId}`,
          label: p.name,
          group: 'actor',
          profilePath: p.profilePath,
          color: nodeColors.actor,
          shape: 'dot',
          title: `${p.name}\nActor`,
        });
      }

      for (let a = 0; a < actorIds.length; a++) {
        for (let b = a + 1; b < actorIds.length; b++) {
          const from = `person:${actorIds[a]}`;
          const to = `person:${actorIds[b]}`;
          const key = [from, to].sort().join('::');
          edgeWeight.set(key, (edgeWeight.get(key) ?? 0) + 1);
          edgeByPair.set(key, { from, to });
        }
      }
    }

    for (const [key, w] of edgeWeight.entries()) {
      if (nodes.length > maxNodes) break;
      if (w < Math.max(2, depth)) continue;

      const pair = edgeByPair.get(key)!;
      edges.push({
        id: `edge:${pair.from}<->${pair.to}`,
        from: pair.from,
        to: pair.to,
        value: w,
        width: Math.min(6, 1 + w * 0.8),
        color: { color: '#f43f5e', opacity: 0.38 },
        title: `Co-appeared ${w} times`,
      });
    }

    return { nodes, edges };
  }

  async function fetchActorGraph(person: TMDBPerson) {
    type CastCredit = {
      id: number;
      media_type: MediaType;
      title?: string;
      name?: string;
      release_date?: string;
      first_air_date?: string;
      poster_path?: string | null;
    };

    const credits = await fetchTMDBJSON<{ id: number; cast: CastCredit[] }>(
      `https://api.themoviedb.org/3/person/${person.id}/combined_credits?api_key=${API_KEY}`
    );

    const acting = (credits.cast ?? []).slice(0, Math.max(8, depth * 6));
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];

    const rootId = `person:${person.id}`;
    const rootLabel = person.name || 'Actor';

    nodes.push({
      id: rootId,
      label: rootLabel,
      group: 'actor',
      profilePath: person.profile_path,
      color: nodeColors.actor,
      shape: 'dot',
      title: `${rootLabel}\nActor`,
    });

    const edgeWeight = new Map<string, number>();
    const edgeByPair = new Map<string, { from: string; to: string }>();

    for (const c0 of acting) {
      if (nodes.length > maxNodes) break;

      const mediaType = c0.media_type;
      const titleId = c0.id;
      const title = c0.title ?? c0.name ?? 'Untitled';
      const titleNodeId = `title:${mediaType}:${titleId}`;

      let titleData: {
        genres?: { name?: string }[];
        poster_path?: string | null;
        credits?: { cast?: { id?: number; name?: string; profile_path?: string | null }[] };
      } | null = null;
      try {
        titleData = await fetchTMDBJSON(
          `https://api.themoviedb.org/3/${mediaType}/${titleId}?api_key=${API_KEY}&append_to_response=credits`
        );
      } catch {
        continue;
      }

      const genres = Array.isArray(titleData?.genres)
        ? titleData.genres.map((g) => String(g?.name ?? '')).filter(Boolean)
        : [];
      const year = safeYear(c0.release_date ?? c0.first_air_date);
      const titleLabel = year ? `${title} (${year})` : title;

      nodes.push({
        id: titleNodeId,
        label: titleLabel,
        group: mediaType === 'movie' ? 'movie' : 'series',
        mediaType,
        posterPath: titleData?.poster_path ?? c0.poster_path,
        genres,
        year,
        color: nodeColors.title,
        shape: 'box',
        title: `${titleLabel}\nGenres: ${genres.length ? genres.join(', ') : 'Unknown'}`,
      });

      edges.push({
        id: `edge:root->${titleNodeId}`,
        from: rootId,
        to: titleNodeId,
        value: 1,
        width: 1.5,
        color: { color: '#f43f5e', opacity: 0.55 },
        title: 'Appeared in',
      });

      const cast = (titleData?.credits?.cast ?? [])
        .slice(0, 10)
        .filter((m): m is { id: number; name: string; profile_path?: string | null } => typeof m?.id === 'number' && Boolean(m?.name));
      const actorIds: number[] = [person.id];
      for (const m of cast) actorIds.push(m.id);

      const uniqueActorIds = Array.from(new Set(actorIds));
      for (const actorId of uniqueActorIds) {
        if (nodes.length >= maxNodes) break;
        if (nodes.some((n) => n.id === `person:${actorId}`)) continue;

        const actorObj = cast.find((m) => m.id === actorId);
        const actorName = actorId === person.id ? rootLabel : actorObj?.name;
        if (!actorName) continue;

        nodes.push({
          id: `person:${actorId}`,
          label: actorName,
          group: 'actor',
          profilePath: actorId === person.id ? person.profile_path : actorObj?.profile_path,
          color: nodeColors.actor,
          shape: 'dot',
          title: `${actorName}\nActor`,
        });
      }

      const castIdsOnly = cast.map((m) => m.id);
      for (let a = 0; a < castIdsOnly.length; a++) {
        for (let b = a + 1; b < castIdsOnly.length; b++) {
          const from = `person:${castIdsOnly[a]}`;
          const to = `person:${castIdsOnly[b]}`;
          const key = [from, to].sort().join('::');
          edgeWeight.set(key, (edgeWeight.get(key) ?? 0) + 1);
          edgeByPair.set(key, { from, to });
        }
      }
    }

    for (const [key, w] of edgeWeight.entries()) {
      if (w < Math.max(2, depth)) continue;
      const pair = edgeByPair.get(key)!;
      edges.push({
        id: `edge:${pair.from}<->${pair.to}`,
        from: pair.from,
        to: pair.to,
        value: w,
        width: Math.min(6, 1 + w * 0.8),
        color: { color: '#f59e0b', opacity: 0.38 },
        title: `Co-appeared ${w} times`,
      });
    }

    return { nodes, edges };
  }

  function destroyNetwork() {
    if (networkRef.current) {
      networkRef.current.destroy();
      networkRef.current = null;
    }
  }

  function renderGraph(nodes: GraphNode[], edges: GraphEdge[]) {
    if (!containerRef.current) return;
    destroyNetwork();

    const options = {
      autoResize: true,
      physics: {
        enabled: true,
        stabilization: { iterations: 150 },
        solver: 'barnesHut',
        barnesHut: { springLength: 175, springConstant: 0.03, gravitationalConstant: -3800 },
      },
      interaction: { hover: true, multiselect: false, zoomView: true },
      nodes: {
        font: {
          color: '#f4f4f5',
          size: 13,
          face: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
        },
        borderWidth: 2,
        shapeProperties: { borderRadius: 10 },
        shadow: { enabled: true, color: 'rgba(0,0,0,0.65)', size: 16, x: 0, y: 6 },
      },
      edges: {
        arrows: { to: { enabled: false } },
        smooth: { enabled: true, type: 'continuous', roundness: 0.4 },
      },
      layout: { improvedLayout: true },
    };

    const net = new Network(containerRef.current, { nodes, edges }, options);
    networkRef.current = net;

    net.on('click', (params: { nodes?: string[] }) => {
      const nodeId = params?.nodes?.[0];
      if (!nodeId) return;
      const found = nodes.find((n) => n.id === nodeId);
      if (found) {
        setInspector(found);
        try {
          net.focus(nodeId, {
            scale: 1.18,
            animation: { duration: 420, easingFunction: 'easeInOutCubic' },
          });
        } catch {
          return;
        }
      }
    });
  }

  function handleFitGraph() {
    if (!networkRef.current) return;
    try {
      networkRef.current.fit({
        animation: { duration: 420, easingFunction: 'easeInOutCubic' },
      });
    } catch {
      return;
    }
  }

  async function buildGraphForPerson(p: TMDBPerson, overrideKind?: PersonKind) {
    const activeKind = overrideKind ?? kind;
    setError(null);
    setInspector(null);
    setLoading(true);
    try {
      const graph =
        activeKind === 'director' ? await fetchDirectorGraph(p) : await fetchActorGraph(p);
      const activeNodes = graph.nodes.slice(0, maxNodes);

      const itemsWithImages = activeNodes.filter((n) => n.posterPath || n.profilePath);
      setSidebarGallery(itemsWithImages.slice(0, 8));

      renderGraph(activeNodes, graph.edges);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unable to generate lineage map.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    return () => destroyNetwork();
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      setLoading(true);
      try {
        const results = await searchPerson(query);
        const pick = results[0] ?? null;
        if (!pick || cancelled) return;
        setSelectedPerson(pick);
        await buildGraphForPerson(pick);
      } catch (e: unknown) {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : 'Unable to load initial data.';
          setError(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSelectSuggestion(person: TMDBPerson) {
    setQuery(person.name);
    setShowSuggestions(false);
    setIsMobileSheetOpen(false);
    setSelectedPerson(person);
    await buildGraphForPerson(person);
  }

  async function onSubmitSearch() {
    if (!query.trim()) return;
    setError(null);
    setShowSuggestions(false);
    setIsMobileSheetOpen(false);
    setLoading(true);
    try {
      const results = await searchPerson(query);
      const pick = results[0] ?? null;
      if (!pick) {
        setError('No matching filmmaker or actor found.');
        setLoading(false);
        return;
      }
      setSelectedPerson(pick);
      await buildGraphForPerson(pick);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Search could not be completed.';
      setError(msg);
      setLoading(false);
    }
  }

  function handleKindChange(nextKind: PersonKind) {
    if (kind === nextKind) return;
    setKind(nextKind);
    if (selectedPerson) {
      void buildGraphForPerson(selectedPerson, nextKind);
    }
  }

  const inspectorLink = useMemo(() => {
    if (!inspector) return null;
    if (inspector.id.startsWith('title:')) {
      const [, mediaType, idStr] = inspector.id.split(':');
      return mediaRoutePath(mediaType, idStr);
    }
    if (inspector.id.startsWith('person:')) {
      const actorId = inspector.id.split(':')[1];
      return `/talent/${actorId}`;
    }
    return null;
  }, [inspector]);

  const handleNavigateToDetails = () => {
    if (inspectorLink) {
      navigate(inspectorLink);
    }
  };

  const renderControlsBody = (wrapperRef: React.RefObject<HTMLDivElement>, segmentId: string) => (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
            Search
          </span>
          <span className="text-[11px] font-medium text-zinc-500">
            {kind === 'director' ? 'Filmmaker' : 'Cast'}
          </span>
        </div>

        <div ref={wrapperRef} className="relative z-50">
          <div className="group relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400 transition-colors duration-150 group-focus-within:text-amber-300" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onFocus={() => setShowSuggestions(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  if (suggestions.length > 0 && showSuggestions) {
                    void handleSelectSuggestion(suggestions[0]);
                  } else {
                    void onSubmitSearch();
                  }
                }
              }}
              className="min-h-[44px] w-full rounded-2xl bg-black/45 py-2.5 pl-10 pr-10 text-sm font-medium text-white outline-none shadow-[inset_0_1px_2px_rgba(0,0,0,0.5),0_0_0_1px_rgba(255,255,255,0.08)] backdrop-blur-2xl transition-all duration-150 placeholder:text-zinc-500 focus:bg-white/[0.06] focus:shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(251,191,36,0.45)]"
              placeholder="Search name…"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  setSuggestions([]);
                }}
                className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white active:scale-95"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <AnimatePresence>
            {showSuggestions && query.trim() && (
              <motion.div
                initial={{ opacity: 0, y: -4, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.985 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
                className="absolute inset-x-0 top-full mt-2 overflow-hidden rounded-2xl bg-[#11141d]/95 shadow-[0_20px_50px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-3xl backdrop-saturate-[1.6]"
              >
                {isFetchingSuggestions ? (
                  <div className="flex items-center justify-center py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                  </div>
                ) : suggestions.length > 0 ? (
                  <div className="max-h-[220px] divide-y divide-white/[0.06] overflow-y-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {suggestions.map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => void handleSelectSuggestion(s)}
                        className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors duration-150 hover:bg-white/[0.08] active:scale-[0.99]"
                      >
                        <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full bg-white/[0.06] ring-1 ring-white/15">
                          {s.profile_path ? (
                            <img
                              src={`${TMDB_IMAGE_BASE}${s.profile_path}`}
                              alt={s.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center">
                              <User className="h-4 w-4 text-zinc-400" />
                            </div>
                          )}
                        </div>
                        <span className="truncate text-[13px] font-medium text-zinc-100">
                          {s.name}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-3.5 text-center text-xs text-zinc-400">
                    No matching people
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div
          role="radiogroup"
          aria-label="Role filter"
          className="grid grid-cols-2 gap-1 rounded-2xl bg-black/45 p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.5),0_0_0_1px_rgba(255,255,255,0.06)]"
        >
          <button
            type="button"
            role="radio"
            aria-checked={kind === 'director'}
            onClick={() => handleKindChange('director')}
            className={`relative min-h-[40px] cursor-pointer rounded-xl text-xs font-semibold transition-colors duration-150 active:scale-[0.98] ${
              kind === 'director' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {kind === 'director' && (
              <motion.span
                layoutId={segmentId}
                transition={{ type: 'spring', duration: 0.42, bounce: 0.14 }}
                className="pointer-events-none absolute inset-0 rounded-xl bg-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_4px_14px_rgba(0,0,0,0.35),0_0_0_1px_rgba(255,255,255,0.1)]"
              />
            )}
            <span className="relative z-10">Director</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={kind === 'actor'}
            onClick={() => handleKindChange('actor')}
            className={`relative min-h-[40px] cursor-pointer rounded-xl text-xs font-semibold transition-colors duration-150 active:scale-[0.98] ${
              kind === 'actor' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {kind === 'actor' && (
              <motion.span
                layoutId={segmentId}
                transition={{ type: 'spring', duration: 0.42, bounce: 0.14 }}
                className="pointer-events-none absolute inset-0 rounded-xl bg-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_4px_14px_rgba(0,0,0,0.35),0_0_0_1px_rgba(255,255,255,0.1)]"
              />
            )}
            <span className="relative z-10">Actor</span>
          </button>
        </div>
      </div>

      <div className="space-y-4 rounded-2xl bg-white/[0.03] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_0_1px_rgba(255,255,255,0.06)]">
        <div>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-300">Connection depth</span>
            <span className="rounded-md bg-white/[0.07] px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
              {depth} Gen
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={4}
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-amber-400"
          />
        </div>

        <div className="border-t border-white/[0.06] pt-3.5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-300">Maximum nodes</span>
            <span className="rounded-md bg-white/[0.07] px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
              {maxNodes}
            </span>
          </div>
          <input
            type="range"
            min={25}
            max={80}
            value={maxNodes}
            onChange={(e) => setMaxNodes(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-amber-400"
          />
        </div>
      </div>

      <button
        type="button"
        onClick={() => void onSubmitSearch()}
        disabled={loading || !query.trim()}
        className="relative flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 px-4 py-3 text-sm font-semibold text-zinc-950 shadow-[0_10px_28px_rgba(245,158,11,0.28),inset_0_1px_0_rgba(255,255,255,0.55)] transition-all duration-150 hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
      >
        <Sparkles className="h-4 w-4" />
        <span>Map Connections</span>
      </button>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl bg-rose-500/12 p-3.5 text-xs font-medium text-rose-200 shadow-[0_0_0_1px_rgba(244,63,94,0.24)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <span>{error}</span>
        </motion.div>
      )}

      {sidebarGallery.length > 0 && (
        <div className="border-t border-white/[0.07] pt-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
              Highlights
            </span>
            <span className="text-[11px] font-medium text-zinc-500">
              {sidebarGallery.length} items
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {sidebarGallery.map((item, i) => {
              const imgSrc = item.posterPath
                ? `${TMDB_IMAGE_BASE}${item.posterPath}`
                : item.profilePath
                  ? `${TMDB_IMAGE_BASE}${item.profilePath}`
                  : null;

              return (
                <motion.button
                  type="button"
                  key={item.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.03, duration: 0.25, ease: EASE_OUT }}
                  onClick={() => {
                    setInspector(item);
                    setIsMobileSheetOpen(false);
                  }}
                  className="group relative aspect-[2/3] cursor-pointer overflow-hidden rounded-xl bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.08)] transition-transform duration-150 hover:scale-[1.03] active:scale-[0.96]"
                >
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={item.label}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-zinc-900">
                      <User className="h-4 w-4 text-zinc-500" />
                    </div>
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      className="relative flex h-[calc(100dvh-4rem)] min-h-[520px] flex-col overflow-hidden bg-[#07080b] text-white selection:bg-amber-400/30 md:h-[calc(100dvh-4.5rem)]"
      style={{
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif",
      }}
    >
      <div className="pointer-events-none fixed inset-0 z-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(65% 50% at 15% 0%, rgba(245,158,11,0.11) 0%, transparent 65%), radial-gradient(60% 50% at 88% 100%, rgba(244,63,94,0.08) 0%, transparent 65%)',
          }}
        />
      </div>

      <header className="relative z-30 flex items-center justify-between gap-3 px-4 pb-3 pt-3 md:px-6 md:pt-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-b from-white/[0.15] to-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl">
            <Clapperboard className="h-5 w-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
              Connections
            </p>
            <h1 className="truncate text-lg font-bold tracking-tight text-white md:text-xl">
              Director&apos;s Cut
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Fit graph to screen"
            onClick={handleFitGraph}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.08)] backdrop-blur-2xl transition duration-150 hover:bg-white/[0.11] hover:text-white active:scale-95"
          >
            <Maximize2 className="h-4 w-4" />
          </button>

          {!isDesktop && (
            <button
              type="button"
              aria-label="Open search and filters"
              onClick={() => setIsMobileSheetOpen(true)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl transition duration-150 hover:bg-white/[0.14] active:scale-[0.97]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
              <span>Explore</span>
            </button>
          )}
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 gap-4 overflow-hidden px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6 md:pb-5">
        {isDesktop && (
          <aside className="relative flex w-[320px] shrink-0 flex-col overflow-hidden rounded-[28px] bg-[#0d0f15]/76 p-5 shadow-[0_24px_70px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.08)] backdrop-blur-3xl backdrop-saturate-[1.65]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
            />
            <div className="flex-1 overflow-y-auto pr-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {renderControlsBody(desktopSearchRef, 'desktop-kind-segment')}
            </div>
          </aside>
        )}

        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] bg-[#0b0d13]/72 shadow-[0_24px_70px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.08)] backdrop-blur-2xl md:rounded-[28px]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 z-10 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
          />

          <AnimatePresence>
            {loading && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#07080b]/65 backdrop-blur-xl"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_0_1px_rgba(255,255,255,0.1)]">
                  <Loader2 className="h-6 w-6 animate-spin text-amber-300" />
                </div>
                <p className="mt-3 text-xs font-semibold tracking-wide text-zinc-200">
                  Building network…
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          <div
            ref={containerRef}
            className="h-full w-full touch-none cursor-grab active:cursor-grabbing"
          />

          {selectedPerson && (
            <button
              type="button"
              onClick={() => {
                if (!isDesktop) setIsMobileSheetOpen(true);
              }}
              className="absolute left-3.5 top-3.5 z-20 flex max-w-[calc(100%-1.75rem)] items-center gap-2.5 rounded-full bg-[#0d0f15]/82 py-1.5 pl-1.5 pr-3.5 text-left shadow-[0_12px_32px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.09)] backdrop-blur-3xl backdrop-saturate-[1.6] transition active:scale-[0.98] md:pointer-events-none md:left-4 md:top-4"
            >
              {selectedPerson.profile_path ? (
                <img
                  src={`${TMDB_IMAGE_BASE}${selectedPerson.profile_path}`}
                  alt={selectedPerson.name}
                  className="h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-white/20"
                />
              ) : (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.08] ring-1 ring-white/15">
                  <User className="h-3.5 w-3.5 text-zinc-300" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-300">
                  {kind === 'director' ? 'Director' : 'Actor'}
                </p>
                <p className="truncate text-xs font-semibold text-white">
                  {selectedPerson.name}
                </p>
              </div>
            </button>
          )}

          {!isDesktop && !inspector && !isMobileSheetOpen && (
            <div className="absolute inset-x-3 bottom-3 z-20 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsMobileSheetOpen(true)}
                className="flex min-h-[46px] flex-1 items-center gap-3 rounded-2xl bg-[#0d0f15]/88 px-3.5 py-2.5 text-left shadow-[0_16px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-3xl backdrop-saturate-[1.65] active:scale-[0.99]"
              >
                <Search className="h-4 w-4 shrink-0 text-amber-300" />
                <span className="truncate text-xs font-medium text-zinc-200">
                  {query || 'Search filmmaker or actor…'}
                </span>
                <span className="ml-auto shrink-0 rounded-lg bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                  {kind === 'director' ? 'Director' : 'Actor'}
                </span>
              </button>
            </div>
          )}
        </main>
      </div>

      <AnimatePresence>
        {inspector && (
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : isDesktop
                  ? { opacity: 0, y: 16, scale: 0.985 }
                  : { y: '100%' }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : isDesktop
                  ? { opacity: 1, y: 0, scale: 1 }
                  : { y: 0 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : isDesktop
                  ? { opacity: 0, y: 12, scale: 0.985 }
                  : { y: '100%' }
            }
            transition={{ type: 'spring', duration: 0.44, bounce: 0.1 }}
            className="fixed inset-x-0 bottom-0 z-50 md:inset-x-auto md:bottom-7 md:right-8 md:w-[376px]"
          >
            <div className="relative overflow-hidden rounded-t-[28px] bg-[#0e1017]/95 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18),0_0_0_1px_rgba(255,255,255,0.11)] backdrop-blur-3xl backdrop-saturate-[1.75] md:rounded-[26px] md:p-5 md:shadow-[0_24px_64px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18),0_0_0_1px_rgba(255,255,255,0.11)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
              />

              <div className="mx-auto mb-3.5 h-1 w-9 rounded-full bg-white/25 md:hidden" />

              <button
                type="button"
                aria-label="Close details"
                onClick={() => setInspector(null)}
                className="absolute right-4 top-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-zinc-300 transition-colors hover:bg-white/[0.14] hover:text-white active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex items-start gap-4 pr-9">
                {inspector.posterPath ? (
                  <img
                    src={`${TMDB_IMAGE_BASE}${inspector.posterPath}`}
                    alt={inspector.label}
                    className="h-24 w-16 shrink-0 rounded-xl object-cover shadow-lg ring-1 ring-white/15"
                  />
                ) : inspector.profilePath ? (
                  <img
                    src={`${TMDB_IMAGE_BASE}${inspector.profilePath}`}
                    alt={inspector.label}
                    className="h-20 w-20 shrink-0 rounded-2xl object-cover shadow-lg ring-1 ring-white/15"
                  />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-white/[0.05] ring-1 ring-white/10">
                    {inspector.group === 'movie' ? (
                      <Film className="h-6 w-6 text-zinc-400" />
                    ) : inspector.group === 'series' ? (
                      <Tv className="h-6 w-6 text-zinc-400" />
                    ) : (
                      <User className="h-6 w-6 text-zinc-400" />
                    )}
                  </div>
                )}

                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="rounded-full bg-white/[0.09] px-2.5 py-0.5 text-[10px] font-semibold capitalize text-amber-200 ring-1 ring-white/10">
                      {inspector.group}
                    </span>
                    {inspector.year && (
                      <span className="text-xs font-medium text-zinc-400">{inspector.year}</span>
                    )}
                  </div>
                  <h3 className="text-base font-bold leading-snug text-white">
                    {inspector.label}
                  </h3>
                  {inspector.genres && inspector.genres.length > 0 && (
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                      {inspector.genres.join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleNavigateToDetails}
                className="group mt-5 flex min-h-[46px] w-full cursor-pointer items-center justify-between rounded-2xl bg-white/[0.09] px-4 py-3 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.09)] transition-all duration-150 hover:bg-white/[0.14] active:scale-[0.98]"
              >
                <span>Open Full Page</span>
                <ChevronRight className="h-4 w-4 text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-white" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!isDesktop && isMobileSheetOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              onClick={() => setIsMobileSheetOpen(false)}
              className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm"
            />
            <motion.aside
              initial={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
              animate={prefersReducedMotion ? { opacity: 1 } : { y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { y: '100%' }}
              transition={{ type: 'spring', duration: 0.46, bounce: 0.08 }}
              className="fixed inset-x-0 bottom-0 z-50 flex max-h-[86dvh] flex-col rounded-t-[30px] bg-[#0d0f15]/96 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-24px_70px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-3xl backdrop-saturate-[1.7]"
            >
              <div className="mx-auto mb-3 h-1 w-9 shrink-0 rounded-full bg-white/25" />
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold tracking-tight text-white">Explore Lineage</h2>
                <button
                  type="button"
                  aria-label="Close controls"
                  onClick={() => setIsMobileSheetOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-zinc-300 active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {renderControlsBody(mobileSearchRef, 'mobile-kind-segment')}
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}