import React, { useEffect, useState } from 'react';
import { mediaRoutePath } from '../utils/routes.ts';
import { Link, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, Building2, Clapperboard, Loader2, Star, Tv } from 'lucide-react';
import { HiOutlineFilm } from 'react-icons/hi2';
import { TMDB_API_KEY } from '../config/env.ts';

type CompanyTitle = {
    id: number;
    title?: string;
    name?: string;
    poster_path?: string | null;
    release_date?: string;
    first_air_date?: string;
    vote_average?: number;
    media_type: 'movie' | 'tv';
};

type CompanyInfo = {
    id: number;
    name: string;
    description?: string;
    logo_path?: string | null;
    headquarters?: string;
    origin_country?: string;
};

const API_BASE = 'https://api.themoviedb.org/3';
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const CompanyPage: React.FC = () => {
    const { id } = useParams();
    const companyId = Number(id);
    const reduceMotion = useReducedMotion();
    const [company, setCompany] = useState<CompanyInfo | null>(null);
    const [titles, setTitles] = useState<CompanyTitle[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [error, setError] = useState('');

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'auto' });
    }, [companyId]);

    useEffect(() => {
        if (!Number.isFinite(companyId) || companyId <= 0) {
            setError('This studio could not be found.');
            setLoading(false);
            return;
        }
        let active = true;
        const load = async () => {
            setLoading(true);
            setError('');
            try {
                const [detailRes, movieRes, tvRes] = await Promise.all([
                    fetch(`${API_BASE}/company/${companyId}?api_key=${TMDB_API_KEY}`),
                    fetch(`${API_BASE}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&with_companies=${companyId}&page=1`),
                    fetch(`${API_BASE}/discover/tv?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&with_companies=${companyId}&page=1`),
                ]);
                if (!detailRes.ok || !movieRes.ok || !tvRes.ok) throw new Error();
                const [detailData, movieData, tvData] = await Promise.all([detailRes.json(), movieRes.json(), tvRes.json()]);
                if (!active) return;
                setCompany({
                    id: Number(detailData.id),
                    name: String(detailData.name || 'Studio'),
                    description: detailData.description || '',
                    logo_path: detailData.logo_path || null,
                    headquarters: detailData.headquarters || '',
                    origin_country: detailData.origin_country || '',
                });
                const movies: CompanyTitle[] = (movieData.results || []).map((item: any) => ({ ...item, media_type: 'movie' as const }));
                const shows: CompanyTitle[] = (tvData.results || []).map((item: any) => ({ ...item, media_type: 'tv' as const }));
                setTitles([...movies, ...shows].sort((a, b) => Number(b.vote_average || 0) - Number(a.vote_average || 0)));
                setPage(1);
                setTotalPages(Math.min(Math.max(Number(movieData.total_pages) || 1, Number(tvData.total_pages) || 1), 500));
            } catch {
                if (active) setError('Could not load this studio right now.');
            } finally {
                if (active) setLoading(false);
            }
        };
        void load();
        return () => { active = false; };
    }, [companyId]);

    const loadMore = async () => {
        if (loadingMore || page >= totalPages) return;
        const nextPage = page + 1;
        setLoadingMore(true);
        try {
            const [movieRes, tvRes] = await Promise.all([
                fetch(`${API_BASE}/discover/movie?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&with_companies=${companyId}&page=${nextPage}`),
                fetch(`${API_BASE}/discover/tv?api_key=${TMDB_API_KEY}&language=en-US&include_adult=false&sort_by=popularity.desc&with_companies=${companyId}&page=${nextPage}`),
            ]);
            const [movieData, tvData] = await Promise.all([movieRes.json(), tvRes.json()]);
            const more: CompanyTitle[] = [
                ...(movieData.results || []).map((item: any) => ({ ...item, media_type: 'movie' as const })),
                ...(tvData.results || []).map((item: any) => ({ ...item, media_type: 'tv' as const })),
            ].sort((a, b) => Number(b.vote_average || 0) - Number(a.vote_average || 0));
            setTitles((current) => {
                const seen = new Set(current.map((entry) => `${entry.media_type}-${entry.id}`));
                return [...current, ...more.filter((entry) => !seen.has(`${entry.media_type}-${entry.id}`))];
            });
            setPage(nextPage);
        } catch {
        } finally {
            setLoadingMore(false);
        }
    };

    const titleOf = (item: CompanyTitle) => item.title || item.name || 'Untitled';
    const yearOf = (item: CompanyTitle) => (item.release_date || item.first_air_date || '').slice(0, 4) || 'TBA';

    return (
        <main className="relative min-h-[100dvh] overflow-x-clip bg-[#07080b] px-4 pb-24 pt-28 text-white sm:px-6 sm:pt-32">
            <div className="pointer-events-none absolute left-1/2 top-[-180px] h-[420px] w-[85vw] max-w-5xl -translate-x-1/2 rounded-full bg-sky-500/[0.07] blur-[130px]" />
            <div className="relative mx-auto max-w-6xl">
                <Link to="/search" className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 text-[11px] font-semibold text-zinc-300 backdrop-blur-2xl transition hover:bg-white/[0.09] hover:text-white">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to search
                </Link>

                {loading ? (
                    <div className="mt-8 flex items-center gap-2 text-xs text-zinc-500">
                        <Loader2 className="h-4 w-4 animate-spin text-sky-400" /> Loading studio
                    </div>
                ) : error ? (
                    <div className="mt-8 rounded-[28px] border border-white/[0.08] bg-white/[0.03] p-10 text-center">
                        <Building2 className="mx-auto h-6 w-6 text-zinc-500" />
                        <h1 className="mt-3 text-lg font-bold">Studio unavailable</h1>
                        <p className="mt-1 text-xs text-zinc-500">{error}</p>
                    </div>
                ) : company ? (
                    <>
                        <motion.header
                            initial={reduceMotion ? undefined : { opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.42, ease: EASE_OUT }}
                            className="mt-5 flex flex-col gap-4 rounded-[28px] border border-white/[0.09] bg-white/[0.035] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_20px_55px_rgba(0,0,0,0.35)] backdrop-blur-3xl sm:flex-row sm:items-center sm:p-7"
                        >
                            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[22px] border border-white/[0.1] bg-black/40 p-3">
                                {company.logo_path ? (
                                    <img src={`https://image.tmdb.org/t/p/w300${company.logo_path}`} alt={company.name} className="max-h-full max-w-full object-contain" />
                                ) : (
                                    <Building2 className="h-8 w-8 text-zinc-500" />
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[.22em] text-sky-300/80">
                                    <HiOutlineFilm className="h-3.5 w-3.5" /> Studio & Company
                                </p>
                                <h1 className="mt-1 text-2xl font-bold tracking-[-0.03em] text-white sm:text-4xl">{company.name}</h1>
                                <p className="mt-2 text-[11px] font-medium text-zinc-500">
                                    {[company.headquarters, company.origin_country].filter(Boolean).join(' · ') || 'Film and series company'}
                                </p>
                                {company.description && <p className="mt-3 max-w-3xl text-xs leading-relaxed text-zinc-400">{company.description}</p>}
                            </div>
                        </motion.header>

                        <section className="mt-7">
                            <div className="mb-4 flex items-end justify-between gap-3">
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-[.2em] text-zinc-600">Filmography</p>
                                    <h2 className="mt-1 text-lg font-bold tracking-tight text-white">All titles <span className="ml-1 text-zinc-600">{titles.length}</span></h2>
                                </div>
                            </div>
                            {titles.length === 0 ? (
                                <div className="rounded-[28px] border border-white/[0.08] bg-white/[0.025] p-10 text-center">
                                    <Clapperboard className="mx-auto h-6 w-6 text-zinc-600" />
                                    <p className="mt-3 text-sm font-semibold text-zinc-300">No titles listed yet</p>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
                                    {titles.map((item, index) => (
                                        <motion.article
                                            key={`${item.media_type}-${item.id}`}
                                            initial={reduceMotion ? undefined : { opacity: 0, y: 14 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            transition={{ duration: 0.35, delay: Math.min(index * 0.02, 0.25), ease: EASE_OUT }}
                                            className="group min-w-0"
                                        >
                                            <Link to={mediaRoutePath(item.media_type, item.id)} className="block overflow-hidden rounded-[20px] border border-white/[0.08] bg-white/[0.03] p-2 shadow-[0_14px_40px_rgba(0,0,0,0.28)] transition duration-300 hover:-translate-y-1 hover:border-white/20">
                                                <div className="relative aspect-[2/3] overflow-hidden rounded-[14px] bg-zinc-900">
                                                    {item.poster_path ? (
                                                        <img
                                                            src={`https://image.tmdb.org/t/p/w500${item.poster_path}`}
                                                            alt={titleOf(item)}
                                                            loading="lazy"
                                                            decoding="async"
                                                            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                                                        />
                                                    ) : (
                                                        <div className="flex h-full w-full items-center justify-center text-zinc-700"><Clapperboard className="h-5 w-5" /></div>
                                                    )}
                                                    <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-black/60 text-white backdrop-blur-md">
                                                        {item.media_type === 'tv' ? <Tv className="h-3 w-3 text-cyan-300" /> : <Clapperboard className="h-3 w-3 text-rose-300" />}
                                                    </span>
                                                    {Number(item.vote_average) > 0 && (
                                                        <span className="absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/60 px-1.5 py-1 text-[9px] font-bold text-amber-300 backdrop-blur-md">
                                                            <Star className="h-2.5 w-2.5 fill-current" /> {Number(item.vote_average).toFixed(1)}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="px-1 pb-1 pt-3">
                                                    <h3 className="line-clamp-2 min-h-[2.4em] text-xs font-semibold leading-snug text-zinc-100 group-hover:text-white sm:text-sm">{titleOf(item)}</h3>
                                                    <p className="mt-1 text-[10px] font-medium text-zinc-500">{yearOf(item)}</p>
                                                </div>
                                            </Link>
                                        </motion.article>
                                    ))}
                                </div>
                            )}
                            {page < totalPages && (
                                <div className="mt-8 flex justify-center">
                                    <button
                                        type="button"
                                        onClick={() => void loadMore()}
                                        disabled={loadingMore}
                                        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.06] px-5 text-xs font-semibold text-zinc-200 transition hover:bg-white/[0.1] disabled:opacity-40"
                                    >
                                        {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                        Load more titles
                                    </button>
                                </div>
                            )}
                        </section>
                    </>
                ) : null}
            </div>
        </main>
    );
};

export default CompanyPage;
