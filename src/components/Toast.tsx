import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, Trash2, X, ArrowUpRight } from 'lucide-react';
import { playToastSound } from '../utils/feedback.ts';

export type ToastType = 'success' | 'error' | 'info' | 'delete';

export interface ToastItem {
  id: string;
  message: string;
  type?: ToastType;
  duration?: number;
  viewTo?: string;
  viewLabel?: string;
}

interface ToastContextType {
  addToast: (message: string, type?: ToastType, duration?: number, viewTo?: string, viewLabel?: string) => void;
  removeToast: (id: string) => void;
  toast: {
    success: (message: string, duration?: number, viewTo?: string, viewLabel?: string) => void;
    error: (message: string, duration?: number, viewTo?: string, viewLabel?: string) => void;
    info: (message: string, duration?: number, viewTo?: string, viewLabel?: string) => void;
    delete: (message: string, duration?: number, viewTo?: string, viewLabel?: string) => void;
  };
}

const inferToastViewPath = (message: string) => {
  const value = message.toLowerCase();
  if (value.includes('my list') || value.includes('mylist')) return '/mylist';
  if (value.includes('watchlist')) return '/watchlist';
  if (value.includes('favorite') || value.includes('favourite')) return '/favourites';
  if (value.includes('history') || value.includes('watched')) return '/history';
  return undefined;
};

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

interface SingleToastProps {
  toast: ToastItem;
  onClose: (id: string) => void;
}

const SingleToast: React.FC<SingleToastProps> = ({ toast, onClose }) => {
  const { id, message, type = 'success', duration = 3200, viewTo, viewLabel = 'View' } = toast;
  const resolvedViewTo = viewTo || inferToastViewPath(message);

  useEffect(() => {
    playToastSound(type);
    const timer = setTimeout(() => {
      onClose(id);
    }, duration);

    return () => clearTimeout(timer);
  }, [id, duration, onClose, type]);

  const getTheme = () => {
    switch (type) {
      case 'success':
        return { icon: <CheckCircle2 className="w-[18px] h-[18px] text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.4)]" strokeWidth={2.5} /> };
      case 'error':
        return { icon: <AlertCircle className="w-[18px] h-[18px] text-rose-400 drop-shadow-[0_0_8px_rgba(251,113,133,0.4)]" strokeWidth={2.5} /> };
      case 'delete':
        return { icon: <Trash2 className="w-[18px] h-[18px] text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.4)]" strokeWidth={2.5} /> };
      default:
        return { icon: <Info className="w-[18px] h-[18px] text-sky-400 drop-shadow-[0_0_8px_rgba(56,189,248,0.4)]" strokeWidth={2.5} /> };
    }
  };

  const theme = getTheme();

  const handleView = () => {
    if (!resolvedViewTo || typeof window === 'undefined') return;
    onClose(id);
    if (window.location.pathname === resolvedViewTo) return;
    try {
      window.history.pushState({}, '', resolvedViewTo);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      window.location.assign(resolvedViewTo);
    }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -20, scale: 0.95, filter: 'blur(10px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -10, scale: 0.95, filter: 'blur(5px)' }}
      transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.7 }}
      className="relative flex w-full pointer-events-auto items-center justify-between gap-3 overflow-hidden rounded-[24px] border border-white/[0.12] bg-[#1A1A1C]/65 px-4 py-3.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.15)] backdrop-blur-[24px] backdrop-saturate-150 select-none"
    >
      <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/20 to-transparent pointer-events-none" />
      
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex shrink-0 items-center justify-center">
          {theme.icon}
        </div>
        <p className="truncate text-[14px] font-medium leading-snug tracking-[-0.01em] text-white/95 antialiased" title={message}>
          {message}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {resolvedViewTo && (
          <button
            type="button"
            onClick={handleView}
            className="group inline-flex h-8 items-center gap-1 rounded-full border border-white/10 bg-white/10 pl-3 pr-2 text-[11px] font-semibold text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] transition-all duration-200 hover:bg-white/20 active:scale-95"
            aria-label={`${viewLabel} destination`}
          >
            <span>{viewLabel}</span>
            <ArrowUpRight className="h-3.5 w-3.5 opacity-70 group-hover:opacity-100 transition-opacity" />
          </button>
        )}

        <button
          onClick={() => onClose(id)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-white/40 transition-all duration-200 hover:bg-white/10 hover:text-white active:scale-90"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" strokeWidth={2.5} />
        </button>
      </div>

      <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-black/20">
        <motion.div
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: duration / 1000, ease: 'linear' }}
          className="h-full w-full origin-left bg-white/20"
        />
      </div>
    </motion.div>
  );
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback((message: string, type: ToastType = 'success', duration = 3200, viewTo?: string, viewLabel = 'View') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, message, type, duration, viewTo, viewLabel }]);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const toast = {
    success: useCallback((msg: string, dur?: number, viewTo?: string, viewLabel?: string) => addToast(msg, 'success', dur, viewTo, viewLabel), [addToast]),
    error: useCallback((msg: string, dur?: number, viewTo?: string, viewLabel?: string) => addToast(msg, 'error', dur, viewTo, viewLabel), [addToast]),
    info: useCallback((msg: string, dur?: number, viewTo?: string, viewLabel?: string) => addToast(msg, 'info', dur, viewTo, viewLabel), [addToast]),
    delete: useCallback((msg: string, dur?: number, viewTo?: string, viewLabel?: string) => addToast(msg, 'delete', dur, viewTo, viewLabel), [addToast]),
  };

  return (
    <ToastContext.Provider value={{ addToast, removeToast, toast }}>
      {children}
      <div className="pointer-events-none fixed left-1/2 top-[84px] z-[9999] flex w-full max-w-[92vw] -translate-x-1/2 flex-col items-center gap-2.5 px-4 sm:left-auto sm:right-6 sm:top-[92px] sm:max-w-[380px] sm:translate-x-0 sm:items-end sm:px-0">
        <AnimatePresence mode="popLayout">
          {toasts.map((toastItem) => (
            <div key={toastItem.id} className="pointer-events-auto w-full">
              <SingleToast toast={toastItem} onClose={removeToast} />
            </div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};

interface LegacyToastProps {
  message: string;
  type?: ToastType;
  isVisible: boolean;
  onClose: () => void;
  duration?: number;
  viewTo?: string;
  viewLabel?: string;
}

const Toast: React.FC<LegacyToastProps> = ({
  message,
  type = 'success',
  isVisible,
  onClose,
  duration = 3200,
  viewTo,
  viewLabel = 'View',
}) => {
  if (!isVisible) return null;

  return (
    <div className="pointer-events-none fixed left-1/2 top-[84px] z-[9999] w-full max-w-[92vw] -translate-x-1/2 px-4 sm:left-auto sm:right-6 sm:top-[92px] sm:max-w-[380px] sm:translate-x-0 sm:px-0">
      <AnimatePresence>
        <div className="pointer-events-auto w-full">
          <SingleToast
            toast={{ id: 'legacy-toast', message, type, duration, viewTo, viewLabel }}
            onClose={onClose}
          />
        </div>
      </AnimatePresence>
    </div>
  );
};

export default Toast;