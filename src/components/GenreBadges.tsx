import React from 'react';
import {
  Swords, Compass, Palette, Smile, Fingerprint, BookOpen, Drama, Users, Wand2,
  Landmark, Ghost, Music, Search, Heart, Rocket, Tv, Eye, Shield, Tent, Baby,
  Newspaper, Video, Mic, Droplet,
} from 'lucide-react';
import { HiFilm } from 'react-icons/hi2';

const GENRE_ICONS: Record<string, React.ElementType> = {
  Action: Swords,
  'Action & Adventure': Swords,
  Adventure: Compass,
  Animation: Palette,
  Comedy: Smile,
  Crime: Fingerprint,
  Documentary: BookOpen,
  Drama: Drama,
  Family: Users,
  Fantasy: Wand2,
  History: Landmark,
  Horror: Ghost,
  Kids: Baby,
  Music: Music,
  Mystery: Search,
  News: Newspaper,
  Reality: Video,
  Romance: Heart,
  'Science Fiction': Rocket,
  'Sci-Fi & Fantasy': Rocket,
  'Sci-Fi': Rocket,
  Soap: Droplet,
  Talk: Mic,
  Thriller: Eye,
  'TV Movie': Tv,
  War: Shield,
  'War & Politics': Shield,
  Western: Tent,
};

type GenreBadgesProps = {
  genres: { id?: number; name: string }[];
  className?: string;
};

const GenreBadges = ({ genres, className = '' }: GenreBadgesProps) => {
  if (!genres?.length) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {genres.map((genre) => {
        const Icon = GENRE_ICONS[genre.name] ?? HiFilm;
        return (
          <span
            key={`${genre.id ?? genre.name}-${genre.name}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]"
          >
            <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            {genre.name}
          </span>
        );
      })}
    </div>
  );
};

export default GenreBadges;
