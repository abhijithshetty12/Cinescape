import React, { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { HiInformationCircle, HiXMark } from 'react-icons/hi2';

export const MediaInfoSheet = ({
  open,
  onClose,
  eyebrow,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow: string;
  title: string;
  children: ReactNode;
}) => {
  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[10045] flex items-end justify-center sm:items-center sm:p-6">
      <motion.button
        type="button"
        aria-label={`Close ${eyebrow}`}
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.25 }}
        className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-2xl"
      />
      <motion.div
        initial={{ opacity: 0, y: 56, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 34, mass: 0.9 }}
        role="dialog"
        aria-modal="true"
        aria-label={eyebrow}
        className="relative z-10 flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[32px] border border-white/[0.12] bg-zinc-950/75 shadow-[0_30px_90px_rgba(0,0,0,0.75)] backdrop-blur-3xl sm:max-h-[86dvh] sm:rounded-[32px]"
      >
        <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="pointer-events-none absolute -top-24 left-1/2 h-40 w-[70%] -translate-x-1/2 rounded-full bg-white/[0.07] blur-3xl" />
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-white/20 sm:hidden" />
        <div className="relative flex items-center gap-3.5 px-5 pb-4 pt-3 sm:px-6 sm:pb-5 sm:pt-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/[0.12] bg-gradient-to-br from-white/[0.16] to-white/[0.04] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]">
            <HiInformationCircle className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500">{eyebrow}</p>
            <h2 className="mt-0.5 truncate text-lg font-black tracking-tight text-white">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-zinc-300 transition-all duration-200 hover:rotate-90 hover:bg-white/[0.12] hover:text-white active:scale-90"
          >
            <HiXMark className="h-4 w-4" />
          </button>
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
          {children}
        </div>
      </motion.div>
    </div>,
    document.body,
  );
};

export const MediaInfoSection = ({
  title,
  delay = 0,
  children,
}: {
  title: string;
  delay?: number;
  children: ReactNode;
}) => (
  <motion.section
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}
    className="mt-5 first:mt-1"
  >
    <p className="mb-2 px-1 text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500">{title}</p>
    <div className="divide-y divide-white/[0.06] overflow-hidden rounded-[22px] border border-white/[0.08] bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_30px_rgba(0,0,0,0.25)] backdrop-blur-xl">
      {children}
    </div>
  </motion.section>
);

export const MediaInfoRow = ({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) => (
  <div className="flex items-center gap-3 px-4 py-3.5 transition-colors duration-200 hover:bg-white/[0.03]">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.05] text-zinc-300">
      {icon}
    </span>
    <div className="min-w-0 flex-1">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">{label}</p>
      <div className="mt-0.5 break-words text-sm font-bold text-zinc-100">{children}</div>
    </div>
  </div>
);

export const MediaInfoBlock = ({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) => (
  <div className="px-4 py-3.5 transition-colors duration-200 hover:bg-white/[0.03]">
    <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-zinc-500">
      <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.05] text-zinc-300">{icon}</span>
      {label}
    </div>
    <div className="mt-3 flex flex-wrap gap-2">{children}</div>
  </div>
);

export const MediaInfoChip = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-all duration-200 hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.09] hover:text-white">
    {children}
  </span>
);

export default MediaInfoSheet;
