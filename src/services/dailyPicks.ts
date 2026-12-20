import {
  TasteProfile,
  clamp,
  genreSimilarity,
  normalizeGenre,
  popularityScore,
  qualityScore as baseQualityScore,
} from './tasteModel.ts';

export type MediaType = 'movie' | 'tv';

export type PickCandidate = {
  id: number;
  title: string;
  mediaType: MediaType;
  posterPath: string;
  releaseDate: string;
  voteAverage: number;
  voteCount: number;
  popularity: number;
  genres: string[];
  originalLanguage: string;
  talentNames: string[];
};

export type ScoredPick = PickCandidate & {
  score: number;
  tasteScore: number;
  interestScore: number;
  discoveryScore: number;
  qualityRating: number;
  isDiscovery: boolean;
  reason: string;
};

export type RankingWeights = {
  taste: number;
  interest: number;
  discovery: number;
  quality: number;
};

export const BASE_RANKING_WEIGHTS: RankingWeights = {
  taste: 0.4,
  interest: 0.25,
  discovery: 0.2,
  quality: 0.15,
};

export type LibraryItem = {
  mediaKey: string;
  id: string;
  mediaType: MediaType;
  title: string;
  genres: string[];
  source: 'history' | 'rating' | 'watchlist' | 'favourite';
  rating?: number;
  addedAt?: unknown;
};

export type RecommendationFeedback = {
  mediaKey: string;
  action: 'not_interested' | 'more_like_this';
  genres: string[];
  title?: string;
};

export type InterestProfile = {
  weights: Record<string, number>;
  boosts: Record<string, number>;
  magnitude: number;
  maxWeight: number;
  positiveStrength: number;
};

export type LikedTitle = {
  title: string;
  genres: string[];
  strength: number;
};

export type RankContext = {
  profile: TasteProfile;
  interest: InterestProfile;
  weights: RankingWeights;
  topGenres: string[];
  likedTitles: LikedTitle[];
  dayKey: string;
};

const DAY_MS = 86_400_000;

export const dayStartTimestamp = (dayKey: string): number => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!match) return Date.now();
  const value = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
  return Number.isFinite(value) ? value : Date.now();
};

const timeValue = (value: unknown): number => {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value > 1e12 ? value : value * 1000;
  if (typeof value === 'object' && value !== null) {
    const candidate = value as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof candidate.toMillis === 'function') return candidate.toMillis();
    if (typeof candidate.toDate === 'function') return candidate.toDate().getTime();
    if (typeof candidate.seconds === 'number') return candidate.seconds * 1000;
  }
  const parsed = new Date(String(value)).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

export const hashString = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

export const pickKey = (pick: { mediaType: MediaType; id: number }) => `${pick.mediaType}-${pick.id}`;

export const rankingWeightsFor = (interactionCount: number, librarySize: number): RankingWeights => {
  if (interactionCount === 0) return { taste: 0, interest: 0, discovery: 0.35, quality: 0.65 };
  if (interactionCount < 5) return { taste: 0.25, interest: 0.25, discovery: 0.25, quality: 0.25 };
  if (librarySize >= 40) return { taste: 0.35, interest: 0.25, discovery: 0.25, quality: 0.15 };
  return BASE_RANKING_WEIGHTS;
};

