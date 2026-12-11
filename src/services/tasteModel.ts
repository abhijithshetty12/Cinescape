
export type MediaType = 'movie' | 'tv';

export type TasteSignalSource = 'history' | 'watchlist' | 'rating' | 'favourite';

export type TasteSignal = {
  id: string;
  mediaType: MediaType;
  genres: string[];
  rating?: number;
  watchedAt?: unknown;
  source: TasteSignalSource;
};

export type TasteProfile = {
  weights: Record<string, number>;
  topGenres: string[];
  magnitude: number;
  interactions: number;
  confidence: number;
};

export type CandidateFeatures = {
  genres?: string[];
  voteAverage?: number;
  voteCount?: number;
  popularity?: number;
  talentMatch?: number;
};

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export const normalizeGenre = (value: string) => value.trim().toLowerCase();

const HALF_LIFE_DAYS = 90;
const DAY_MS = 86_400_000;

const toTime = (value: unknown): number => {
  if (!value) return 0;
  if (typeof value === 'number') return value > 1e12 ? value : value * 1000;
  if (typeof value === 'object' && value !== null && 'seconds' in (value as Record<string, unknown>)) {
    return Number((value as { seconds: number }).seconds) * 1000;
  }
  const time = new Date(value as string | Date).getTime();
  return Number.isFinite(time) ? time : 0;
};

const recencyWeight = (watchedAt: unknown) => {
  const time = toTime(watchedAt);
  if (!time) return 0.8;
  const days = Math.max(0, (Date.now() - time) / DAY_MS);
  return 0.35 + 0.65 * Math.exp(-days / HALF_LIFE_DAYS);
};

const ratingWeight = (rating?: number) => {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating <= 0) return 1;
  if (rating <= 4) return -0.7;
  return 0.45 + (rating - 5) * 0.35;
};

const sourceWeight = (source: TasteSignalSource) => {
  if (source === 'history') return 1;
  if (source === 'rating') return 1.15;
  if (source === 'watchlist') return 0.45;
  return 0.6;
};

export const buildTasteProfile = (signals: TasteSignal[]): TasteProfile => {
  const weights: Record<string, number> = {};
  let interactions = 0;

  signals.forEach((signal) => {
    const genres = (signal.genres || []).map(normalizeGenre).filter(Boolean);
    if (!genres.length) return;

    let weight = sourceWeight(signal.source) * ratingWeight(signal.rating);
    if (signal.source === 'history') weight *= recencyWeight(signal.watchedAt);

    interactions += 1;
    const share = weight / genres.length;
    genres.forEach((genre) => {
      weights[genre] = (weights[genre] ?? 0) + share;
    });
  });

  const magnitude = Math.sqrt(
    Object.values(weights).reduce((sum, weight) => sum + weight * weight, 0),
  );

  const topGenres = Object.entries(weights)
    .filter(([, weight]) => weight > 0)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 5)
    .map(([genre]) => genre);

  return {
    weights,
    topGenres,
    magnitude,
    interactions,
    confidence: clamp(interactions / 12),
  };
};

export const genreSimilarity = (genres: string[] = [], profile: TasteProfile) => {
  if (!genres.length || profile.magnitude === 0) return 0;
  const dot = genres.reduce(
    (sum, genre) => sum + (profile.weights[normalizeGenre(genre)] ?? 0),
    0,
  );
  if (dot === 0) return 0;
  return clamp(dot / (profile.magnitude * Math.sqrt(genres.length)));
};

export const qualityScore = (voteAverage = 0, voteCount = 0) => {
  const confidence = clamp(Math.log10(voteCount + 1) / 3.2);
  return clamp(voteAverage / 10) * (0.6 + 0.4 * confidence);
};

export const popularityScore = (popularity = 0) => clamp(Math.log10(popularity + 1) / 3.2);

export const scoreCandidate = (
  features: CandidateFeatures,
  profile: TasteProfile,
): number => {
  const similarity = genreSimilarity(features.genres, profile);
  const quality = qualityScore(features.voteAverage, features.voteCount);
  const popularity = popularityScore(features.popularity);
  const talent = clamp(features.talentMatch ?? 0);

  const components = [
    { score: similarity, weight: profile.interactions > 0 ? 0.5 * Math.max(0.35, profile.confidence) : 0 },
    { score: talent, weight: features.talentMatch ? 0.16 : 0 },
    { score: quality, weight: 0.24 },
    { score: popularity, weight: 0.1 },
  ];

  const totalWeight = components.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight === 0) return clamp(quality);

  return clamp(
    components.reduce((sum, item) => sum + item.score * item.weight, 0) / totalWeight,
  );
};

export const explainCandidate = (
  genres: string[],
  profile: TasteProfile,
  talentName?: string,
): string => {
  if (talentName) return `With ${talentName}`;
  const matched = (genres || [])
    .map(normalizeGenre)
    .filter((genre) => (profile.weights[genre] ?? 0) > 0)
    .sort((left, right) => (profile.weights[right] ?? 0) - (profile.weights[left] ?? 0));
  if (matched.length) {
    const label = matched[0];
    return `Because you like ${label.charAt(0).toUpperCase()}${label.slice(1)}`;
  }
  return '';
};
