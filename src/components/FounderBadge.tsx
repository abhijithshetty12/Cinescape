import React from 'react';
import { SealCheckIcon } from '@phosphor-icons/react';
import { FOUNDER_ROLE, FOUNDER_VERIFIED_LABEL } from '../config/founder.ts';

type FounderBadgeProps = {
  size?: 'sm' | 'md' | 'lg';
  showRole?: boolean;
  className?: string;
};

const pillClass: Record<NonNullable<FounderBadgeProps['size']>, string> = {
  sm: 'gap-1 px-1.5 py-[2px] text-[9px] tracking-[0.06em] sm:text-[10px]',
  md: 'gap-1.5 px-2 py-1 text-[10px] tracking-[0.08em]',
  lg: 'gap-1.5 px-2.5 py-1 text-[11px] tracking-[0.08em]',
};

const iconClass: Record<NonNullable<FounderBadgeProps['size']>, string> = {
  sm: 'h-2.5 w-2.5',
  md: 'h-3 w-3',
  lg: 'h-3.5 w-3.5',
};

const FounderBadge: React.FC<FounderBadgeProps> = ({ size = 'md', showRole = false, className = '' }) => (
  <span className={`inline-flex flex-wrap items-center gap-x-2 gap-y-1 ${className}`}>
    <span
      className={`founder-badge shrink-0 font-semibold uppercase ${pillClass[size]}`}
      title={`${FOUNDER_ROLE} of Cinescape`}
    >
      <span className="leading-none">Founder</span>
      <SealCheckIcon className={`${iconClass[size]} founder-verify shrink-0`} weight="fill" aria-hidden="true" />
      <span className="sr-only">{FOUNDER_VERIFIED_LABEL}</span>
    </span>
    {showRole && <span className="founder-role">{FOUNDER_ROLE}</span>}
  </span>
);

export default FounderBadge;