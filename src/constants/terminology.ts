export type MediaType = 'movie' | 'tv' | 'person';

export const MEDIA_LABELS: Record<MediaType, { singular: string; plural: string }> = {
  movie: { singular: 'Film', plural: 'Films' },
  tv: { singular: 'Series', plural: 'Series' },
  person: { singular: 'Talent', plural: 'Talents' },
};

export const TERMS = {
  film: 'Film',
  films: 'Films',
  series: 'Series',
  talent: 'Talent',
  talents: 'Talents',
  filmDetails: 'Film Details',
  seriesDetails: 'Series Details',
  talentDetails: 'Talent Details',
  filmRecommendations: 'Film Recommendations',
  seriesRecommendations: 'Series Recommendations',
  similarFilms: 'Similar Films',
  similarSeries: 'Similar Series',
  topRatedFilms: 'Top Rated Films',
  popularFilms: 'Popular Films',
  popularSeries: 'Popular Series',
  trendingFilms: 'Trending Films',
  trendingSeries: 'Trending Series',
  upcomingFilms: 'Upcoming Films',
  filmsWatched: 'Films Watched',
  seriesWatched: 'Series Watched',
  filmWatchlist: 'Film Watchlist',
  seriesWatchlist: 'Series Watchlist',
  filmFavourites: 'Film Favourites',
  seriesFavourites: 'Series Favourites',
  favouriteTalents: 'Favourite Talents',
  filmDiary: 'Film Diary',
} as const;

export const normalizeMediaType = (type: unknown): MediaType => {
  if (type === 'tv' || type === 'series') return 'tv';
  if (type === 'person' || type === 'talent') return 'person';
  return 'movie';
};

export const mediaLabel = (type: unknown, plural = false): string => {
  const key = normalizeMediaType(type);
  return plural ? MEDIA_LABELS[key].plural : MEDIA_LABELS[key].singular;
};

export const mediaCountLabel = (type: unknown, count: number): string => {
  const key = normalizeMediaType(type);
  if (key === 'tv') return `${count} Series`;
  return `${count} ${count === 1 ? MEDIA_LABELS[key].singular : MEDIA_LABELS[key].plural}`;
};

export const mediaSectionLabel = (type: unknown): string => mediaLabel(type, true);

export const mediaActionLabel = (type: unknown): string => {
  const key = normalizeMediaType(type);
  if (key === 'tv') return 'Series';
  return MEDIA_LABELS[key].singular;
};