export const buildInterestProfile = (
  items: LibraryItem[],
  feedback: RecommendationFeedback[],
  referenceTime: number = Date.now(),
): InterestProfile => {
  const weights: Record<string, number> = {};
  items.forEach((item) => {
    const genres = (item.genres || []).map(normalizeGenre).filter(Boolean);
    if (!genres.length) return;
    let weight = 0;
    if (item.source === 'favourite') {
      weight = 1.2;
    } else if (item.source === 'rating') {
      const rating = Number(item.rating);
      if (!Number.isFinite(rating) || rating <= 0) weight = 0;
      else if (rating <= 4) weight = -0.9;
      else if (rating >= 7) weight = 1 + (rating - 7) * 0.15;
      else weight = 0.4;
    } else if (item.source === 'watchlist') {
      weight = 0.55;
    } else {
      const time = timeValue(item.addedAt);
      weight = time ? 0.4 + 0.6 * Math.exp(-Math.max(0, referenceTime - time) / (120 * DAY_MS)) : 0.6;
    }
    if (!weight) return;
    const share = weight / genres.length;
    genres.forEach((genre) => {
      weights[genre] = (weights[genre] ?? 0) + share;
    });
  });
  const boosts: Record<string, number> = {};
  feedback.forEach((entry) => {
    if (entry.action !== 'more_like_this') return;
    (entry.genres || []).map(normalizeGenre).filter(Boolean).forEach((genre) => {
      boosts[genre] = (boosts[genre] ?? 0) + 1;
    });
  });
  const values = Object.values(weights);
  const magnitude = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  const maxWeight = values.reduce((max, value) => Math.max(max, value), 0);
  const positiveStrength = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  return { weights, boosts, magnitude, maxWeight, positiveStrength };
};

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export const freshnessScore = (releaseDate: string, referenceYear: number = new Date().getFullYear()): number => {
  const year = Number(String(releaseDate || '').slice(0, 4));
  if (!Number.isFinite(year) || year < 1900) return 0.4;
  const age = Math.max(0, referenceYear - year);
  if (age <= 2) return 1;
  return clamp(1 - (age - 2) / 45, 0.25, 1);
};

const interestScoreFor = (genres: string[], interest: InterestProfile): number => {
  if (!genres.length) return 0;
  const normalized = genres.map(normalizeGenre);
  const sum = normalized.reduce((total, genre) => total + (interest.weights[genre] ?? 0), 0);
  const boost = normalized.reduce((total, genre) => total + (interest.boosts[genre] ?? 0), 0);
  const affinity = interest.magnitude > 0
    ? clamp(sum / ((interest.maxWeight || 1) * Math.sqrt(normalized.length)))
    : 0;
  return clamp(affinity * 0.8 + clamp(boost / 2) * 0.2);
};

const discoveryScoreFor = (candidate: PickCandidate, context: RankContext) => {
  const normalized = candidate.genres.map(normalizeGenre);
  const hasTaste = context.profile.magnitude > 0;
  const similarity = hasTaste ? genreSimilarity(candidate.genres, context.profile) : 0;
  const topGenreSet = new Set(context.topGenres.map(normalizeGenre));
  const outsideUsual = topGenreSet.size > 0
    ? normalized.length > 0 && !normalized.some((genre) => topGenreSet.has(genre))
    : false;
  const novelty = hasTaste ? 1 - similarity : 0.5;
  const languageBonus = candidate.originalLanguage && candidate.originalLanguage !== 'en' ? 0.08 : 0;
  return {
    score: clamp(novelty * 0.75 + (outsideUsual ? 0.2 : 0) + languageBonus),
    isDiscovery: hasTaste ? outsideUsual || similarity < 0.16 : false,
  };
};

const explainPick = (candidate: PickCandidate, context: RankContext, isDiscovery: boolean): string => {
  if (candidate.talentNames.length) return `With ${candidate.talentNames[0]}`;
  const weights = context.profile.weights;
  const matched = candidate.genres
    .map(normalizeGenre)
    .filter((genre) => (weights[genre] ?? 0) > 0)
    .sort((left, right) => (weights[right] ?? 0) - (weights[left] ?? 0) || left.localeCompare(right));
  if (matched.length) {
    const normalized = new Set(candidate.genres.map(normalizeGenre));
    const liked = [...context.likedTitles]
      .filter((item) => item.genres.some((genre) => normalized.has(normalizeGenre(genre))))
      .sort((left, right) => (right.strength - left.strength) || left.title.localeCompare(right.title))[0];
    if (liked?.title) return `Because you liked ${liked.title}`;
    return `Matches your interest in ${titleCase(matched[0])}`;
  }
  const boosted = candidate.genres
    .map(normalizeGenre)
    .some((genre) => (context.interest.boosts[genre] ?? 0) > 0);
  if (boosted) return 'More like titles you liked';
  if (isDiscovery) return 'Something new for you';
  if (!context.profile.magnitude) return 'Popular and highly rated';
  return '';
};

