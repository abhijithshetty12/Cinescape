export const FOUNDER_UID = 'hTZHmNaQ6uPY17l45jhkE70rlpq1';

export const FOUNDER_ROLE = 'Founder & Creator';

export const FOUNDER_VERIFIED_LABEL = 'Verified creator of Cinescape';

export const FOUNDER_INTRO = [
  'Founder & Creator of Cinescape.',
  'A cinephile at heart, building a space where stories, cinema and people come together.',
  'Exploring films beyond borders, discovering hidden gems and celebrating the art of storytelling.',
  'Built Cinescape for the love of cinema. 🎬',
];

export const isFounderUid = (uid: unknown): boolean => String(uid ?? '') === FOUNDER_UID;

export type FounderPickTitle = {
  id: string;
  mediaType: 'movie' | 'tv';
  name: string;
  posterPath?: string;
  year?: string;
};

export type FounderPickCollection = {
  id: string;
  title: string;
  tagline: string;
  description: string;
  featured?: boolean;
  titles: FounderPickTitle[];
};

export const FOUNDER_PICKS: FounderPickCollection[] = [
  {
    id: 'all-time',
    title: 'All-Time Favourites',
    tagline: 'The ones I return to.',
    description: 'Five films that shaped how I see cinema. Each one rewards a second viewing.',
    featured: true,
    titles: [
      { id: '843', mediaType: 'movie', name: 'In the Mood for Love' },
      { id: '62', mediaType: 'movie', name: '2001: A Space Odyssey' },
      { id: '1018', mediaType: 'movie', name: 'Mulholland Drive' },
      { id: '129', mediaType: 'movie', name: 'Spirited Away' },
      { id: '238', mediaType: 'movie', name: 'The Godfather' },
    ],
  },
  {
    id: 'underrated',
    title: 'Underrated Masterpieces',
    tagline: 'Quiet films that deserve more eyes.',
    description: 'Films with small audiences and enormous hearts. Start here if you want something new.',
    titles: [
      { id: '11104', mediaType: 'movie', name: 'Chungking Express' },
      { id: '10494', mediaType: 'movie', name: 'Perfect Blue' },
      { id: '290098', mediaType: 'movie', name: 'The Handmaiden' },
      { id: '46738', mediaType: 'movie', name: 'Incendies' },
      { id: '60243', mediaType: 'movie', name: 'A Separation' },
    ],
  },
  {
    id: 'psychological',
    title: 'Best Psychological Thrillers',
    tagline: 'Films that get under the skin.',
    description: 'Mystery, obsession and unreliable minds. Watch these with the lights low.',
    titles: [
      { id: '807', mediaType: 'movie', name: 'Se7en' },
      { id: '670', mediaType: 'movie', name: 'Oldboy' },
      { id: '44214', mediaType: 'movie', name: 'Black Swan' },
      { id: '77', mediaType: 'movie', name: 'Memento' },
      { id: '210577', mediaType: 'movie', name: 'Gone Girl' },
    ],
  },
  {
    id: 'perspective',
    title: 'Films That Changed My Perspective',
    tagline: 'Stories that moved the frame.',
    description: 'These films changed the questions I ask about life, time and other people.',
    titles: [
      { id: '8967', mediaType: 'movie', name: 'The Tree of Life' },
      { id: '329865', mediaType: 'movie', name: 'Arrival' },
      { id: '335984', mediaType: 'movie', name: 'Blade Runner 2049' },
      { id: '3782', mediaType: 'movie', name: 'Ikiru' },
      { id: '582', mediaType: 'movie', name: 'The Lives of Others' },
    ],
  },
  {
    id: 'world',
    title: 'Must-Watch World Cinema',
    tagline: 'Cinema without borders.',
    description: 'A short tour of voices from Korea, Brazil, France, Japan and Italy.',
    titles: [
      { id: '496243', mediaType: 'movie', name: 'Parasite' },
      { id: '598', mediaType: 'movie', name: 'City of God' },
      { id: '194', mediaType: 'movie', name: 'Amélie' },
      { id: '531428', mediaType: 'movie', name: 'Portrait of a Lady on Fire' },
      { id: '11216', mediaType: 'movie', name: 'Cinema Paradiso' },
    ],
  },
  {
    id: 'series',
    title: 'Series Worth Your Time',
    tagline: 'Long stories, fully lived.',
    description: 'Television I recommend without a pause. Give each one its first three episodes.',
    titles: [
      { id: '66645', mediaType: 'tv', name: 'The Leftovers' },
      { id: '70523', mediaType: 'tv', name: 'Dark' },
      { id: '95396', mediaType: 'tv', name: 'Severance' },
      { id: '1920', mediaType: 'tv', name: 'Twin Peaks' },
      { id: '67070', mediaType: 'tv', name: 'Fleabag' },
      { id: '62560', mediaType: 'tv', name: 'Mr. Robot' },
    ],
  },
];

export const CINESCAPE_RELEASE = {
  version: 'v0.11.0',
  title: "What's New at Cinescape",
  items: [
    'A calmer, cleaner design across the app.',
    'Talent favourites now live in search.',
    'Faster profile pages on mobile.',
  ],
};
