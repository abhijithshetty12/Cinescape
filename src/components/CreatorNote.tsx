import React, { useEffect, useState } from 'react';
import { HiXMark } from 'react-icons/hi2';
import { Note1 } from 'iconsax-react';
import { CircleNotchIcon, NotePencilIcon, RocketLaunchIcon } from '@phosphor-icons/react';
import FounderBadge from './FounderBadge.tsx';
import BatIcon from './BatIcon.tsx';
import {
  defaultFounderContent,
  saveFounderContent,
  subscribeFounderContent,
  type FounderContent,
} from '../services/founderPicksService.ts';

type CreatorNoteProps = {
  className?: string;
  editable?: boolean;
};

const CreatorNote: React.FC<CreatorNoteProps> = ({ className = '', editable = false }) => {
  const [content, setContent] = useState<FounderContent>(defaultFounderContent);
  const [draft, setDraft] = useState<FounderContent>(defaultFounderContent);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const unsubscribe = subscribeFounderContent(setContent, () => setContent(defaultFounderContent()));
    return () => unsubscribe();
  }, []);

  const openEditor = () => {
    setDraft({
      note: [...content.note],
      releaseVersion: content.releaseVersion,
      releaseTitle: content.releaseTitle,
      releaseItems: [...content.releaseItems],
    });
    setEditing(true);
    setMessage('');
  };

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      await saveFounderContent(draft);
      setContent(draft);
      setEditing(false);
    } catch {
      setMessage('Could not save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)] ${className}`}>
      <section
        aria-labelledby="creator-note-title"
        className="founder-note rounded-3xl p-5 sm:p-6"
      >
        <BatIcon className="pointer-events-none absolute -right-8 -top-6 -z-10 h-20 w-44 text-black/60 sm:h-[94px] sm:w-52" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <p className="founder-eyebrow">
            <Note1 size={13} variant="Bold" color="currentColor" aria-hidden="true" />
            Creator&rsquo;s Note
          </p>
          <div className="flex items-center gap-2">
            <FounderBadge size="sm" showRole />
            {editable && (
              <button
                type="button"
                onClick={editing ? () => setEditing(false) : openEditor}
                className="press-sm focus-ring inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition duration-200 hover:border-white/20 hover:bg-white/[0.07]"
              >
                {editing ? <HiXMark className="h-3 w-3" aria-hidden="true" /> : <NotePencilIcon className="h-3 w-3" weight="bold" aria-hidden="true" />}
                {editing ? 'Close' : 'Edit note'}
              </button>
            )}
          </div>
        </div>

        {editing ? (
          <div className="founder-reveal mt-3 space-y-3">
            <label htmlFor="creator-note-input" className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Note lines
            </label>
            <textarea
              id="creator-note-input"
              rows={6}
              value={draft.note.join('\n')}
              onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value.split('\n') }))}
              placeholder="One line per paragraph"
              className="focus-ring w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-base leading-relaxed text-white transition duration-200 placeholder:text-zinc-500 focus:border-white/25 sm:text-xs"
            />
            <div className="grid gap-2 sm:grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)]">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Release version
                <input
                  type="text"
                  value={draft.releaseVersion}
                  onChange={(event) => setDraft((current) => ({ ...current, releaseVersion: event.target.value }))}
                  className="focus-ring mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-base text-white transition duration-200 focus:border-white/25 sm:text-xs"
                />
              </label>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Release title
                <input
                  type="text"
                  value={draft.releaseTitle}
                  onChange={(event) => setDraft((current) => ({ ...current, releaseTitle: event.target.value }))}
                  className="focus-ring mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-base text-white transition duration-200 focus:border-white/25 sm:text-xs"
                />
              </label>
            </div>
            <label htmlFor="creator-release-input" className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Release items
            </label>
            <textarea
              id="creator-release-input"
              rows={4}
              value={draft.releaseItems.join('\n')}
              onChange={(event) => setDraft((current) => ({ ...current, releaseItems: event.target.value.split('\n') }))}
              placeholder="One item per line"
              className="focus-ring w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-base leading-relaxed text-white transition duration-200 placeholder:text-zinc-500 focus:border-white/25 sm:text-xs"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="press-sm focus-ring inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white transition duration-200 hover:bg-red-500 disabled:opacity-60"
              >
                {saving && <CircleNotchIcon className="h-3 w-3 animate-spin" weight="bold" aria-hidden="true" />}
                Save note
              </button>
              {message && <p className="text-[11px] text-red-200/90">{message}</p>}
            </div>
          </div>
        ) : (
          <>
            <h2 id="creator-note-title" className="mt-3 text-base font-extrabold tracking-tight text-white sm:text-lg">
              Why Cinescape exists
            </h2>
            <div className="mt-3 space-y-2 text-[13px] leading-relaxed text-zinc-200 sm:text-sm">
              {content.note.map((line) => <p key={line}>{line}</p>)}
            </div>
            <p className="mt-5 text-[11px] text-zinc-300/80">
              Built and maintained in the open, for people who love cinema.
            </p>
          </>
        )}
      </section>

      <section
        aria-labelledby="cinescape-news-title"
        className="founder-log flex flex-col rounded-3xl p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500">Studio log</p>
          <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300 tabular-nums">
            {content.releaseVersion}
          </span>
        </div>
        <h2 id="cinescape-news-title" className="mt-2 flex items-center gap-2 text-sm font-bold text-white">
          <RocketLaunchIcon className="h-4 w-4 text-red-400" weight="fill" aria-hidden="true" />
          {content.releaseTitle}
        </h2>
        <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-zinc-400">
          {content.releaseItems.map((item) => (
            <li key={item} className="flex gap-2">
              <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-white/25" />
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-auto pt-4 text-[11px] text-zinc-500">More releases are on the way.</p>
      </section>
    </div>
  );
};

export default CreatorNote;
