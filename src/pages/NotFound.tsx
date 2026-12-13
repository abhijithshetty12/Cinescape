import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Compass, Home, Search, Ticket } from 'lucide-react';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const SPRING_SNAPPY = { type: 'spring', stiffness: 420, damping: 30, mass: 0.8 } as const;

const ROWS = ['A', 'B', 'C', 'D', 'E', 'F'];
const COLS = 11;
const MISSING_ROW = 3;
const MISSING_COL = 6;
const AISLE_INDEX = 5;

const DIM_SEATS = new Set([
  '0-0', '0-1', '0-9', '0-10',
  '1-0', '1-10',
  '4-0', '4-10',
  '5-0', '5-1', '5-9', '5-10',
]);

const NotFound: React.FC = () => {
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const [activeSeat, setActiveSeat] = useState<string | null>(null);

  useEffect(() => {
    document.title = '404 · Seat Not Found · CineScape';
  }, []);

  const missingCode = `${ROWS[MISSING_ROW]}${MISSING_COL + 1}`;
  const activeSeatLabel = activeSeat
    ? `Seat ${ROWS[Number(activeSeat.split('-')[0])]}${Number(activeSeat.split('-')[1]) + 1}`
    : `${missingCode} Unlisted`;

  return (
    <main
      className="relative flex h-[100dvh] min-h-[100dvh] max-h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#07080b] px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] text-white selection:bg-rose-500/30 sm:px-6"
      style={{
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif",
      }}
    >
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(60% 42% at 50% 18%, rgba(244,63,94,0.13) 0%, transparent 68%), radial-gradient(50% 40% at 18% 82%, rgba(99,102,241,0.08) 0%, transparent 65%), radial-gradient(50% 40% at 84% 78%, rgba(245,158,11,0.07) 0%, transparent 65%)',
          }}
        />
      </div>

      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.42, ease: EASE_OUT }}
        className="relative z-10 w-full max-w-[520px] overflow-hidden rounded-[28px] bg-[#0d0f15]/78 px-4 py-5 text-center shadow-[0_32px_90px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.09)] backdrop-blur-3xl backdrop-saturate-[1.65] sm:rounded-[34px] sm:px-8 sm:py-7 lg:px-9 lg:py-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
        />

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.04, duration: 0.32, ease: EASE_OUT }}
          className="mb-3.5 inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.08)] sm:mb-5 sm:px-3.5 sm:py-1.5 sm:text-[11px]"
        >
          <Ticket className="h-3 w-3 text-rose-400 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
          <span>Error 404 · Seat {missingCode}</span>
        </motion.div>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.08, duration: 0.4, ease: EASE_OUT }}
          className="mx-auto mb-4 w-full max-w-[300px] rounded-[20px] bg-black/45 px-3.5 pb-3.5 pt-3 shadow-[inset_0_1px_2px_rgba(0,0,0,0.65),0_0_0_1px_rgba(255,255,255,0.07)] sm:mb-6 sm:max-w-[360px] sm:rounded-[24px] sm:px-5 sm:pb-4.5 sm:pt-4"
        >
          <div className="mb-2.5 flex flex-col items-center sm:mb-3.5">
            <div className="h-[2.5px] w-28 rounded-full bg-gradient-to-r from-transparent via-white/45 to-transparent shadow-[0_4px_16px_rgba(255,255,255,0.35)] sm:h-[3px] sm:w-40" />
            <span className="mt-1 text-[8px] font-semibold uppercase tracking-[0.28em] text-zinc-500 sm:text-[9px]">
              Screen
            </span>
          </div>

          <div
            role="img"
            aria-label={`Theater seating chart highlighting missing seat ${missingCode}`}
            className="mx-auto flex flex-col items-center gap-1 sm:gap-1.5"
          >
            {ROWS.map((rowLabel, rIdx) => (
              <div key={rowLabel} className="flex items-center justify-center gap-1 sm:gap-1.5">
                {Array.from({ length: COLS }).map((_, cIdx) => {
                  const seatKey = `${rIdx}-${cIdx}`;
                  const seatCode = `${rowLabel}${cIdx + 1}`;
                  const isMissing = rIdx === MISSING_ROW && cIdx === MISSING_COL;
                  const isDim = DIM_SEATS.has(seatKey);
                  const isActive = activeSeat === seatKey;

                  return (
                    <React.Fragment key={seatKey}>
                      {cIdx === AISLE_INDEX && <span className="w-1.5 sm:w-2.5" aria-hidden="true" />}
                      <motion.button
                        type="button"
                        tabIndex={-1}
                        aria-label={isMissing ? `Missing seat ${seatCode}` : `Seat ${seatCode}`}
                        onMouseEnter={() => setActiveSeat(seatKey)}
                        onMouseLeave={() => setActiveSeat(null)}
                        onClick={() => setActiveSeat(isActive ? null : seatKey)}
                        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.7 }}
                        animate={{
                          opacity: 1,
                          scale: isMissing ? 1.12 : isActive ? 1.18 : 1,
                        }}
                        transition={{
                          delay: prefersReducedMotion ? 0 : 0.1 + (rIdx * COLS + cIdx) * 0.003,
                          ...SPRING_SNAPPY,
                        }}
                        className={`relative h-[11px] w-[11px] rounded-[3.5px] transition-colors duration-150 focus:outline-none sm:h-3.5 sm:w-3.5 sm:rounded-[5px] ${
                          isMissing
                            ? 'bg-gradient-to-b from-rose-400 to-rose-600 shadow-[0_0_14px_rgba(244,63,94,0.75),inset_0_1px_0_rgba(255,255,255,0.55)] ring-1 ring-rose-300/60'
                            : isDim
                              ? 'bg-white/[0.04] ring-1 ring-white/[0.04] hover:bg-white/[0.15]'
                              : 'bg-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] ring-1 ring-white/[0.08] hover:bg-white/[0.24]'
                        }`}
                      >
                        {isMissing && !prefersReducedMotion && (
                          <motion.span
                            aria-hidden="true"
                            animate={{ opacity: [0.35, 0.8, 0.35], scale: [1, 1.45, 1] }}
                            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                            className="pointer-events-none absolute -inset-1 rounded-[6px] bg-rose-500/35 blur-[3px]"
                          />
                        )}
                      </motion.button>
                    </React.Fragment>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex items-center justify-center gap-3.5 text-[10px] font-medium text-zinc-400 sm:mt-3.5 sm:gap-4 sm:text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[3px] bg-white/[0.14] ring-1 ring-white/10" />
              Available
            </span>
            <span className="inline-flex items-center gap-1.5 text-rose-300">
              <span className="h-2 w-2 rounded-[3px] bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.7)]" />
              {activeSeatLabel}
            </span>
          </div>
        </motion.div>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16, duration: 0.35, ease: EASE_OUT }}
        >
          <h1 className="text-balance text-xl font-bold tracking-tight text-white sm:text-[28px] sm:leading-tight">
            This seat doesn’t exist.
          </h1>
          <p className="mx-auto mt-1.5 max-w-[38ch] text-pretty text-xs leading-relaxed text-zinc-400 sm:mt-2 sm:text-sm">
            Looks like you picked a seat not in this theater.{' '}
            <span
              title={location.pathname}
              className="inline-block max-w-[190px] truncate rounded-md bg-white/[0.06] px-1.5 py-0.5 align-bottom font-mono text-[11px] text-zinc-200 ring-1 ring-white/10 sm:max-w-[260px] sm:text-xs"
            >
              {location.pathname}
            </span>{' '}
            was not found.
          </p>
        </motion.div>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.22, duration: 0.35, ease: EASE_OUT }}
          className="mt-4 grid grid-cols-2 gap-2 sm:mt-6 sm:inline-flex sm:justify-center sm:gap-3"
        >
          <Link
            to="/"
            className="group inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full bg-white px-4 text-xs font-semibold text-zinc-950 shadow-[0_10px_26px_-8px_rgba(255,255,255,0.4),inset_0_1px_0_rgba(255,255,255,0.9)] transition-all duration-150 hover:bg-zinc-100 active:scale-[0.97] sm:min-h-[44px] sm:gap-2 sm:px-6 sm:text-sm"
          >
            <Home
              className="h-3.5 w-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 sm:h-4 sm:w-4"
              aria-hidden="true"
            />
            <span>Back to Home</span>
          </Link>

          <Link
            to="/search"
            className="group inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full bg-white/[0.07] px-4 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-2xl transition-all duration-150 hover:bg-white/[0.13] active:scale-[0.97] sm:min-h-[44px] sm:gap-2 sm:px-6 sm:text-sm"
          >
            <Search
              className="h-3.5 w-3.5 text-zinc-300 transition-transform duration-200 group-hover:scale-110 group-hover:text-white sm:h-4 sm:w-4"
              aria-hidden="true"
            />
            <span>Find a Movie</span>
          </Link>
        </motion.div>

        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.28, duration: 0.3 }}
          className="mt-2.5 sm:mt-4"
        >
          <Link
            to="/explore"
            className="group inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-zinc-400 transition-colors duration-150 hover:text-white active:scale-[0.98]"
          >
            <Compass
              className="h-3.5 w-3.5 text-amber-300 transition-transform duration-300 group-hover:rotate-45"
              aria-hidden="true"
            />
            <span>Browse full catalogue</span>
          </Link>
        </motion.div>
      </motion.section>
    </main>
  );
};

export default NotFound;