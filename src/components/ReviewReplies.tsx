import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownRight, Loader2, MessageCircle, Send, ThumbsUp } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../config/firebase.ts';
import { useAuth } from '../context/AuthContext.tsx';

type Reply = {
    id: string;
    authorUid: string;
    authorName: string;
    body: string;
    createdAt: any;
};

interface ReviewRepliesProps {
    reviewId: string;
    compact?: boolean;
}

const formatTime = (value: any) => {
    let time = 0;
    if (value?.toMillis) time = value.toMillis();
    else if (typeof value?.seconds === 'number') time = value.seconds * 1000;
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

const ReviewReplies: React.FC<ReviewRepliesProps> = ({ reviewId, compact = false }) => {
    const { user } = useAuth();
    const [replies, setReplies] = useState<Reply[]>([]);
    const [helpfulIds, setHelpfulIds] = useState<string[]>([]);
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const safeReviewId = reviewId.replace(/\//g, '_');

    useEffect(() => {
        if (!reviewId) return;
        const unsubscribeReplies = onSnapshot(
            query(collection(db, `reviewReplies/${safeReviewId}/entries`), orderBy('createdAt', 'asc'), limit(50)),
            (snapshot) => {
                setReplies(snapshot.docs.map((entry) => {
                    const data = entry.data();
                    return {
                        id: entry.id,
                        authorUid: String(data.authorUid || ''),
                        authorName: String(data.authorName || 'Member'),
                        body: String(data.body || ''),
                        createdAt: data.createdAt,
                    };
                }));
            },
            () => setReplies([]),
        );
        const unsubscribeHelpful = onSnapshot(
            query(collection(db, `reviewHelpful/${safeReviewId}/votes`), limit(500)),
            (snapshot) => {
                setHelpfulIds(snapshot.docs.map((entry) => entry.id));
            },
            () => setHelpfulIds([]),
        );
        return () => {
            unsubscribeReplies();
            unsubscribeHelpful();
        };
    }, [reviewId, safeReviewId]);

    const helpful = Boolean(user?.uid && helpfulIds.includes(user.uid));

    const toggleHelpful = async () => {
        if (!user?.uid) return;
        const voteRef = doc(db, `reviewHelpful/${safeReviewId}/votes/${user.uid}`);
        try {
            if (helpful) await deleteDoc(voteRef);
            else await setDoc(voteRef, { uid: user.uid, createdAt: serverTimestamp() });
        } catch {
        }
    };

    const submitReply = async (event: React.FormEvent) => {
        event.preventDefault();
        const clean = draft.trim();
        if (!clean || !user?.uid || sending) return;
        setSending(true);
        setError('');
        try {
            await addDoc(collection(db, `reviewReplies/${safeReviewId}/entries`), {
                authorUid: user.uid,
                authorName: String(user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 80),
                body: clean.slice(0, 500),
                createdAt: serverTimestamp(),
            });
            setDraft('');
        } catch {
            setError('Could not post your reply.');
        } finally {
            setSending(false);
        }
    };

    const deleteReply = async (replyId: string) => {
        try {
            await deleteDoc(doc(db, `reviewReplies/${safeReviewId}/entries/${replyId}`));
        } catch {
        }
    };

    return (
        <div className={`${compact ? 'mt-2' : 'mt-3'} border-t border-white/[0.05] pt-2.5`}>
            <div className="flex flex-wrap items-center gap-1.5">
                <button
                    type="button"
                    onClick={() => void toggleHelpful()}
                    aria-pressed={helpful}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-bold transition active:scale-[0.97] ${helpful ? 'border-emerald-300/35 bg-emerald-400/15 text-emerald-200' : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-white'}`}
                >
                    <ThumbsUp className={`h-3 w-3 ${helpful ? 'fill-current' : ''}`} />
                    Helpful {helpfulIds.length > 0 ? helpfulIds.length : ''}
                </button>
                <button
                    type="button"
                    onClick={() => setOpen((value) => !value)}
                    aria-expanded={open}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-bold transition active:scale-[0.97] ${open ? 'border-white/25 bg-white/[0.1] text-white' : 'border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07] hover:text-white'}`}
                >
                    <MessageCircle className="h-3 w-3" />
                    Reply {replies.length > 0 ? replies.length : ''}
                </button>
            </div>

            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="overflow-hidden"
                    >
                        {replies.length > 0 && (
                            <div className="mt-2.5 space-y-2">
                                {replies.map((reply) => (
                                    <div key={reply.id} className="rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2">
                                        <div className="flex items-center gap-2 text-[10px] font-bold text-zinc-300">
                                            <CornerDownRight className="h-3 w-3 text-zinc-600" />
                                            <span className="truncate">{reply.authorName}</span>
                                            <span className="font-medium text-zinc-600">{formatTime(reply.createdAt)}</span>
                                            {reply.authorUid === user?.uid && (
                                                <button type="button" onClick={() => void deleteReply(reply.id)} className="ml-auto text-[9px] font-semibold text-zinc-600 transition hover:text-rose-300">
                                                    Delete
                                                </button>
                                            )}
                                        </div>
                                        <p className="mt-1 pl-5 text-[11px] leading-relaxed text-zinc-400">{reply.body}</p>
                                    </div>
                                ))}
                            </div>
                        )}

                        {user?.uid ? (
                            <form onSubmit={(event) => void submitReply(event)} className="mt-2.5 flex items-center gap-2">
                                <input
                                    value={draft}
                                    onChange={(event) => setDraft(event.target.value)}
                                    maxLength={500}
                                    placeholder="Add a reply"
                                    aria-label="Add a reply"
                                    className="min-h-9 min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-black/35 px-3 text-[11px] text-white outline-none transition placeholder:text-zinc-600 focus:border-white/25"
                                />
                                <button
                                    type="submit"
                                    disabled={!draft.trim() || sending}
                                    aria-label="Send reply"
                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.07] text-zinc-200 transition hover:bg-white/[0.14] disabled:opacity-40"
                                >
                                    {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                                </button>
                            </form>
                        ) : (
                            <p className="mt-2.5 text-[10px] text-zinc-600">Sign in to reply to this review.</p>
                        )}
                        {error && <p className="mt-1.5 text-[10px] font-medium text-rose-300">{error}</p>}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default ReviewReplies;
