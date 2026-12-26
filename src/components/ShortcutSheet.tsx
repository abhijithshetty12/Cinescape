import React, { useEffect, useState } from 'react';
import { Command, CornerDownLeft, X } from 'lucide-react';

type Shortcut = {
  keys: string[];
  label: string;
  detail?: string;
};

const GROUPS: { title: string; items: Shortcut[] }[] = [
  {
    title: 'Search',
    items: [
      { keys: ['⌘', 'K'], label: 'Open command menu', detail: 'Ctrl + K on Windows' },
      { keys: ['?'], label: 'Show this shortcut sheet' },
      { keys: ['/'], label: 'Open quick search anywhere' },
    ],
  },
  {
    title: 'Go to',
    items: [
      { keys: ['G', 'H'], label: 'Home' },
      { keys: ['G', 'W'], label: 'Watchlist' },
      { keys: ['G', 'M'], label: 'My List' },
      { keys: ['G', 'D'], label: 'Film Diary' },
      { keys: ['G', 'F'], label: 'Franchises' },
      { keys: ['G', 'C'], label: 'Community' },
      { keys: ['G', 'V'], label: 'Watch History' },
      { keys: ['G', 'R'], label: 'Reviews' },
      { keys: ['G', 'A'], label: 'Activity' },
      { keys: ['G', 'S'], label: 'Search page' },
    ],
  },
  {
    title: 'Move around',
    items: [
      { keys: ['↑', '↓'], label: 'Move between results' },
      { keys: ['↵'], label: 'Open the selected result' },
      { keys: ['Esc'], label: 'Close menus and dialogs' },
    ],
  },
  {
    title: 'Lists',
    items: [{ keys: ['Alt', 'P'], label: 'New list on the My List page' }],
  },
  {
    title: 'Assistant',
    items: [{ keys: ['Alt', 'A'], label: 'Open Cinema Assistant' }],
  },
];

const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-white/15 bg-white/[0.07] px-1.5 text-[11px] font-bold text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
    {children}
  </kbd>
);

export const ShortcutHint: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [canHover, setCanHover] = useState(true);

  useEffect(() => {
    setCanHover(window.matchMedia('(hover: hover) and (pointer: fine)').matches);
    try {
      setDismissed(window.localStorage.getItem('cinescape:shortcut-hint') === 'hidden');
    } catch {
      setDismissed(false);
    }
  }, []);

  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      if (!element) return false;
      const tag = element.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (event.key === '?' && !isTyping(event.target)) {
        event.preventDefault();
        setOpen(true);
      }
    };

    const onOpen = () => setOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('cinescape:shortcuts', onOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('cinescape:shortcuts', onOpen);
    };
  }, []);

  const hideHint = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem('cinescape:shortcut-hint', 'hidden');
    } catch {
    }
  };

  return (
    <>
      {!open && !dismissed && canHover && (
        <div className="fixed bottom-4 right-4 z-[70] flex items-center">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex items-center gap-2 rounded-full border border-white/12 bg-black/70 py-1.5 pl-3 pr-2 text-[11px] font-semibold text-zinc-300 shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl transition hover:border-white/25 hover:text-white"
            aria-label="Show keyboard shortcuts"
          >
            <span>Press</span>
            <kbd className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white">?</kbd>
            <span>for shortcuts</span>
            <span
              role="button"
              tabIndex={-1}
              onClick={(event) => {
                event.stopPropagation();
                hideHint();
              }}
              className="ml-1 flex h-5 w-5 items-center justify-center rounded-full text-zinc-500 hover:bg-white/10 hover:text-white"
              aria-hidden="true"
            >
              <X className="h-3 w-3" />
            </span>
          </button>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
          <button type="button" aria-label="Close shortcuts" onClick={() => setOpen(false)} className="absolute inset-0 bg-black/65 backdrop-blur-sm" />
          <div className="relative m-0 w-full max-w-lg rounded-t-3xl border border-white/10 bg-[#0b0b0d] p-5 shadow-[0_-20px_60px_rgba(0,0,0,0.6)] sm:m-4 sm:rounded-3xl sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-[9px] font-black uppercase tracking-[.2em] text-zinc-500">Cinescape</p>
                <h2 className="mt-1 flex items-center gap-2 text-lg font-black text-white"><Command className="h-4 w-4 text-red-400" />Keyboard shortcuts</h2>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1 sm:max-h-[65vh]">
              {GROUPS.map((group) => (
                <div key={group.title}>
                  <p className="mb-2 text-[9px] font-black uppercase tracking-[.18em] text-zinc-600">{group.title}</p>
                  <ul className="space-y-1">
                    {group.items.map((item) => (
                      <li key={item.label} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2 transition hover:bg-white/[0.04]">
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold text-zinc-200">{item.label}</span>
                          {item.detail && <span className="mt-0.5 block text-[10px] text-zinc-500">{item.detail}</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {item.keys.map((key) => <Kbd key={key}>{key}</Kbd>)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <p className="mt-4 flex items-center gap-2 border-t border-white/[0.07] pt-3 text-[10px] text-zinc-500">
              <CornerDownLeft className="h-3 w-3" />Press Esc to close. Open this sheet anywhere with ?
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export default ShortcutHint;
