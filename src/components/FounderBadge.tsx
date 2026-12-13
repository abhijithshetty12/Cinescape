import React from 'react';
import { SealCheckIcon } from '@phosphor-icons/react';
import { FOUNDER_ROLE, FOUNDER_VERIFIED_LABEL } from '../config/founder.ts';

type FounderBadgeProps = {
  size?: 'sm' | 'md' | 'lg';
  showRole?: boolean;
  className?: string;
};

const sealClass: Record<NonNullable<FounderBadgeProps['size']>, string> = {
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-5 w-5',
};

const textClass: Record<NonNullable<FounderBadgeProps['size']>, string> = {
  sm: 'text-[10px]',
  md: 'text-[11px]',
  lg: 'text-xs',
};

const Seal = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none">
    <circle cx="12" cy="12" r="10.4" stroke="currentColor" strokeWidth="1" opacity="0.55" />
    <path
      d="M12 4.4l1.85 4.06 4.44.6-3.25 3.06.82 4.42L12 14.38l-3.86 2.16.82-4.42L5.71 9.06l4.44-.6L12 4.4Z"
      fill="currentColor"
      opacity="0.92"
    />
    <circle cx="12" cy="12" r="1.45" fill="#140404" />
  </svg>
);

const FounderBadge: React.FC<FounderBadgeProps> = ({ size = 'md', showRole = false, className = '' }) => (
  <span className={`inline-flex flex-wrap items-center gap-x-2 gap-y-1 ${className}`}>
    <span
      className={`founder-badge ${textClass[size]}`}
      title={`${FOUNDER_ROLE} of Cinescape`}
    >
      <Seal className={sealClass[size]} />
      <span className="font-semibold tracking-wide">Founder</span>
      <SealCheckIcon className={`${sealClass[size]} founder-verify`} weight="fill" aria-hidden="true" />
      <span className="sr-only">{FOUNDER_VERIFIED_LABEL}</span>
    </span>
    {showRole && <span className="founder-role">{FOUNDER_ROLE}</span>}
  </span>
);

export default FounderBadge;