const mergeCandidates = (candidates: PickCandidate[]): PickCandidate[] => {
  const merged = new Map<string, PickCandidate>();
  [...candidates]
    .sort((left, right) => pickKey(left).localeCompare(pickKey(right)))
    .forEach((candidate) => {
      const key = pickKey(candidate);
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, candidate);
        return;
      }
      merged.set(key, {
        ...existing,
        posterPath: existing.posterPath || candidate.posterPath,
        releaseDate: existing.releaseDate || candidate.releaseDate,
        voteAverage: Math.max(existing.voteAverage, candidate.voteAverage),
        voteCount: Math.max(existing.voteCount, candidate.voteCount),
        popularity: Math.max(existing.popularity, candidate.popularity),
        genres: [...existing.genres, ...candidate.genres],
        originalLanguage: existing.originalLanguage || candidate.originalLanguage,
        talentNames: [...existing.talentNames, ...candidate.talentNames],
      });
    });
  return [...merged.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, candidate]) => ({
      ...candidate,
      genres: Array.from(new Set(candidate.genres.map((genre) => genre.trim()).filter(Boolean)))
        .sort((left, right) => left.localeCompare(right)),
      talentNames: Array.from(new Set(candidate.talentNames.map((name) => name.trim()).filter(Boolean))),
    }));
};

export const rankPicks = (candidates: PickCandidate[], context: RankContext): ScoredPick[] => {
  const referenceYear = Number(context.dayKey.slice(0, 4)) || new Date().getFullYear();
  const sortedLiked = [...context.likedTitles].sort(
    (left, right) => (right.strength - left.strength) || left.title.localeCompare(right.title),
  );
  const explainContext: RankContext = { ...context, likedTitles: sortedLiked };
  return mergeCandidates(candidates)
    .map((candidate) => {
      const taste = context.profile.magnitude > 0
        ? clamp(genreSimilarity(candidate.genres, context.profile) * 0.85 + (candidate.talentNames.length ? 0.15 : 0))
        : 0;
      const interest = interestScoreFor(candidate.genres, context.interest);
      const discovery = discoveryScoreFor(candidate, context);
      const quality = clamp(
        baseQualityScore(candidate.voteAverage, candidate.voteCount) * 0.55
        + popularityScore(candidate.popularity) * 0.2
        + freshnessScore(candidate.releaseDate, referenceYear) * 0.25,
      );
      const tieBreak = (hashString(`${context.dayKey}-${candidate.mediaType}-${candidate.id}`) % 1000) / 1000;
      const score = context.weights.taste * taste
        + context.weights.interest * interest
        + context.weights.discovery * discovery.score
        + context.weights.quality * quality
        + tieBreak * 0.03;
      return {
        ...candidate,
        score,
        tasteScore: taste,
        interestScore: interest,
        discoveryScore: discovery.score,
        qualityRating: quality,
        isDiscovery: discovery.isDiscovery,
        reason: explainPick(candidate, explainContext, discovery.isDiscovery),
      };
    })
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      const leftTie = hashString(`${context.dayKey}-${pickKey(left)}`);
      const rightTie = hashString(`${context.dayKey}-${pickKey(right)}`);
      if (leftTie !== rightTie) return leftTie - rightTie;
      return pickKey(left).localeCompare(pickKey(right));
    });
};

