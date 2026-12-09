import { TMDB_API_KEY } from '../config/env.ts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { Network } from 'vis-network/standalone';
import { motion, AnimatePresence } from 'framer-motion';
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

const nodeColors = {
  director: {
    background: '#f59e0b',
    border: '#fbbf24',
    highlight: { background: '#fbbf24', border: '#ffffff' },
  },
  actor: {
    background: '#e11d48',
    border: '#fb7185',
    highlight: { background: '#fb7185', border: '#ffffff' },
  },
  title: {
    background: '#18181b',
    border: '#f59e0b',
    highlight: { background: '#27272a', border: '#fcd34d' },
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

export default function DirectorsCut() {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const networkRef = useRef<Network | null>(null);
  const searchWrapperRef = useRef<HTMLDivElement | null>(null);

  const [kind, setKind] = useState<PersonKind>('director');
  const [query, setQuery] = useState('Christopher Nolan');
  const [selectedPerson, setSelectedPerson] = useState<TMDBPerson | null>(null);

  const [depth, setDepth] = useState(2);
  const [maxNodes, setMaxNodes] = useState(45);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspector, setInspector] = useState<GraphNode | null>(null);
  const [sidebarGallery, setSidebarGallery] = useState<GraphNode[]>([]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [suggestions, setSuggestions] = useState<TMDBPerson[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isFetchingSuggestions, setIsFetchingSuggestions] = useState(false);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(event.target as Node)) {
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
      } catch (e) {
        // Ignore
      } finally {
        setIsFetchingSuggestions(false);
      }
    }, 400);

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

  async function fetchDirectorGraph(personId: number) {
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

    const credits = await fetchTMDBJSON<{ crew: any[]; id: number }>(
      `https://api.themoviedb.org/3/person/${personId}/combined_credits?api_key=${API_KEY}`
    );

    const directed = (credits.crew ?? []).filter((c: CreditItem) => c.job === 'Director' || c.known_for_department === 'Directing');
    const picked = directed.slice(0, Math.max(8, depth * 6));
    const nodePeople = new Map<number, { kind: PersonKind; name: string; profilePath?: string | null }>();
    const edgeWeight = new Map<string, number>();
    const edgeByPair = new Map<string, { from: string; to: string }>();

    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];

    const rootId = `person:${personId}`;
    const directorLabel = selectedPerson?.name ?? 'Director';

    nodes.push({
      id: rootId,
      label: directorLabel,
      group: 'director',
      profilePath: selectedPerson?.profile_path,
      color: nodeColors.director,
      shape: 'dot',
      title: `${directorLabel}\nDirector`,
    });

    for (let i = 0; i < picked.length; i++) {
      const c = picked[i] as CreditItem;
      const mediaType = c.media_type;
      const title = c.title ?? c.name ?? 'Untitled';
      const titleId = c.id;
      const titleNodeId = `title:${mediaType}:${titleId}`;

      if (nodes.length > maxNodes) break;

      let titleData: any = null;
      try {
        titleData = await fetchTMDBJSON<any>(`https://api.themoviedb.org/3/${mediaType}/${titleId}?api_key=${API_KEY}&append_to_response=credits`);
      } catch {
        continue;
      }

      const genres = Array.isArray(titleData?.genres) ? titleData.genres.map((g: any) => String(g?.name ?? '')).filter(Boolean) : [];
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
        color: { color: '#f59e0b', opacity: 0.6 },
        title: 'Directed',
      });

      const cast = (titleData?.credits?.cast ?? []).slice(0, 10).filter((m: any) => typeof m?.id === 'number' && m?.name);
      const actorIds: number[] = [];

      for (const m of cast) {
        const actorId = m.id as number;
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
        color: { color: '#e11d48', opacity: 0.4 },
        title: `Co-appeared ${w} times`,
      });
    }

    return { nodes, edges };
  }

  async function fetchActorGraph(personId: number) {
    const credits = await fetchTMDBJSON<{ id: number; cast: any[] }>(
      `https://api.themoviedb.org/3/person/${personId}/combined_credits?api_key=${API_KEY}`
    );

    const acting = (credits.cast ?? []).slice(0, Math.max(8, depth * 6));
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];

    const rootId = `person:${personId}`;
    const rootLabel = selectedPerson?.name ?? 'Actor';

    nodes.push({
      id: rootId,
      label: rootLabel,
      group: 'actor',
      profilePath: selectedPerson?.profile_path,
      color: nodeColors.actor,
      shape: 'dot',
      title: `${rootLabel}\nActor`,
    });

    const edgeWeight = new Map<string, number>();
    const edgeByPair = new Map<string, { from: string; to: string }>();

    for (const c0 of acting) {
      if (nodes.length > maxNodes) break;

      const mediaType = c0.media_type as MediaType;
      const titleId = c0.id as number;
      const title = c0.title ?? c0.name ?? 'Untitled';
      const titleNodeId = `title:${mediaType}:${titleId}`;

      let titleData: any = null;
      try {
        titleData = await fetchTMDBJSON<any>(`https://api.themoviedb.org/3/${mediaType}/${titleId}?api_key=${API_KEY}&append_to_response=credits`);
      } catch {
        continue;
      }

      const genres = Array.isArray(titleData?.genres) ? titleData.genres.map((g: any) => String(g?.name ?? '')) : [];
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
        color: { color: '#e11d48', opacity: 0.6 },
        title: 'Appeared in',
      });

      const cast = (titleData?.credits?.cast ?? []).slice(0, 10).filter((m: any) => typeof m?.id === 'number' && m?.name);
      const actorIds: number[] = [personId];
      for (const m of cast) actorIds.push(m.id);

      const uniqueActorIds = Array.from(new Set(actorIds));
      for (const actorId of uniqueActorIds) {
        if (nodes.length >= maxNodes) break;
        if (nodes.some((n) => n.id === `person:${actorId}`)) continue;

        const actorObj = cast.find((m: any) => m.id === actorId);
        const actorName = actorId === personId ? rootLabel : actorObj?.name;
        if (!actorName) continue;

        nodes.push({
          id: `person:${actorId}`,
          label: actorName,
          group: 'actor',
          profilePath: actorId === personId ? selectedPerson?.profile_path : actorObj?.profile_path,
          color: nodeColors.actor,
          shape: 'dot',
          title: `${actorName}\nActor`,
        });
      }

      const castIdsOnly = cast.map((m: any) => m.id as number);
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
        color: { color: '#f59e0b', opacity: 0.4 },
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

    const options: any = {
      autoResize: true,
      physics: {
        enabled: true,
        stabilization: { iterations: 150 },
        solver: 'barnesHut',
        barnesHut: { springLength: 180, springConstant: 0.03, gravitationalConstant: -4000 },
      },
      interaction: { hover: true, multiselect: false, zoomView: true },
      nodes: {
        font: { color: '#f4f4f5', size: 13, face: '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif' },
        borderWidth: 2,
        shadow: { enabled: true, color: 'rgba(0,0,0,0.8)', size: 15, x: 0, y: 5 },
      },
      edges: {
        arrows: { to: { enabled: false } },
        smooth: { type: 'continuous', roundness: 0.4 },
      },
      layout: { improvedLayout: true },
    };

    const net = new Network(containerRef.current, { nodes, edges }, options);
    networkRef.current = net;

    net.on('click', (params: any) => {
      const nodeId = params?.nodes?.[0];
      if (!nodeId) return;
      const found = nodes.find((n) => n.id === nodeId);
      if (found) {
        setInspector(found);
        try {
          net.focus(nodeId, { scale: 1.2, animation: { duration: 500, easingFunction: 'easeInOutCubic' } });
        } catch { /* ignore */ }
      }
    });
  }

  async function buildGraphForPerson(p: TMDBPerson) {
    setError(null);
    setInspector(null);
    setLoading(true);
    try {
      const graph = kind === 'director' ? await fetchDirectorGraph(p.id) : await fetchActorGraph(p.id);
      const activeNodes = graph.nodes.slice(0, maxNodes);

      const itemsWithImages = activeNodes.filter((n) => n.posterPath || n.profilePath);
      setSidebarGallery(itemsWithImages.slice(0, 8));

      renderGraph(activeNodes, graph.edges);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to map graph infrastructure');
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
        buildGraphForPerson(pick);
      } catch (e: any) {
        if (!cancelled) setError(e?.message ?? 'Initialization failure');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    init();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSelectSuggestion(person: TMDBPerson) {
    setQuery(person.name);
    setShowSuggestions(false);
    setLoading(true);
    setError(null);
    try {
      setSelectedPerson(person);
      await buildGraphForPerson(person);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load graph');
    } finally {
      setLoading(false);
    }
  }

  async function onSubmitSearch() {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setShowSuggestions(false);
    setIsMobileMenuOpen(false);
    try {
      const results = await searchPerson(query);
      const pick = results[0] ?? null;
      if (!pick) {
        setError('Resource not found inside database.');
        return;
      }
      setSelectedPerson(pick);
      await buildGraphForPerson(pick);
    } catch (e: any) {
      setError(e?.message ?? 'Search query interrupted');
    } finally {
      setLoading(false);
    }
  }

  const inspectorLink = useMemo(() => {
    if (!inspector) return null;
    if (inspector.id.startsWith('title:')) {
      const [, mediaType, idStr] = inspector.id.split(':');
      return `/${mediaType}/${idStr}`;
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

  return (
    <div 
      className="flex h-[100dvh] flex-col overflow-hidden bg-[#050505] text-zinc-100 selection:bg-amber-500/30"
      style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif" }}
    >
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute left-[-10%] top-[-20%] h-[600px] w-[600px] rounded-full bg-amber-500/[0.07] blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] h-[500px] w-[500px] rounded-full bg-rose-500/[0.05] blur-[100px]" />
        <div 
          className="absolute inset-0 opacity-[0.03] mix-blend-overlay" 
          style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }} 
        />
      </div>

      <header className="relative z-40 flex items-center justify-between border-b border-white/[0.05] bg-[#050505]/80 px-4 py-4 backdrop-blur-md sm:border-none sm:bg-transparent sm:px-6 sm:backdrop-blur-none">
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[14px] border border-amber-500/30 bg-gradient-to-br from-amber-500/20 via-white/[0.05] to-amber-900/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2),0_4px_12px_rgba(245,158,11,0.15)] backdrop-blur-md">
            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.1] to-transparent rotate-12 scale-150" />
            <Clapperboard className="relative z-10 h-5 w-5 text-amber-400 drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]" />
          </div>
          <div>
            <h1 className="text-lg font-black tracking-tight text-white sm:text-xl">Director’s Cut</h1>
            <p className="text-[10px] font-medium text-zinc-500 uppercase tracking-widest">Lineage Map</p>
          </div>
        </div>

        <button 
          onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 backdrop-blur-md transition hover:bg-white/10 hover:text-white sm:hidden"
        >
          {isMobileMenuOpen ? <X className="h-5 w-5" /> : <SlidersHorizontal className="h-5 w-5" />}
        </button>
      </header>

      <div className="relative z-10 flex flex-1 overflow-hidden">
        <AnimatePresence>
          {isMobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm sm:hidden"
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {(isMobileMenuOpen || window.innerWidth >= 640) && (
            <motion.aside 
              initial={{ x: -320, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -320, opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="fixed inset-y-0 left-0 z-50 flex w-[85vw] max-w-[320px] flex-col border-r border-white/[0.08] bg-[#0a0a0a]/95 p-5 shadow-[20px_0_50px_rgba(0,0,0,0.5)] backdrop-blur-3xl sm:relative sm:z-10 sm:w-[300px] sm:bg-black/20 sm:pb-5 pt-[max(1.25rem,env(safe-area-inset-top))]"
            >
              <div className="flex-1 space-y-6 overflow-y-auto pr-1 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="space-y-4">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Search Target</label>
                  
                  <div ref={searchWrapperRef} className="relative z-50">
                    <div className="group relative">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500 transition-colors group-focus-within:text-amber-400" />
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
                              handleSelectSuggestion(suggestions[0]);
                            } else {
                              onSubmitSearch();
                            }
                          }
                        }}
                        className="w-full rounded-[14px] border border-white/[0.08] bg-white/[0.02] py-3 pl-10 pr-10 text-sm font-medium text-white outline-none backdrop-blur-xl transition-all placeholder:text-zinc-600 focus:border-amber-500/40 focus:bg-white/[0.05] focus:ring-2 focus:ring-amber-500/10"
                        placeholder="Search talent..."
                      />
                      {query && (
                        <button 
                          onClick={() => {
                            setQuery('');
                            setSuggestions([]);
                          }} 
                          className="absolute right-3 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-zinc-500 hover:bg-white/10 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <AnimatePresence>
                      {showSuggestions && query.trim() && (
                        <motion.div
                          initial={{ opacity: 0, y: -5, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -5, scale: 0.98 }}
                          transition={{ duration: 0.15 }}
                          className="absolute left-0 right-0 top-full mt-2 overflow-hidden rounded-[14px] border border-white/[0.1] bg-[#0a0a0a]/95 shadow-[0_10px_40px_rgba(0,0,0,0.6)] backdrop-blur-3xl"
                        >
                          {isFetchingSuggestions ? (
                            <div className="flex items-center justify-center py-4">
                              <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                            </div>
                          ) : suggestions.length > 0 ? (
                            <div className="max-h-[220px] overflow-y-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                              {suggestions.map((s) => (
                                <button
                                  key={s.id}
                                  onClick={() => handleSelectSuggestion(s)}
                                  className="flex w-full items-center gap-3 rounded-[10px] px-2 py-2 text-left transition hover:bg-white/[0.08]"
                                >
                                  <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full border border-white/10 bg-zinc-900">
                                    {s.profile_path ? (
                                      <img src={`${TMDB_IMAGE_BASE}${s.profile_path}`} alt={s.name} className="h-full w-full object-cover" />
                                    ) : (
                                      <div className="flex h-full w-full items-center justify-center">
                                        <User className="h-4 w-4 text-zinc-600" />
                                      </div>
                                    )}
                                  </div>
                                  <span className="truncate text-[13px] font-medium text-zinc-200">{s.name}</span>
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="px-4 py-3 text-center text-[11px] text-zinc-500">
                              No talents found
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="relative flex rounded-[14px] bg-black/40 p-1 border border-white/[0.06]">
                    <button
                      onClick={() => setKind('director')}
                      className={`relative flex-1 py-2.5 text-xs font-bold transition-colors ${kind === 'director' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
                    >
                      {kind === 'director' && (
                        <motion.div layoutId="toggle-pill" className="absolute inset-0 rounded-[10px] bg-gradient-to-b from-amber-500/20 to-amber-500/5 border border-amber-500/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]" />
                      )}
                      <span className="relative z-10">Director</span>
                    </button>
                    <button
                      onClick={() => setKind('actor')}
                      className={`relative flex-1 py-2.5 text-xs font-bold transition-colors ${kind === 'actor' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
                    >
                      {kind === 'actor' && (
                        <motion.div layoutId="toggle-pill" className="absolute inset-0 rounded-[10px] bg-gradient-to-b from-rose-500/20 to-rose-500/5 border border-rose-500/20 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]" />
                      )}
                      <span className="relative z-10">Actor</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-5">
                  <div>
                    <div className="mb-2 flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      <span>Depth</span>
                      <span className="font-mono text-amber-400">{depth} Gen</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={4}
                      value={depth}
                      onChange={(e) => setDepth(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-amber-500"
                    />
                  </div>
                  <div>
                    <div className="mb-2 flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      <span>Max Nodes</span>
                      <span className="font-mono text-amber-400">{maxNodes}</span>
                    </div>
                    <input
                      type="range"
                      min={25}
                      max={80}
                      value={maxNodes}
                      onChange={(e) => setMaxNodes(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-amber-500"
                    />
                  </div>
                </div>

                <button
                  onClick={onSubmitSearch}
                  disabled={loading || !query.trim()}
                  className="group relative flex min-h-[48px] w-full items-center justify-center gap-2 overflow-hidden rounded-[14px] bg-gradient-to-b from-amber-400 to-amber-600 py-3 text-sm font-black text-black shadow-[0_8px_24px_rgba(245,158,11,0.25),inset_0_1px_1px_rgba(255,255,255,0.3)] transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                  <span className="relative z-10">Generate Graph</span>
                </button>

                {error && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </div>

              <div className="mt-4 border-t border-white/[0.08] pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-0">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Graph Gallery</span>
                  <span className="text-[10px] text-zinc-600">{sidebarGallery.length} items</span>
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
                        key={item.id}
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: i * 0.05 }}
                        onClick={() => {
                          setInspector(item);
                          setIsMobileMenuOpen(false);
                        }}
                        className="group relative aspect-[2/3] overflow-hidden rounded-[8px] border border-white/[0.08] bg-black/40 transition-all hover:border-amber-500/50"
                      >
                        {imgSrc ? (
                          <img src={imgSrc} alt={item.label} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-zinc-900">
                            <User className="h-4 w-4 text-zinc-600" />
                          </div>
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        <main className="relative flex flex-1 flex-col bg-transparent">
          <div className="absolute inset-0 z-0 sm:p-4">
            <div className="relative h-full w-full overflow-hidden border-white/[0.06] bg-black/20 sm:rounded-[24px] sm:border sm:shadow-[inset_0_0_40px_rgba(0,0,0,0.8)] sm:backdrop-blur-sm">
              {loading && (
                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/40 backdrop-blur-md transition-all">
                  <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-500/20 bg-amber-500/10 shadow-[0_0_30px_rgba(245,158,11,0.2)]">
                    <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
                  </div>
                  <p className="mt-4 text-xs font-bold uppercase tracking-widest text-amber-400 animate-pulse">Mapping Lineage</p>
                </div>
              )}
              
              <div ref={containerRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
              
              <div className="pointer-events-none absolute inset-0 hidden sm:block sm:rounded-[24px] sm:border sm:border-white/[0.05] sm:shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]" />
              
              {selectedPerson && (
                <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2.5 rounded-full border border-white/[0.08] bg-black/60 py-1.5 pl-1.5 pr-3 shadow-lg backdrop-blur-xl sm:left-4 sm:top-4 sm:gap-3 sm:pr-4">
                  {selectedPerson.profile_path ? (
                    <img
                      src={`${TMDB_IMAGE_BASE}${selectedPerson.profile_path}`}
                      alt={selectedPerson.name}
                      className="h-6 w-6 rounded-full object-cover border border-white/20 sm:h-7 sm:w-7"
                    />
                  ) : (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-zinc-800 sm:h-7 sm:w-7">
                      <User className="h-3 w-3 text-zinc-400 sm:h-3.5 sm:w-3.5" />
                    </div>
                  )}
                  <div className="flex flex-col">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-amber-500/80 leading-none mb-0.5 sm:text-[10px]">Target</span>
                    <span className="text-[11px] font-bold text-white leading-none sm:text-xs">{selectedPerson.name}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <AnimatePresence>
            {inspector && (
              <motion.div
                initial={{ y: 100, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 100, opacity: 0 }}
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
                className="fixed bottom-0 left-0 right-0 z-50 sm:absolute sm:bottom-4 sm:left-auto sm:right-6 sm:w-[420px]"
              >
                <div className="relative overflow-hidden rounded-t-[24px] border-t border-white/[0.12] bg-[#0a0a0a]/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.1)] backdrop-blur-3xl sm:rounded-[24px] sm:border sm:p-5 sm:pb-5">
                  <div className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-amber-500/50 to-transparent" />
                  
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 sm:hidden" />

                  <button 
                    onClick={() => setInspector(null)}
                    className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <div className="flex items-start gap-4 pr-8">
                    {inspector.posterPath ? (
                      <img
                        src={`${TMDB_IMAGE_BASE}${inspector.posterPath}`}
                        alt={inspector.label}
                        className="h-24 w-16 shrink-0 rounded-xl border border-white/10 object-cover shadow-lg"
                      />
                    ) : inspector.profilePath ? (
                      <img
                        src={`${TMDB_IMAGE_BASE}${inspector.profilePath}`}
                        alt={inspector.label}
                        className="h-20 w-20 shrink-0 rounded-2xl border border-white/10 object-cover shadow-lg"
                      />
                    ) : (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-white/5 bg-white/[0.02]">
                        {inspector.group === 'movie' ? (
                          <Film className="h-6 w-6 text-zinc-500" />
                        ) : inspector.group === 'series' ? (
                          <Tv className="h-6 w-6 text-zinc-500" />
                        ) : (
                          <User className="h-6 w-6 text-zinc-500" />
                        )}
                      </div>
                    )}

                    <div className="flex flex-col pt-1">
                      <div className="mb-1.5 flex items-center gap-2">
                        <span className="rounded-md border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-amber-300">
                          {inspector.group}
                        </span>
                        {inspector.year && <span className="text-[10px] font-bold text-zinc-500">{inspector.year}</span>}
                      </div>
                      <h3 className="text-base font-bold text-white leading-tight mb-1">
                        {inspector.label}
                      </h3>
                      {inspector.genres && inspector.genres.length > 0 && (
                        <p className="text-[11px] font-medium text-zinc-500 line-clamp-2">{inspector.genres.join(' • ')}</p>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={handleNavigateToDetails}
                    className="group mt-5 flex min-h-[44px] w-full items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs font-bold text-zinc-300 transition-all hover:border-amber-500/30 hover:bg-amber-500/10 hover:text-white"
                  >
                    <span>Explore Details</span>
                    <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}