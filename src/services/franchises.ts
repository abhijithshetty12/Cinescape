import { TMDB_API_KEY } from '../config/env.ts';

export type FranchisePart = {
    id: number;
    title?: string;
    name?: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
    release_date?: string;
    first_air_date?: string;
    vote_average?: number;
    runtime?: number;
    overview?: string;
    media_type?: 'movie' | 'tv';
};

export type FranchiseCollection = {
    id: number;
    name: string;
    overview?: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
    parts: FranchisePart[];
};

export type WatchOrderMode = 'release' | 'story';

const API_BASE = 'https://api.themoviedb.org/3';

const FRANCHISE_SEEDS: { id: number; label: string }[] = [
    { id: 438631, label: 'Dune' },
    { id: 120, label: 'The Lord of the Rings' },
    { id: 49051, label: 'The Hobbit' },
    { id: 11, label: 'Star Wars' },
    { id: 671, label: 'Harry Potter' },
    { id: 238, label: 'The Godfather' },
    { id: 862, label: 'Toy Story' },
    { id: 329, label: 'Jurassic Park' },
    { id: 105, label: 'Back to the Future' },
    { id: 348, label: 'Alien' },
    { id: 22, label: 'Pirates of the Caribbean' },
    { id: 954, label: 'Mission: Impossible' },
    { id: 155, label: 'The Dark Knight' },
    { id: 1726, label: 'Iron Man' },
    { id: 9799, label: 'The Fast and the Furious' },
    { id: 808, label: 'Shrek' },
    { id: 20352, label: 'Despicable Me' },
    { id: 1361, label: 'The Chronicles of Narnia' },
];

const collectionCache = new Map<number, Promise<FranchiseCollection | null>>();

export const getCollectionById = (collectionId: number): Promise<FranchiseCollection | null> => {
    if (!Number.isFinite(collectionId) || collectionId <= 0) return Promise.resolve(null);
    if (!collectionCache.has(collectionId)) {
        collectionCache.set(collectionId, (async () => {
            try {
                const response = await fetch(`${API_BASE}/collection/${collectionId}?api_key=${TMDB_API_KEY}&language=en-US`);
                if (!response.ok) return null;
                const data = await response.json();
                return {
                    id: Number(data.id),
                    name: String(data.name || 'Franchise'),
                    overview: data.overview || '',
                    poster_path: data.poster_path || null,
                    backdrop_path: data.backdrop_path || null,
                    parts: Array.isArray(data.parts) ? data.parts : [],
                } as FranchiseCollection;
            } catch {
                return null;
            }
        })());
    }
    return collectionCache.get(collectionId)!;
};

export const getCollectionForMovie = async (movieId: number): Promise<FranchiseCollection | null> => {
    try {
        const response = await fetch(`${API_BASE}/movie/${movieId}?api_key=${TMDB_API_KEY}&language=en-US`);
        if (!response.ok) return null;
        const data = await response.json();
        const collectionId = Number(data?.belongs_to_collection?.id);
        if (!collectionId) return null;
        return getCollectionById(collectionId);
    } catch {
        return null;
    }
};

const seedCache = new Map<string, Promise<FranchiseCollection[]>>();

export const getPopularFranchises = (): Promise<FranchiseCollection[]> => {
    const key = 'popular-v1';
    if (!seedCache.has(key)) {
        seedCache.set(key, (async () => {
            const queue = [...FRANCHISE_SEEDS];
            const found = new Map<number, FranchiseCollection>();
            const worker = async () => {
                while (queue.length) {
                    const seed = queue.shift();
                    if (!seed) break;
                    const collection = await getCollectionForMovie(seed.id);
                    if (collection && collection.parts.length > 1 && !found.has(collection.id)) {
                        found.set(collection.id, collection);
                    }
                }
            };
            await Promise.all([worker(), worker(), worker(), worker()]);
            return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
        })());
    }
    return seedCache.get(key)!;
};

const partTitle = (part: FranchisePart) => String(part.title || part.name || '');

const RELEASE_ORDER = (parts: FranchisePart[]) => [...parts].sort((a, b) => {
    const dateA = a.release_date || a.first_air_date || '';
    const dateB = b.release_date || b.first_air_date || '';
    if (dateA && dateB && dateA !== dateB) return dateA.localeCompare(dateB);
    if (dateA !== dateB) return dateA ? -1 : 1;
    return partTitle(a).localeCompare(partTitle(b));
});

const CURATED_STORY_ORDER: { match: RegExp; order: (RegExp | string)[] }[] = [
    {
        match: /lord of the rings/i,
        order: [/fellowship/i, /two towers/i, /return of the king/i],
    },
    {
        match: /hobbit/i,
        order: [/unexpected journey/i, /desolation of smaug/i, /battle of the five armies/i],
    },
    {
        match: /star wars/i,
        order: [/phantom menace/i, /attack of the clones/i, /revenge of the sith/i, /solo/i, /rogue one/i, /new hope/i, /empire strikes back/i, /return of the jedi/i, /force awakens/i, /last jedi/i, /rise of skywalker/i],
    },
    {
        match: /dune/i,
        order: [/part one/i, /part two/i, /messiah/i, /^dune$/i],
    },
    {
        match: /wizarding|fantastic beasts|harry potter/i,
        order: [/fantastic beasts and where/i, /crimes of grindelwald/i, /secrets of dumbledore/i, /philosopher|sorcerer/i, /chamber of secrets/i, /prisoner of azkaban/i, /goblet of fire/i, /order of the phoenix/i, /half-blood prince/i, /deathly hallows.*part 1/i, /deathly hallows.*part 2/i],
    },
];

export const orderFranchiseParts = (parts: FranchisePart[], collectionName: string, mode: WatchOrderMode) => {
    const releaseOrder = RELEASE_ORDER(parts);
    if (mode === 'release') return releaseOrder;
    const rule = CURATED_STORY_ORDER.find((entry) => entry.match.test(collectionName || ''));
    if (!rule) return releaseOrder;
    const remaining = [...releaseOrder];
    const ordered: FranchisePart[] = [];
    rule.order.forEach((matcher) => {
        const index = remaining.findIndex((part) => (
            typeof matcher === 'string'
                ? partTitle(part).toLowerCase() === matcher.toLowerCase()
                : matcher.test(partTitle(part))
        ));
        if (index >= 0) ordered.push(remaining.splice(index, 1)[0]);
    });
    return [...ordered, ...remaining];
};

export const storyOrderNote = (collectionName: string) => {
    const rule = CURATED_STORY_ORDER.find((entry) => entry.match.test(collectionName || ''));
    return rule
        ? 'Story order follows the in-universe timeline of this franchise.'
        : 'Story order matches release order for this franchise.';
};

export const franchiseBackdrop = (collection: FranchiseCollection) => {
    const withBackdrop = [...collection.parts].reverse().find((part) => part.backdrop_path);
    return withBackdrop?.backdrop_path || collection.backdrop_path || collection.parts.find((part) => part.poster_path)?.poster_path || null;
};
