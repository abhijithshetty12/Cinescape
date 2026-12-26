import React, { useEffect, useState } from 'react';
import { BellRing, Check } from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext.tsx';
import { db } from '../config/firebase.ts';

interface WatchAlertButtonProps {
    mediaType: 'movie' | 'tv';
    mediaId: number;
    title: string;
    posterPath?: string | null;
    region: string;
}

const WatchAlertButton: React.FC<WatchAlertButtonProps> = ({ mediaType, mediaId, title, posterPath, region }) => {
    const { user } = useAuth();
    const [enabled, setEnabled] = useState(false);
    const [saving, setSaving] = useState(false);
    const docPath = user?.uid ? `users/${user.uid}/watchlist/${mediaType}-${mediaId}` : '';

    useEffect(() => {
        if (!docPath) {
            setEnabled(false);
            return;
        }
        let active = true;
        const reference = doc(db, docPath);
        void getDoc(reference).then((snapshot) => {
            if (!active) return;
            setEnabled(Boolean(snapshot.exists() && snapshot.data()?.alertWhenStreaming));
        }).catch(() => undefined);
        return () => { active = false; };
    }, [docPath, region]);

    if (!user?.uid || !docPath) return null;

    const toggle = async () => {
        if (saving) return;
        setSaving(true);
        const next = !enabled;
        const docRef = doc(db, docPath);
        try {
            const snapshot = await getDoc(docRef);
            if (snapshot.exists()) {
                await setDoc(docRef, {
                    alertWhenStreaming: next,
                    alertRegion: region,
                    ...(next ? { knownStreamingIds: [] } : {}),
                }, { merge: true });
            } else {
                await setDoc(docRef, {
                    movieId: mediaId,
                    mediaId,
                    mediaType,
                    title,
                    posterPath: posterPath || '',
                    alertWhenStreaming: next,
                    alertRegion: region,
                    knownStreamingIds: [],
                    addedAt: serverTimestamp(),
                }, { merge: true });
            }
            setEnabled(next);
        } catch {
        } finally {
            setSaving(false);
        }
    };

    return (
        <button
            type="button"
            onClick={() => void toggle()}
            disabled={saving}
            aria-pressed={enabled}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-[11px] font-semibold transition active:scale-[0.97] disabled:opacity-50 ${enabled ? 'border-emerald-300/30 bg-emerald-400/15 text-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]' : 'border-white/[0.12] bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] hover:text-white'}`}
        >
            {enabled ? <Check className="h-3.5 w-3.5" /> : <BellRing className="h-3.5 w-3.5" />}
            {enabled ? 'Alert on' : 'Notify me'}
        </button>
    );
};

export default WatchAlertButton;
