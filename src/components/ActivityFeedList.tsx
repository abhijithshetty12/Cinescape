import React from 'react';
import { Link } from 'react-router-dom';
import FounderBadge from './FounderBadge.tsx';
import { isFounderUid } from '../config/founder.ts';
import { SocialActivity } from '../services/socialService.ts';

const timestamp = (value: unknown) => {
  if (value instanceof Date) return value.getTime();
  if (typeof (value as { toMillis?: unknown })?.toMillis === 'function') return (value as { toMillis: () => number }).toMillis();
  if (typeof (value as { toDate?: unknown })?.toDate === 'function') return (value as { toDate: () => Date }).toDate().getTime();
  return 0;
};

export const feedTime = (value: unknown) => {
  const time = timestamp(value);
  if (!time) return '';
  const elapsed = Math.max(0, Date.now() - time);
  if (elapsed < 3600000) return Math.max(1, Math.floor(elapsed / 60000)) + 'm';
  if (elapsed < 86400000) return Math.floor(elapsed / 3600000) + 'h';
  const days = Math.floor(elapsed / 86400000);
  if (days < 7) return days === 1 ? '1 day' : days + ' days';
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const posterSrc = (path?: string) => {
  if (!path) return '';
  if (/^(https?:|data:)/i.test(path)) return path;
  return 'https://image.tmdb.org/t/p/w185' + (path.startsWith('/') ? path : '/' + path);
};

const eventTarget = (event: SocialActivity) => {
  if (event.talentId) return '/talent/' + event.talentId;
  if (event.type === 'list_shared' && event.folderId) return '/shared-list/' + event.actorUid + '/' + event.folderId;
  return '/' + (event.mediaType === 'tv' ? 'tv' : 'movie') + '/' + event.movieId;
};

const eventLabel = (event: SocialActivity) => {
  if (event.type === 'title_watched') return 'Watched';
  if (event.type === 'rating_added') return 'Rated ' + (event.rating ?? 0) + ' ★';
  if (event.type === 'review_written') return 'Reviewed';
  if (event.type === 'title_favorited') return 'Favourited';
  if (event.type === 'list_shared') return 'Shared a collection';
  return 'Added to a shared list';
};

const eventIcon = (type: SocialActivity['type']) => {
  if (type === 'list_shared') return 'fa-list';
  if (type === 'rating_added') return 'fa-star';
  if (type === 'review_written') return 'fa-pen';
  if (type === 'title_favorited') return 'fa-heart';
  if (type === 'title_watched') return 'fa-eye';
  return 'fa-plus';
};

const ActivityFeedList: React.FC<{ events: SocialActivity[]; showActor?: boolean }> = ({ events, showActor = true }) => (
  <ol className="overflow-hidden rounded-[26px] border border-white/[0.08] bg-white/[0.035] shadow-[0_28px_70px_-32px_rgba(0,0,0,0.95)] backdrop-blur-2xl">
    {events.map((event) => {
      const poster = posterSrc(event.posterPath);
      const target = eventTarget(event);
      const time = feedTime(event.createdAt);
      return <li key={event.id} className="border-b border-white/[0.06] last:border-b-0">
        <div className="flex items-start gap-3.5 px-4 py-4 sm:px-5">
          <Link to={target} tabIndex={-1} aria-hidden="true" className="block h-16 w-11 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-900 transition-opacity hover:opacity-85 focus-ring">
            {poster
              ? <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover" />
              : <span className="flex h-full w-full items-center justify-center text-zinc-500"><i className={`fa-solid ${eventIcon(event.type)} text-sm`} aria-hidden="true" /></span>}
          </Link>
          <div className="min-w-0 flex-1">
            <Link to={target} className="block text-[15px] font-semibold leading-snug text-white transition-colors hover:text-zinc-200 focus-ring">
              <span className="line-clamp-2">{event.title}</span>
            </Link>
            {showActor && <p className="mt-0.5 flex items-center gap-1 text-[13px] text-zinc-400">
              <Link to={'/members/' + event.actorUid} className="truncate font-medium text-zinc-300 hover:text-white focus-ring">{event.actorName || 'Cinescape Member'}</Link>
              {isFounderUid(event.actorUid) && <FounderBadge size="sm" className="shrink-0" />}
            </p>}
            {event.review && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-zinc-400">“{event.review}”</p>}
            <p className="mt-1 text-[13px] text-zinc-500">{eventLabel(event)}{time && <> · {time}</>}</p>
          </div>
        </div>
      </li>;
    })}
  </ol>
);

export default ActivityFeedList;
