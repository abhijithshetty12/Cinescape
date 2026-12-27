import { TMDB_API_KEY } from '../config/env.ts';
import { mediaRoutePath } from '../utils/routes.ts';
import { db } from '../config/firebase.ts';
import {
    addDoc,
    collection,
    doc,
    getDocs,
    limit,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    updateDoc,
} from 'firebase/firestore';

export type AppNotification = {
    id: string;
    type: string;
    title: string;
    body: string;
    link?: string;
    posterPath?: string;
    read: boolean;
    createdAt: any;
};

type WatchlistDoc = {
    id: string;
    data: Record<string, any>;
};

const API_BASE = 'https://api.themoviedb.org/3';
const CHECK_COOLDOWN_MS = 30 * 60 * 1000;

const getStreamIds = (region: any) => {
    const merged = [
        ...(region?.flatrate || []),
        ...(region?.free || []),
        ...(region?.ads || []),
    ];
    const map = new Map<number, string>();
    merged.forEach((provider: any) => {
        const id = Number(provider?.provider_id);
        if (id) map.set(id, String(provider?.provider_name || 'Streaming service'));
    });
    return map;
};

export const createNotification = async (
    uid: string,
    payload: {
        type: string;
        title: string;
        body: string;
        link?: string;
        posterPath?: string;
        providerIds?: number[];
    },
) => {
    await addDoc(collection(db, `users/${uid}/notifications`), {
        ...payload,
        providerIds: payload.providerIds || [],
        read: false,
        createdAt: serverTimestamp(),
    });
};

export const subscribeNotifications = (
    uid: string,
    onData: (items: AppNotification[]) => void,
) => onSnapshot(
    query(collection(db, `users/${uid}/notifications`), orderBy('createdAt', 'desc'), limit(30)),
    (snapshot) => {
        const items = snapshot.docs.map((entry) => {
            const data = entry.data();
            return {
                id: entry.id,
                type: String(data.type || 'info'),
                title: String(data.title || ''),
                body: String(data.body || ''),
                link: typeof data.link === 'string' ? data.link : undefined,
                posterPath: typeof data.posterPath === 'string' ? data.posterPath : undefined,
                read: Boolean(data.read),
                createdAt: data.createdAt,
            } as AppNotification;
        });
        onData(items);
    },
    () => onData([]),
);

export const markNotificationRead = async (uid: string, notificationId: string) => {
    try {
        await updateDoc(doc(db, `users/${uid}/notifications/${notificationId}`), { read: true });
    } catch {
    }
};

export const markAllNotificationsRead = async (uid: string, items: AppNotification[]) => {
    await Promise.all(items.filter((item) => !item.read).map((item) => markNotificationRead(uid, item.id)));
};

export const checkWatchlistProviderAlerts = async (uid: string, regionCode: string) => {
    if (!uid || !regionCode) return;
    const throttleKey = `cinescape:alerts:${uid}:${regionCode}`;
    try {
        const lastRun = Number(window.localStorage.getItem(throttleKey) || 0);
        if (Date.now() - lastRun < CHECK_COOLDOWN_MS) return;
    } catch {
    }

    let docs: WatchlistDoc[] = [];
    try {
        const snapshot = await getDocs(collection(db, `users/${uid}/watchlist`));
        docs = snapshot.docs.map((entry) => ({ id: entry.id, data: entry.data() }));
    } catch {
        return;
    }

    const targets = docs.slice(0, 40);
    const queue = [...targets];
    const worker = async () => {
        while (queue.length) {
            const entry = queue.shift();
            if (!entry) break;
            const data = entry.data;
            const mediaType = data.mediaType === 'tv' || data.type === 'tv' || entry.id.startsWith('tv-') ? 'tv' : 'movie';
            const mediaId = Number(data.movieId ?? data.mediaId ?? data.id ?? entry.id.split('-').pop());
            if (!mediaId) continue;
            try {
                const response = await fetch(`${API_BASE}/${mediaType}/${mediaId}/watch/providers?api_key=${TMDB_API_KEY}`);
                if (!response.ok) continue;
                const payload = await response.json();
                const region = payload?.results?.[regionCode] || {};
                const streamMap = getStreamIds(region);
                const currentIds = [...streamMap.keys()];
                const hasKnownField = Array.isArray(data.knownStreamingIds);
                const knownIds = new Set<number>((data.knownStreamingIds || []).map(Number));
                const notifiedIds = new Set<number>((data.notifiedStreamingIds || []).map(Number));
                const title = String(data.title || data.name || 'Untitled');
                const posterPath = String(data.posterPath || '');
                const link = mediaRoutePath(mediaType, mediaId);
                let created = false;

                if (data.alertWhenStreaming && !hasKnownField && currentIds.length) {
                    const fresh = currentIds.filter((id) => !notifiedIds.has(id));
                    if (fresh.length) {
                        const names = fresh.map((id) => streamMap.get(id)).filter(Boolean).slice(0, 2).join(' and ');
                        await createNotification(uid, {
                            type: 'streaming',
                            title: `${title} is now streaming`,
                            body: `Available on ${names} in ${regionCode}.`,
                            link,
                            posterPath,
                            providerIds: fresh,
                        });
                        fresh.forEach((id) => notifiedIds.add(id));
                        created = true;
                    }
                } else if (hasKnownField) {
                    const newlyAvailable = currentIds.filter((id) => !knownIds.has(id) && !notifiedIds.has(id));
                    if (newlyAvailable.length && data.alertWhenStreaming !== false) {
                        const names = newlyAvailable.map((id) => streamMap.get(id)).filter(Boolean).slice(0, 2).join(' and ');
                        await createNotification(uid, {
                            type: 'streaming',
                            title: `${title} is now streaming`,
                            body: `Available on ${names} in ${regionCode}.`,
                            link,
                            posterPath,
                            providerIds: newlyAvailable,
                        });
                        newlyAvailable.forEach((id) => notifiedIds.add(id));
                        created = true;
                    }
                }

                const updates: Record<string, any> = { knownStreamingIds: currentIds };
                if (created) updates.notifiedStreamingIds = [...notifiedIds];
                await updateDoc(doc(db, `users/${uid}/watchlist/${entry.id}`), updates).catch(() => undefined);
            } catch {
            }
        }
    };

    await Promise.all([worker(), worker(), worker(), worker()]);
    try {
        window.localStorage.setItem(throttleKey, String(Date.now()));
    } catch {
    }
};
