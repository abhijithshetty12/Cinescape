import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, CheckCheck, Clapperboard } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
    AppNotification,
    markAllNotificationsRead,
    markNotificationRead,
    subscribeNotifications,
} from '../services/watchAlerts.ts';

const relativeTime = (value: any) => {
    let time = 0;
    if (value?.toMillis) time = value.toMillis();
    else if (typeof value?.seconds === 'number') time = value.seconds * 1000;
    else if (value) time = new Date(value).getTime();
    if (!time) return 'Just now';
    const diff = Date.now() - time;
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const NotificationBell: React.FC = () => {
    const { user } = useAuth();
    const [items, setItems] = useState<AppNotification[]>([]);
    const [open, setOpen] = useState(false);
    const wrapperRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!user?.uid) {
            setItems([]);
            return;
        }
        return subscribeNotifications(user.uid, setItems);
    }, [user?.uid]);

    useEffect(() => {
        const onPointer = (event: MouseEvent) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onPointer);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onPointer);
            document.removeEventListener('keydown', onKey);
        };
    }, []);

    if (!user?.uid) return null;
    const unread = items.filter((item) => !item.read).length;

    return (
        <div ref={wrapperRef} className="relative">
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
                aria-expanded={open}
                className="press-sm relative flex h-11 w-11 items-center justify-center rounded-full text-zinc-200 transition hover:bg-black/60"
            >
                <Bell className="h-[18px] w-[18px]" />
                {unread > 0 && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-black text-white shadow-[0_2px_8px_rgba(239,68,68,0.5)]">
                        {unread > 9 ? '9+' : unread}
                    </span>
                )}
            </button>
            <AnimatePresence>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, y: -8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="fixed right-3 top-[calc(64px+env(safe-area-inset-top,0px))] z-[95] w-[min(340px,calc(100vw-24px))] overflow-hidden rounded-[24px] border border-white/[0.14] bg-zinc-950/85 shadow-[0_28px_80px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-3xl backdrop-saturate-150 sm:absolute sm:right-0 sm:top-full sm:mt-3 sm:w-[360px]"
                    >
                        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5">
                            <div>
                                <p className="text-[9px] font-black uppercase tracking-[.2em] text-zinc-500">Cinescape</p>
                                <h3 className="mt-0.5 text-sm font-bold tracking-tight text-white">Notifications</h3>
                            </div>
                            {unread > 0 && (
                                <button
                                    type="button"
                                    onClick={() => void markAllNotificationsRead(user.uid, items)}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.05] px-2.5 py-1.5 text-[10px] font-semibold text-zinc-300 transition hover:bg-white/[0.1] hover:text-white"
                                >
                                    <CheckCheck className="h-3 w-3" />
                                    Mark all read
                                </button>
                            )}
                        </div>
                        <div className="max-h-[min(60dvh,420px)] overflow-y-auto p-1.5">
                            {items.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.04] text-zinc-500">
                                        <Bell className="h-5 w-5" />
                                    </span>
                                    <p className="text-xs font-semibold text-zinc-300">You are all caught up</p>
                                    <p className="text-[11px] leading-relaxed text-zinc-500">Alerts for watchlist titles and new seasons appear here.</p>
                                </div>
                            ) : items.map((item) => {
                                const content = (
                                    <div className={`flex items-start gap-3 rounded-2xl px-3 py-3 transition ${item.read ? 'bg-transparent' : 'bg-white/[0.055]'} hover:bg-white/[0.08]`}>
                                        <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-900">
                                            {item.posterPath ? (
                                                <img src={item.posterPath.startsWith('http') ? item.posterPath : `https://image.tmdb.org/t/p/w92${item.posterPath}`} alt="" className="h-full w-full object-cover" loading="lazy" />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center text-zinc-600"><Clapperboard className="h-4 w-4" /></div>
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-xs font-bold leading-snug text-white">{item.title}</p>
                                            <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">{item.body}</p>
                                            <p className="mt-1 text-[9px] font-semibold uppercase tracking-[.12em] text-zinc-600">{relativeTime(item.createdAt)}</p>
                                        </div>
                                        {!item.read && <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />}
                                    </div>
                                );
                                if (item.link) {
                                    return (
                                        <Link
                                            key={item.id}
                                            to={item.link}
                                            onClick={() => { void markNotificationRead(user.uid, item.id); setOpen(false); }}
                                            className="block rounded-2xl"
                                        >
                                            {content}
                                        </Link>
                                    );
                                }
                                return (
                                    <button key={item.id} type="button" onClick={() => void markNotificationRead(user.uid, item.id)} className="block w-full rounded-2xl text-left">
                                        {content}
                                    </button>
                                );
                            })}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default NotificationBell;
