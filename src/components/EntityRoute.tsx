import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { readIdSegment, readNameSlug } from '../utils/routes.ts';
import { resolveMovieId, resolveTalentId, resolveTvId } from '../services/tmdb.ts';
import { findMemberUidByName, findSharedListByName } from '../services/socialService.ts';

type Resolution<T> = { key: string; value: T | null; failed: boolean };

/**
 * Resolve an async lookup while `key` stays unchanged. The returned value is
 * null until the lookup for the current key settles.
 */
function useResolved<T>(key: string, load: () => Promise<T | null>): Resolution<T> {
  const [state, setState] = useState<Resolution<T>>({ key: '', value: null, failed: false });

  useEffect(() => {
    let active = true;
    setState({ key, value: null, failed: false });
    load()
      .then((value) => {
        if (active) setState({ key, value, failed: value === null });
      })
      .catch(() => {
        if (active) setState({ key, value: null, failed: true });
      });
    return () => { active = false; };
    // `load` is rebuilt every render; the key captures what actually changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state.key === key ? state : { key, value: null, failed: false };
}

const Centered = ({ children }: { children: React.ReactNode }) => (
  <main className="flex min-h-screen items-center justify-center bg-black px-6 text-center text-sm text-zinc-400">
    {children}
  </main>
);

const Spinner = () => (
  <div
    role="status"
    aria-label="Loading"
    className="h-8 w-8 animate-spin rounded-full border-4 border-white/20 border-t-white"
  />
);

const Unavailable = ({ label }: { label: string }) => (
  <Centered>
    <div>
      <p className="text-base font-semibold text-white">We couldn&rsquo;t find that {label}.</p>
      <Link to="/home" className="mt-4 inline-flex rounded-xl border border-white/10 px-4 py-2 text-xs font-bold text-zinc-200">
        Back to home
      </Link>
    </div>
  </Centered>
);

type MediaKind = 'movie' | 'tv' | 'talent';

const mediaLabel: Record<MediaKind, string> = { movie: 'film', tv: 'show', talent: 'person' };

export const MediaEntityRoute = ({
  kind,
  children,
}: {
  kind: MediaKind;
  children: (id: string) => React.ReactNode;
}) => {
  const { id: segment = '' } = useParams();
  const directId = readIdSegment(segment);
  const slug = readNameSlug(segment);
  const { value, failed } = useResolved<string>(`${kind}:${segment}`, () => {
    if (directId) return Promise.resolve(directId);
    const resolve = kind === 'movie' ? resolveMovieId : kind === 'tv' ? resolveTvId : resolveTalentId;
    return resolve(slug).then((id) => (id ? String(id) : null));
  });

  if (failed) return <Unavailable label={mediaLabel[kind]} />;
  if (!value) return <Centered><Spinner /></Centered>;
  return <>{children(value)}</>;
};

export const MemberEntityRoute = ({
  children,
}: {
  children: (uid: string) => React.ReactNode;
}) => {
  const { uid: segment = '' } = useParams();
  const { value, failed } = useResolved<string>(`member:${segment}`, () => findMemberUidByName(segment));

  if (failed) return <Unavailable label="member" />;
  if (!value) return <Centered><Spinner /></Centered>;
  return <>{children(value)}</>;
};

export const SharedListEntityRoute = ({
  children,
}: {
  children: (ids: { ownerUid: string; folderId: string }) => React.ReactNode;
}) => {
  const { ownerUid: ownerSegment = '', folderId: listSegment = '' } = useParams();
  const { value, failed } = useResolved<{ ownerUid: string; folderId: string }>(
    `list:${ownerSegment}/${listSegment}`,
    () => findSharedListByName(ownerSegment, listSegment)
  );

  if (failed) return <Unavailable label="list" />;
  if (!value) return <Centered><Spinner /></Centered>;
  return <>{children(value)}</>;
};