export const selectDailyPicks = (ranked: ScoredPick[], target: number, dayKey: string): ScoredPick[] => {
  if (!ranked.length) return [];
  const goal = Math.min(target, ranked.length);
  const genreCap = Math.max(2, Math.ceil(goal * 0.2));
  const maxLanguage = Math.max(2, Math.ceil(goal * 0.65));
  const discoveryGoal = Math.min(
    Math.max(2, Math.round(goal * 0.2)),
    ranked.filter((pick) => pick.isDiscovery).length,
  );
  const used = new Set<string>();
  const genreCounts = new Map<string, number>();
  const languageCounts = new Map<string, number>();

  const canTake = (pick: ScoredPick, relax: boolean) => {
    if (used.has(pickKey(pick))) return false;
    if (relax) return true;
    const primary = pick.genres.length ? normalizeGenre(pick.genres[0]) : '';
    if (primary && (genreCounts.get(primary) ?? 0) >= genreCap) return false;
    const language = pick.originalLanguage || 'en';
    if ((languageCounts.get(language) ?? 0) >= maxLanguage) return false;
    return true;
  };

  const take = (pick: ScoredPick) => {
    used.add(pickKey(pick));
    const primary = pick.genres.length ? normalizeGenre(pick.genres[0]) : '';
    if (primary) genreCounts.set(primary, (genreCounts.get(primary) ?? 0) + 1);
    const language = pick.originalLanguage || 'en';
    languageCounts.set(language, (languageCounts.get(language) ?? 0) + 1);
    return pick;
  };

  const ordered = [...ranked].sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    const leftTie = hashString(`${dayKey}-${pickKey(left)}`);
    const rightTie = hashString(`${dayKey}-${pickKey(right)}`);
    if (leftTie !== rightTie) return leftTie - rightTie;
    return pickKey(left).localeCompare(pickKey(right));
  });

  const discoveryPicks: ScoredPick[] = [];
  for (const pick of ordered) {
    if (discoveryPicks.length >= discoveryGoal) break;
    if (!pick.isDiscovery || !canTake(pick, false)) continue;
    discoveryPicks.push(take(pick));
  }

  const mainPicks: ScoredPick[] = [];
  for (const pick of ordered) {
    if (discoveryPicks.length + mainPicks.length >= goal) break;
    if (used.has(pickKey(pick)) || !canTake(pick, false)) continue;
    mainPicks.push(take(pick));
  }

  if (discoveryPicks.length + mainPicks.length < goal) {
    for (const pick of ordered) {
      if (discoveryPicks.length + mainPicks.length >= goal) break;
      if (used.has(pickKey(pick)) || !canTake(pick, true)) continue;
      mainPicks.push(take(pick));
    }
  }

  const discoverySlots = new Set<number>();
  if (discoveryPicks.length) {
    const step = Math.max(2, Math.floor(goal / discoveryPicks.length));
    const offset = hashString(`${dayKey}-discovery`) % Math.max(1, step);
    for (let index = 0; index < discoveryPicks.length; index += 1) {
      let slot = offset + index * step;
      while (slot < goal && discoverySlots.has(slot)) slot += 1;
      if (slot < goal) discoverySlots.add(slot);
    }
  }

  const result: ScoredPick[] = [];
  let discoveryIndex = 0;
  let mainIndex = 0;
  for (let slot = 0; slot < goal; slot += 1) {
    if (discoverySlots.has(slot) && discoveryIndex < discoveryPicks.length) {
      result.push(discoveryPicks[discoveryIndex]);
      discoveryIndex += 1;
    } else if (mainIndex < mainPicks.length) {
      result.push(mainPicks[mainIndex]);
      mainIndex += 1;
    } else if (discoveryIndex < discoveryPicks.length) {
      result.push(discoveryPicks[discoveryIndex]);
      discoveryIndex += 1;
    }
  }

  const seen = new Set<string>();
  return result.filter((pick) => {
    const key = pickKey(pick);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
