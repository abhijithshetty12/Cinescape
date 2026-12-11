import React, { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  tone?: 'neutral' | 'error';
  className?: string;
}

const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  tone = 'neutral',
  className = '',
}) => {
  const isError = tone === 'error';

  return (
    <section
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      aria-atomic="true"
      className={`glass-panel flex min-h-[280px] flex-col items-center justify-center rounded-[26px] px-6 py-12 text-center ${className}`}
    >
      <div
        aria-hidden="true"
        className={`mb-5 flex h-14 w-14 items-center justify-center rounded-full ${
          isError
            ? 'bg-red-500/[0.12] text-red-300'
            : 'bg-white/[0.07] text-zinc-400'
        }`}
      >
        {icon}
      </div>
      <h2 className="type-title-3 text-white">{title}</h2>
      {description && (
        <p className="type-footnote mt-2 max-w-[34ch] text-balance text-zinc-400">
          {description}
        </p>
      )}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div>}
    </section>
  );
};

export default EmptyState;
