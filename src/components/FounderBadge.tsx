import React from 'react';
import { SealCheckIcon } from '@phosphor-icons/react';
import { FOUNDER_ROLE, FOUNDER_VERIFIED_LABEL } from '../config/founder.ts';

type FounderBadgeProps = {
  size?: 'sm' | 'md' | 'lg';
  showRole?: boolean;
  className?: string;
};

const pillClass: Record<NonNullable<FounderBadgeProps['size']>, string> = {
  sm: 'gap-1.5 px-2.5 py-[3px] text-[10px] tracking-[0.11em]',
  md: 'gap-1.5 px-3 py-1 text-[11px] tracking-[0.12em]',
  lg: 'gap-2 px-3.5 py-1.5 text-xs tracking-[0.12em]',
};

const iconClass: Record<NonNullable<FounderBadgeProps['size']>, string> = {
  sm: 'h-3 w-3',
  md: 'h-3.5 w-3.5',
  lg: 'h-4 w-4',
};

const roleClass: Record<NonNullable<FounderBadgeProps['size']>, string> = {
  sm: 'text-[10px]',
  md: 'text-[11px]',
  lg: 'text-xs',
};

const FounderBadge: React.FC<FounderBadgeProps> = ({ size = 'md', showRole = false, className = '' }) => (
  <span className={`inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 ${className}`}>
    <span
      className={`founder-badge group relative inline-flex shrink-0 items-center overflow-hidden rounded-full border border-white/15 bg-gradient-to-b from-white/[0.09] via-[#09090d] to-black font-sans font-semibold uppercase text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] backdrop-blur-md transition duration-300 hover:border-white/30 ${pillClass[size]}`}
      title={`${FOUNDER_ROLE} of Cinescape`}
    >
      <span className="pointer-events-none absolute inset-x-2 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent" />
      <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/15 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
      <span className="relative leading-none">Founder</span>
      <SealCheckIcon
        className={`${iconClass[size]} founder-verify relative shrink-0 text-amber-300`}
        weight="fill"
        aria-hidden="true"
      />
      <span className="sr-only">{FOUNDER_VERIFIED_LABEL}</span>
    </span>
    {showRole && (
      <span className={`founder-role font-medium tracking-wide text-zinc-500 ${roleClass[size]}`}>
        {FOUNDER_ROLE}
      </span>
    )}
  </span>
);

export default FounderBadge;