import React, { useCallback, useEffect, useRef, useState } from 'react';
import { mediaRoutePath } from '../utils/routes.ts';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  Clapperboard,
  Clock,
  Compass,
  Eye,
  EyeOff,
  Film,
  Flag,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  HiOutlineChatBubbleLeftRight,
  HiOutlineFilm,
  HiOutlineMagnifyingGlass,
  HiStar,
} from 'react-icons/hi2';
import { FilmReelIcon, PaperPlaneTiltIcon } from '@phosphor-icons/react';
import { VideoPlay } from 'iconsax-react';
import { useAuth } from '../context/AuthContext.tsx';
import { db } from '../config/firebase.ts';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { getWatchRegion } from '../services/region.ts';
import { AiCard, AiHistoryMessage, streamAssistantReply } from '../services/aiAssistant.ts';

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  cards?: AiCard[];
  feedback?: 'up' | 'down' | null;
  stopped?: boolean;
  reported?: boolean;
};

type SavedChat = {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt?: any;
};

type ErrorState = {
  message: string;
  question: string;
};

const SPOILER_KEY = 'cinescape:ai-spoilers';
const SUGGESTIONS = [
  'What should I watch tonight? I want something funny.',
  'Find a short sci-fi film with a high rating.',
  'Where can I watch Dune in India?',
  'Films like Interstellar, but not by Christopher Nolan.',
  'What is the best order to watch Star Wars?',
  'Pick something from my watchlist for tonight.',
];
const REPORT_REASONS = ['Wrong facts', 'Unsafe answer', 'Not helpful', 'Bad title card'];

const EASE_APPLE = [0.22, 1, 0.36, 1] as const;
const SPRING_SHEET = { type: 'spring', stiffness: 380, damping: 36, mass: 0.85 } as const;
const SPRING_TACTILE = { type: 'spring', stiffness: 460, damping: 32, mass: 0.75 } as const;

const makeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

const toMillis = (value: any) => {
  if (!value) return 0;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  if (value instanceof Date) return value.getTime();
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatChatTime = (value: any) => {
  const ms = toMillis(value);
  if (!ms) return '';
  const diff = Date.now() - ms;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.max(1, Math.floor(diff / 60000))}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 86400000 * 7) return `${Math.floor(diff / 86400000)}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const readSpoilers = () => {
  try {
    return window.localStorage.getItem(SPOILER_KEY) !== 'off';
  } catch {
    return true;
  }
};

const normalizeCard = (value: any): AiCard | null => {
  const id = Number(value?.id);
  const mediaType = value?.mediaType === 'tv' ? 'tv' : value?.mediaType === 'movie' ? 'movie' : null;
  const title = typeof value?.title === 'string' ? value.title.trim() : '';
  if (!Number.isFinite(id) || id <= 0 || !mediaType || !title) return null;
  const ratingValue = Number(value?.rating);
  return {
    id,
    mediaType,
    title: title.slice(0, 180),
    year: typeof value?.year === 'string' ? value.year.slice(0, 4) : '',
    rating: Number.isFinite(ratingValue) ? Math.min(10, Math.max(0, Math.round(ratingValue * 10) / 10)) : 0,
    posterPath: typeof value?.posterPath === 'string' ? value.posterPath.slice(0, 300) : '',
    href: mediaRoutePath(mediaType, id),
    section: typeof value?.section === 'string' ? value.section : undefined,
  };
};

const libraryKey = (data: any, docId: string) => {
  const match = String(docId || '').match(/^(movie|tv)[-_](\d+)$/i);
  const rawId = data?.movieId ?? data?.mediaId ?? data?.id ?? match?.[2] ?? String(docId || '').split('-').pop();
  const numeric = Number(rawId);
  if (!Number.isFinite(numeric) || numeric <= 0) return '';
  const rawType = data?.mediaType ?? data?.type ?? match?.[1];
  return `${rawType === 'tv' ? 'tv' : 'movie'}-${numeric}`;
};

const cardKey = (card: AiCard) => `${card.mediaType}-${card.id}`;

const posterUrl = (card: AiCard, size = 'w342') => {
  if (!card.posterPath) return '';
  const path = card.posterPath.startsWith('/') ? card.posterPath : `/${card.posterPath}`;
  return `https://image.tmdb.org/t/p/${size}${path}`;
};

const renderInline = (text: string, keyPrefix: string) => {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={`${keyPrefix}-${index}`} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={`${keyPrefix}-${index}`}>{part}</React.Fragment>;
  });
};

const AnswerText: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return (
    <div className="space-y-2 text-[13.5px] leading-relaxed text-zinc-200">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) return null;
        const bullet = /^[-•*]\s+/.test(trimmed);
        if (bullet) {
          return (
            <div key={index} className="flex gap-2.5 pl-0.5">
              <span className="mt-[8px] h-1 w-1 shrink-0 rounded-full bg-rose-400" />
              <p className="min-w-0 flex-1">{renderInline(trimmed.replace(/^[-•*]\s+/, ''), `line-${index}`)}</p>
            </div>
          );
        }
        const heading = /^#{1,3}\s+/.test(trimmed);
        return (
          <p key={index} className={heading ? 'font-bold tracking-tight text-white' : ''}>
            {renderInline(trimmed.replace(/^#{1,3}\s+/, ''), `line-${index}`)}
          </p>
        );
      })}
    </div>
  );
};

const TypingDots: React.FC = () => (
  <span className="flex items-center gap-1" aria-hidden="true">
    {[0, 1, 2].map((index) => (
      <motion.span
        key={index}
        animate={{ y: [0, -3.5, 0], opacity: [0.35, 1, 0.35] }}
        transition={{ duration: 0.9, repeat: Infinity, delay: index * 0.14, ease: 'easeInOut' }}
        className="h-1.5 w-1.5 rounded-full bg-rose-300"
      />
    ))}
  </span>
);

const CinemaBrandGlyph: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <FilmReelIcon className={className} weight="fill" aria-hidden="true" />
);

const AiCinemaAssistant: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chats, setChats] = useState<SavedChat[]>([]);
  const [currentChatId, setCurrentChatId] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [showPageTop, setShowPageTop] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [streamStatus, setStreamStatus] = useState('');
  const [streamCards, setStreamCards] = useState<AiCard[]>([]);
  const [errorState, setErrorState] = useState<ErrorState | null>(null);
  const [spoilers, setSpoilers] = useState<boolean>(readSpoilers);
  const [watchlistMap, setWatchlistMap] = useState<Record<string, string>>({});
  const [historyMap, setHistoryMap] = useState<Record<string, string>>({});
  const [cardBusy, setCardBusy] = useState('');
  const [toast, setToast] = useState('');
  const [reportTarget, setReportTarget] = useState<ChatMessage | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportSending, setReportSending] = useState(false);
  const [reportDone, setReportDone] = useState(false);

  const controllerRef = useRef<AbortController | null>(null);
  const chatCreatedRef = useRef(false);
  const runIdRef = useRef(0);
  const messagesAreaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2400);
  }, []);

  const closePanel = useCallback(() => {
    runIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setStreaming(false);
    setStreamText('');
    setStreamStatus('');
    setStreamCards([]);
    setOpen(false);
    setShowHistory(false);
    setReportTarget(null);
  }, []);

  useEffect(() => {
    const onScroll = () => setShowPageTop(window.scrollY > 360);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollPageToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [reduceMotion]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener('cinescape:assistant', onOpen);
    return () => window.removeEventListener('cinescape:assistant', onOpen);
  }, []);

  useEffect(() => {
    if (location.pathname === '/login' && open) setOpen(false);
  }, [location.pathname, open]);

  useEffect(() => {
    if (!open || !isMobile) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (reportTarget) {
        setReportTarget(null);
        return;
      }
      if (showHistory) {
        setShowHistory(false);
        return;
      }
      closePanel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, reportTarget, showHistory, closePanel]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      if (window.innerWidth >= 768) inputRef.current?.focus();
    }, 280);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => () => {
    controllerRef.current?.abort();
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
  }, []);

  useEffect(() => {
    if (!user?.uid) {
      setChats([]);
      setMessages([]);
      setCurrentChatId('');
      setErrorState(null);
      setShowHistory(false);
      chatCreatedRef.current = false;
      return;
    }
    const chatsQuery = query(collection(db, `users/${user.uid}/aiChats`), orderBy('updatedAt', 'desc'), limit(20));
    return onSnapshot(chatsQuery, (snapshot) => {
      const nextChats: SavedChat[] = snapshot.docs.map((entry) => {
        const data = entry.data() || {};
        const parsedMessages: ChatMessage[] = (Array.isArray(data.messages) ? data.messages : [])
          .slice(-30)
          .map((raw: any, index: number): ChatMessage => ({
            id: typeof raw?.id === 'string' ? raw.id : `saved-${index}`,
            role: raw?.role === 'user' ? 'user' : 'assistant',
            text: typeof raw?.text === 'string' ? raw.text : '',
            cards: Array.isArray(raw?.cards)
              ? raw.cards.map(normalizeCard).filter((card: AiCard | null): card is AiCard => Boolean(card))
              : [],
            feedback: raw?.feedback === 'up' || raw?.feedback === 'down' ? raw.feedback : null,
            stopped: Boolean(raw?.stopped),
            reported: Boolean(raw?.reported),
          }))
          .filter((message: ChatMessage) => Boolean(message.text));
        return {
          id: entry.id,
          title: typeof data.title === 'string' && data.title ? data.title : 'New chat',
          messages: parsedMessages,
          updatedAt: data.updatedAt,
        };
      });
      setChats(nextChats);
    }, () => setChats([]));
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) {
      setWatchlistMap({});
      setHistoryMap({});
      return;
    }
    const unsubWatchlist = onSnapshot(collection(db, `users/${user.uid}/watchlist`), (snapshot) => {
      const map: Record<string, string> = {};
      snapshot.docs.forEach((entry) => {
        const key = libraryKey(entry.data(), entry.id);
        if (key) map[key] = entry.id;
      });
      setWatchlistMap(map);
    }, () => undefined);
    const unsubHistory = onSnapshot(collection(db, `users/${user.uid}/history`), (snapshot) => {
      const map: Record<string, string> = {};
      snapshot.docs.forEach((entry) => {
        const key = libraryKey(entry.data(), entry.id);
        if (key) map[key] = entry.id;
      });
      setHistoryMap(map);
    }, () => undefined);
    return () => {
      unsubWatchlist();
      unsubHistory();
    };
  }, [user?.uid]);

  useEffect(() => {
    if (!open) return;
    const node = messagesAreaRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [open, messages, streamText, streamStatus, streamCards, errorState, showHistory]);

  const persistChat = useCallback(async (chatId: string, chatMessages: ChatMessage[]) => {
    if (!user?.uid || !chatId) return;
    const cleaned = chatMessages.slice(-30).map((message) => ({
      id: message.id,
      role: message.role,
      text: message.text.slice(0, 6000),
      cards: (message.cards || []).slice(0, 8),
      feedback: message.feedback || null,
      stopped: Boolean(message.stopped),
      reported: Boolean(message.reported),
    }));
    const firstUser = chatMessages.find((message) => message.role === 'user');
    const payload: Record<string, any> = {
      id: chatId,
      title: (firstUser?.text || 'New chat').slice(0, 80),
      messages: cleaned,
      updatedAt: serverTimestamp(),
    };
    if (!chatCreatedRef.current) payload.createdAt = serverTimestamp();
    try {
      await setDoc(doc(db, `users/${user.uid}/aiChats/${chatId}`), payload, { merge: true });
      chatCreatedRef.current = true;
    } catch {
      return;
    }
  }, [user?.uid]);

  const sendMessage = useCallback(async (rawText: string, options?: { retry?: boolean }) => {
    const question = rawText.trim();
    if (!question || !user?.uid || streaming) return;
    const runId = ++runIdRef.current;
    const userMessage: ChatMessage = { id: makeId(), role: 'user', text: question.slice(0, 1000) };
    const baseMessages = options?.retry ? messages : [...messages, userMessage];
    const historySource = options?.retry ? messages.slice(0, -1) : messages;
    const history: AiHistoryMessage[] = historySource
      .filter((message) => message.role === 'user' || message.role === 'assistant')
      .slice(-8)
      .map((message) => ({ role: message.role === 'assistant' ? 'model' : 'user', text: message.text.slice(0, 1500) }));
    let chatId = currentChatId;
    if (!chatId) {
      chatId = doc(collection(db, `users/${user.uid}/aiChats`)).id;
      chatCreatedRef.current = false;
      setCurrentChatId(chatId);
    }
    if (!options?.retry) {
      setMessages(baseMessages);
      void persistChat(chatId, baseMessages);
    }
    setErrorState(null);
    setInput('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    setStreaming(true);
    setStreamText('');
    setStreamStatus('Thinking');
    setStreamCards([]);
    const controller = new AbortController();
    controllerRef.current = controller;
    let accumulated = '';
    let finalCards: AiCard[] = [];
    try {
      const token = await user.getIdToken();
      if (runIdRef.current !== runId) return;
      const result = await streamAssistantReply({
        token,
        message: question,
        history,
        region: getWatchRegion(),
        spoilerFree: spoilers,
        signal: controller.signal,
        onStatus: (label) => {
          if (runIdRef.current === runId) setStreamStatus(label);
        },
        onDelta: (chunk) => {
          accumulated += chunk;
          if (runIdRef.current === runId) setStreamText((previous) => previous + chunk);
        },
        onCards: (cards) => {
          finalCards = cards;
          if (runIdRef.current === runId) setStreamCards(cards);
        },
      });
      if (runIdRef.current !== runId) return;
      const assistantMessage: ChatMessage = {
        id: makeId(),
        role: 'assistant',
        text: result.text || accumulated,
        cards: result.cards.length ? result.cards : finalCards,
        feedback: null,
      };
      const finalMessages = [...baseMessages, assistantMessage];
      setMessages(finalMessages);
      await persistChat(chatId, finalMessages);
    } catch (error: any) {
      if (runIdRef.current !== runId) return;
      if (controller.signal.aborted || error?.name === 'AbortError') {
        const partial = accumulated.trim();
        if (partial) {
          const stoppedMessage: ChatMessage = {
            id: makeId(),
            role: 'assistant',
            text: partial,
            cards: finalCards,
            feedback: null,
            stopped: true,
          };
          const finalMessages = [...baseMessages, stoppedMessage];
          setMessages(finalMessages);
          await persistChat(chatId, finalMessages);
        } else {
          setErrorState({ message: 'Answer stopped. Ask again when ready.', question });
        }
      } else {
        setErrorState({ message: error?.message || 'Cinema Assistant could not answer right now. Try again.', question });
      }
    } finally {
      if (runIdRef.current === runId) {
        setStreaming(false);
        setStreamText('');
        setStreamStatus('');
        setStreamCards([]);
        controllerRef.current = null;
      }
    }
  }, [currentChatId, messages, persistChat, spoilers, streaming, user]);

  const stopStreaming = () => {
    controllerRef.current?.abort();
  };

  const startNewChat = () => {
    runIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    chatCreatedRef.current = false;
    setMessages([]);
    setCurrentChatId('');
    setShowHistory(false);
    setErrorState(null);
    setStreaming(false);
    setStreamText('');
    setStreamStatus('');
    setStreamCards([]);
    setReportTarget(null);
    setInput('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    window.setTimeout(() => inputRef.current?.focus(), 60);
  };

  const loadChat = (chat: SavedChat) => {
    runIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    chatCreatedRef.current = true;
    setCurrentChatId(chat.id);
    setMessages(chat.messages);
    setErrorState(null);
    setShowHistory(false);
    setStreaming(false);
    setStreamText('');
    setStreamStatus('');
    setStreamCards([]);
    setReportTarget(null);
  };

  const deleteChat = async (chatId: string) => {
    if (!user?.uid) return;
    if (chatId === currentChatId) {
      runIdRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
      chatCreatedRef.current = false;
      setCurrentChatId('');
      setMessages([]);
      setErrorState(null);
      setStreaming(false);
      setStreamText('');
      setStreamStatus('');
      setStreamCards([]);
      setShowHistory(false);
    }
    try {
      await deleteDoc(doc(db, `users/${user.uid}/aiChats/${chatId}`));
      showToast('Chat deleted.');
    } catch {
      showToast('Could not delete the chat. Try again.');
    }
  };

  const toggleSpoilers = () => {
    setSpoilers((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(SPOILER_KEY, next ? 'on' : 'off');
      } catch {
        return next;
      }
      return next;
    });
  };

  const updateFeedback = async (messageId: string, value: 'up' | 'down') => {
    if (!user?.uid || !currentChatId) return;
    const nextMessages = messages.map((message) => (
      message.id === messageId
        ? { ...message, feedback: message.feedback === value ? null : value }
        : message
    ));
    setMessages(nextMessages);
    await persistChat(currentChatId, nextMessages);
  };

  const submitReport = async () => {
    if (!reportTarget || !user?.uid || reportSending) return;
    setReportSending(true);
    try {
      const targetIndex = messages.findIndex((message) => message.id === reportTarget.id);
      const previousMessages = targetIndex >= 0 ? messages.slice(0, targetIndex) : messages;
      const question = [...previousMessages].reverse().find((message) => message.role === 'user')?.text || '';
      await addDoc(collection(db, 'aiReports'), {
        uid: user.uid,
        chatId: currentChatId || '',
        messageId: reportTarget.id.slice(0, 120),
        question: question.slice(0, 2000),
        answer: reportTarget.text.slice(0, 6000),
        reason: reportReason.slice(0, 240),
        createdAt: serverTimestamp(),
      });
      const nextMessages = messages.map((message) => (
        message.id === reportTarget.id ? { ...message, reported: true } : message
      ));
      setMessages(nextMessages);
      if (currentChatId) void persistChat(currentChatId, nextMessages);
      setReportDone(true);
      window.setTimeout(() => {
        setReportTarget(null);
        setReportDone(false);
      }, 650);
    } catch {
      showToast('Could not send the report. Try again.');
    } finally {
      setReportSending(false);
    }
  };

  const toggleWatchlist = async (card: AiCard) => {
    if (!user?.uid || cardBusy) return;
    const key = cardKey(card);
    const busyKey = `watchlist:${key}`;
    setCardBusy(busyKey);
    try {
      const existingDoc = watchlistMap[key];
      if (existingDoc) {
        await deleteDoc(doc(db, `users/${user.uid}/watchlist/${existingDoc}`));
        showToast('Removed from Watchlist');
      } else {
        await setDoc(doc(db, `users/${user.uid}/watchlist/${key}`), {
          movieId: card.id,
          mediaId: card.id,
          mediaType: card.mediaType,
          title: card.title,
          name: card.title,
          posterPath: card.posterPath || '',
          releaseDate: card.year || '',
          first_air_date: card.mediaType === 'tv' ? card.year || '' : '',
          overview: '',
          vote_average: card.rating || 0,
          addedAt: serverTimestamp(),
        }, { merge: true });
        showToast('Added to Watchlist');
      }
    } catch {
      showToast('Could not update Watchlist. Try again.');
    } finally {
      setCardBusy('');
    }
  };

  const toggleWatched = async (card: AiCard) => {
    if (!user?.uid || cardBusy) return;
    const key = cardKey(card);
    const busyKey = `watched:${key}`;
    setCardBusy(busyKey);
    try {
      const existingDoc = historyMap[key];
      if (existingDoc) {
        await deleteDoc(doc(db, `users/${user.uid}/history/${existingDoc}`));
        showToast('Removed from watch history');
      } else {
        const iso = new Date().toISOString();
        await setDoc(doc(db, `users/${user.uid}/history/${key}`), {
          movieId: card.id,
          mediaId: card.id,
          mediaType: card.mediaType,
          title: card.title,
          name: card.title,
          posterPath: card.posterPath || '',
          releaseDate: card.year || '',
          first_air_date: card.mediaType === 'tv' ? card.year || '' : '',
          genres: [],
          vote_average: card.rating || 0,
          watchedDate: iso,
          watchedDates: [iso],
          timestamp: serverTimestamp(),
        }, { merge: true });
        showToast('Marked as watched');
      }
    } catch {
      showToast('Could not update History. Try again.');
    } finally {
      setCardBusy('');
    }
  };

  const moreLikeThis = (card: AiCard) => {
    if (streaming) return;
    setShowHistory(false);
    void sendMessage(`More like this: ${card.title}${card.year ? ` (${card.year})` : ''}`);
  };

  const renderCards = (cards: AiCard[]) => {
    if (!cards.length) return null;
    return (
      <div className="mt-3 space-y-2.5">
        {cards.map((card) => {
          const key = cardKey(card);
          const inWatchlist = Boolean(watchlistMap[key]);
          const watched = Boolean(historyMap[key]);
          const poster = posterUrl(card);
          return (
            <motion.article
              key={`${key}-${card.title}`}
              whileHover={reduceMotion ? undefined : { y: -2 }}
              transition={SPRING_TACTILE}
              className="group/card relative flex gap-3 overflow-hidden rounded-[22px] bg-gradient-to-br from-white/[0.08] via-white/[0.04] to-black/35 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_12px_30px_rgba(0,0,0,0.34),0_0_0_1px_rgba(255,255,255,0.11)] backdrop-blur-2xl"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
              />
              <Link
                to={card.href}
                onClick={closePanel}
                className="relative h-[102px] w-[68px] shrink-0 overflow-hidden rounded-[15px] bg-zinc-900 shadow-[0_6px_16px_rgba(0,0,0,0.45),0_0_0_1px_rgba(255,255,255,0.14)]"
              >
                {poster ? (
                  <img
                    src={poster}
                    alt={card.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/card:scale-[1.06]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-500">
                    <Clapperboard className="h-5 w-5" />
                  </div>
                )}
              </Link>
              <div className="min-w-0 flex-1">
                <Link
                  to={card.href}
                  onClick={closePanel}
                  className="line-clamp-2 text-[13px] font-bold leading-snug text-white transition-colors duration-200 hover:text-rose-200"
                >
                  {card.title}
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] font-medium text-zinc-400">
                  {card.rating > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-zinc-100 tabular-nums">
                      <HiStar size={10} className="text-[#FFD60A]" aria-hidden="true" />
                      {card.rating.toFixed(1)}
                    </span>
                  )}
                  <span className="tabular-nums">{card.year || 'TBA'}</span>
                  <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-[9.5px] font-semibold text-zinc-300 ring-1 ring-white/10">
                    {card.mediaType === 'tv' ? 'Series' : 'Film'}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  <motion.button
                    type="button"
                    whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                    transition={SPRING_TACTILE}
                    onClick={() => void toggleWatchlist(card)}
                    disabled={cardBusy === `watchlist:${key}`}
                    aria-pressed={inWatchlist}
                    className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-[10.5px] font-semibold transition-all duration-150 disabled:opacity-50 ${
                      inWatchlist
                        ? 'bg-sky-400/20 text-sky-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(125,211,252,0.4)]'
                        : 'bg-white/[0.06] text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.1)] hover:bg-white/[0.11] hover:text-white'
                    }`}
                  >
                    {cardBusy === `watchlist:${key}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : inWatchlist ? (
                      <BookmarkCheck className="h-3.5 w-3.5 text-sky-300" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" />
                    )}
                    {inWatchlist ? 'In Watchlist' : 'Watchlist'}
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                    transition={SPRING_TACTILE}
                    onClick={() => void toggleWatched(card)}
                    disabled={cardBusy === `watched:${key}`}
                    aria-pressed={watched}
                    className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-[10.5px] font-semibold transition-all duration-150 disabled:opacity-50 ${
                      watched
                        ? 'bg-emerald-400/20 text-emerald-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(110,231,183,0.4)]'
                        : 'bg-white/[0.06] text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.1)] hover:bg-white/[0.11] hover:text-white'
                    }`}
                  >
                    {cardBusy === `watched:${key}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : watched ? (
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    {watched ? 'Watched' : 'Watched'}
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                    transition={SPRING_TACTILE}
                    onClick={() => moreLikeThis(card)}
                    disabled={streaming}
                    className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] px-2 text-[10.5px] font-semibold text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.1)] transition-all duration-150 hover:bg-white/[0.11] hover:text-white disabled:opacity-40"
                  >
                    <Compass className="h-3.5 w-3.5 text-rose-300" />
                    Similar
                  </motion.button>
                  <Link
                    to={card.href}
                    onClick={closePanel}
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-rose-500 to-red-600 px-2 text-[10.5px] font-bold text-white shadow-[0_6px_16px_rgba(225,29,72,0.28),inset_0_1px_0_rgba(255,255,255,0.32)] transition-all duration-150 hover:brightness-110 active:scale-[0.97]"
                  >
                    Open
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </motion.article>
          );
        })}
        <p className="px-1 pt-0.5 text-[9.5px] font-medium text-zinc-500">Data from TMDB · Streaming data by JustWatch</p>
      </div>
    );
  };

  const renderAssistantActions = (message: ChatMessage) => (
    <div className="mt-2 flex items-center justify-between gap-2 px-0.5">
      <p className="text-[9.5px] font-medium text-zinc-500">TMDB · JustWatch</p>
      <div className="flex items-center gap-0.5">
        <motion.button
          type="button"
          whileTap={reduceMotion ? undefined : { scale: 0.9 }}
          transition={SPRING_TACTILE}
          onClick={() => void updateFeedback(message.id, 'up')}
          aria-label="Helpful answer"
          aria-pressed={message.feedback === 'up'}
          className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 hover:bg-white/[0.08] ${message.feedback === 'up' ? 'text-emerald-300' : 'text-zinc-500 hover:text-zinc-200'}`}
        >
          <ThumbsUp className={`h-3.5 w-3.5 ${message.feedback === 'up' ? 'fill-current' : ''}`} />
        </motion.button>
        <motion.button
          type="button"
          whileTap={reduceMotion ? undefined : { scale: 0.9 }}
          transition={SPRING_TACTILE}
          onClick={() => void updateFeedback(message.id, 'down')}
          aria-label="Not helpful answer"
          aria-pressed={message.feedback === 'down'}
          className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 hover:bg-white/[0.08] ${message.feedback === 'down' ? 'text-rose-300' : 'text-zinc-500 hover:text-zinc-200'}`}
        >
          <ThumbsDown className={`h-3.5 w-3.5 ${message.feedback === 'down' ? 'fill-current' : ''}`} />
        </motion.button>
        <motion.button
          type="button"
          whileTap={reduceMotion ? undefined : { scale: 0.9 }}
          transition={SPRING_TACTILE}
          onClick={() => {
            setReportTarget(message);
            setReportReason(REPORT_REASONS[0]);
            setReportDone(false);
          }}
          aria-label={message.reported ? 'Answer reported' : 'Report answer'}
          className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 hover:bg-white/[0.08] ${message.reported ? 'text-amber-300' : 'text-zinc-500 hover:text-zinc-200'}`}
        >
          <Flag className={`h-3.5 w-3.5 ${message.reported ? 'fill-current' : ''}`} />
        </motion.button>
      </div>
    </div>
  );

  const renderAssistantMessage = (message: ChatMessage) => (
    <motion.div
      key={message.id}
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_APPLE }}
      className="flex items-start gap-2.5"
    >
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[11px] bg-gradient-to-br from-rose-500/30 via-red-500/20 to-amber-400/25 text-rose-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_0_1px_rgba(255,255,255,0.14)] backdrop-blur-xl">
        <CinemaBrandGlyph className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="relative overflow-hidden rounded-[22px] rounded-tl-md bg-white/[0.055] px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_10px_28px_rgba(0,0,0,0.28),0_0_0_1px_rgba(255,255,255,0.09)] backdrop-blur-2xl">
          <AnswerText text={message.text} />
          {message.stopped && <p className="mt-2 text-[9.5px] font-bold uppercase tracking-[.14em] text-amber-300/80">Stopped</p>}
          {message.cards && message.cards.length > 0 && renderCards(message.cards)}
        </div>
        {renderAssistantActions(message)}
      </div>
    </motion.div>
  );

  if (location.pathname === '/login') return null;

  const unreadNotice = !user?.uid;

  return (
    <div
      className="antialiased [WebkitTapHighlightColor:transparent]"
      style={{
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', sans-serif",
      }}
    >
      {!open && (
        <motion.div
          initial={reduceMotion ? undefined : { opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          whileHover={reduceMotion ? undefined : { y: -2 }}
          transition={SPRING_TACTILE}
          className="group fixed bottom-[calc(1.35rem+env(safe-area-inset-bottom))] right-4 z-[70] flex items-center rounded-full bg-zinc-950/75 text-xs font-bold tracking-[-0.01em] text-white shadow-[0_18px_46px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.26),0_0_0_1px_rgba(255,255,255,0.16)] backdrop-blur-3xl backdrop-saturate-[1.9] transition-colors duration-200 hover:bg-zinc-900/85 sm:bottom-[4.5rem] sm:right-5 sm:text-[11px]"
        >
          <AnimatePresence initial={false}>
            {showPageTop && (
              <motion.button
                key="scroll-top"
                type="button"
                onClick={scrollPageToTop}
                aria-label="Scroll to top"
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, width: 0, scale: 0.6 }}
                animate={reduceMotion ? { opacity: 1 } : { opacity: 1, width: 44, scale: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, width: 0, scale: 0.6 }}
                whileHover={reduceMotion ? undefined : { scale: 1.06 }}
                whileTap={reduceMotion ? undefined : { scale: 0.9 }}
                transition={SPRING_TACTILE}
                className="group/up relative flex h-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden text-zinc-300 transition-colors duration-200 hover:text-white sm:h-11"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_0_1px_rgba(255,255,255,0.1)] transition-all duration-300 group-hover/up:bg-white/[0.14] group-hover/up:shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_0_1px_rgba(255,255,255,0.18),0_0_18px_rgba(244,63,94,0.35)] sm:h-8 sm:w-8">
                  <ArrowUp className="h-4 w-4 transition-transform duration-300 ease-out group-hover/up:-translate-y-0.5" strokeWidth={2.2} />
                </span>
                <span aria-hidden="true" className="absolute right-0 h-5 w-px bg-white/15" />
              </motion.button>
            )}
          </AnimatePresence>
          <motion.button
            type="button"
            onClick={() => setOpen(true)}
            whileTap={reduceMotion ? undefined : { scale: 0.96 }}
            transition={SPRING_TACTILE}
            aria-label="Open Cinema Assistant"
            className="inline-flex h-12 cursor-pointer items-center gap-2.5 rounded-full pl-1.5 pr-4 sm:h-11 sm:gap-2 sm:pl-1.5 sm:pr-3.5"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 via-red-600 to-amber-500 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_6px_18px_rgba(225,29,72,0.38)] transition-transform duration-300 ease-out group-hover:scale-105 sm:h-8 sm:w-8">
              <CinemaBrandGlyph className="h-[18px] w-[18px] sm:h-4 sm:w-4" />
            </span>
            <span className="whitespace-nowrap">Ask Cinescape</span>
          </motion.button>
        </motion.div>
      )}

      <AnimatePresence>
        {open && (
          <>
            <motion.button
              type="button"
              aria-label="Close Cinema Assistant"
              onClick={closePanel}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: EASE_APPLE }}
              className="fixed inset-0 z-[115] bg-black/60 backdrop-blur-md"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Cinema Assistant"
              initial={reduceMotion ? { opacity: 0 } : isMobile ? { y: '100%' } : { x: '100%' }}
              animate={reduceMotion ? { opacity: 1 } : isMobile ? { y: 0 } : { x: 0 }}
              exit={reduceMotion ? { opacity: 0 } : isMobile ? { y: '100%' } : { x: '100%' }}
              transition={reduceMotion ? { duration: 0.18 } : SPRING_SHEET}
              className={isMobile
                ? 'fixed inset-x-0 bottom-0 top-[max(0.4rem,env(safe-area-inset-top))] z-[120] flex flex-col overflow-hidden rounded-t-[32px] bg-[#090a0e]/88 shadow-[0_-24px_80px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.12)] backdrop-blur-3xl backdrop-saturate-[1.9]'
                : 'fixed right-0 top-0 z-[120] flex h-[100dvh] w-[min(452px,100vw)] flex-col overflow-hidden bg-[#090a0e]/86 shadow-[-24px_0_80px_rgba(0,0,0,0.68),inset_1px_0_0_rgba(255,255,255,0.16)] backdrop-blur-3xl backdrop-saturate-[1.9]'}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
              />

              {isMobile && (
                <motion.div
                  drag="y"
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0.04, bottom: 0.55 }}
                  onDragEnd={(_, info) => {
                    if (info.offset.y > 100 || info.velocity.y > 650) closePanel();
                  }}
                  aria-hidden="true"
                  className="mx-auto flex w-28 cursor-grab touch-none justify-center pb-1 pt-3 active:cursor-grabbing"
                >
                  <span className="h-1.5 w-11 rounded-full bg-white/25" />
                </motion.div>
              )}

              <div className="flex items-center justify-between gap-2 px-4 pb-3 sm:px-5 sm:pt-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px] bg-gradient-to-br from-rose-500 via-red-600 to-amber-500 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_8px_22px_rgba(225,29,72,0.3)]">
                    <CinemaBrandGlyph className="h-[19px] w-[19px]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[9.5px] font-bold uppercase tracking-[.2em] text-rose-300/85">Cinescape</p>
                    <h2 className="mt-0.5 truncate text-[17px] font-bold tracking-[-0.025em] text-white">Cinema Assistant</h2>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <motion.button
                    type="button"
                    whileTap={reduceMotion ? undefined : { scale: 0.93 }}
                    transition={SPRING_TACTILE}
                    onClick={() => setShowHistory((value) => !value)}
                    aria-label="Saved chats"
                    aria-pressed={showHistory}
                    className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-all duration-150 ${
                      showHistory
                        ? 'bg-white/[0.16] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_0_1px_rgba(255,255,255,0.22)]'
                        : 'bg-white/[0.06] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.09)] hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    <History className="h-4 w-4" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={reduceMotion ? undefined : { scale: 0.93 }}
                    transition={SPRING_TACTILE}
                    onClick={startNewChat}
                    aria-label="New chat"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.09)] transition-all duration-150 hover:bg-white/[0.12] hover:text-white"
                  >
                    <Plus className="h-4 w-4" />
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={reduceMotion ? undefined : { scale: 0.93 }}
                    transition={SPRING_TACTILE}
                    onClick={closePanel}
                    aria-label="Close assistant"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.09)] transition-all duration-150 hover:bg-white/[0.12] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </motion.button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-y border-white/[0.08] bg-white/[0.025] px-4 py-2 sm:px-5">
                <motion.button
                  type="button"
                  whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                  transition={SPRING_TACTILE}
                  onClick={toggleSpoilers}
                  aria-pressed={spoilers}
                  className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[10.5px] font-bold transition-all duration-150 ${
                    spoilers
                      ? 'bg-amber-400/[0.16] text-amber-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(252,211,77,0.35)]'
                      : 'bg-white/[0.05] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.09)] hover:text-white'
                  }`}
                >
                  {spoilers ? <EyeOff className="h-3.5 w-3.5 text-amber-300" /> : <Eye className="h-3.5 w-3.5" />}
                  Spoiler-free {spoilers ? 'on' : 'off'}
                </motion.button>
                <span className="truncate text-right text-[9.5px] font-semibold uppercase tracking-[.14em] text-zinc-500">TMDB + your library</span>
              </div>

              {showHistory ? (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="flex items-center justify-between px-4 pb-2 pt-4 sm:px-5">
                    <motion.button
                      type="button"
                      whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                      transition={SPRING_TACTILE}
                      onClick={() => setShowHistory(false)}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.07] px-3.5 text-[11px] font-semibold text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_0_0_1px_rgba(255,255,255,0.1)] transition-colors duration-150 hover:bg-white/[0.13] hover:text-white"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Back
                    </motion.button>
                    <p className="text-[10.5px] font-bold uppercase tracking-[.16em] text-zinc-400 tabular-nums">{chats.length} saved</p>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 sm:px-5">
                    {chats.length === 0 ? (
                      <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
                        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.06] text-zinc-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_0_0_1px_rgba(255,255,255,0.1)]">
                          <HiOutlineChatBubbleLeftRight className="h-5 w-5" />
                        </span>
                        <p className="mt-3 text-sm font-bold text-white">No saved chats yet</p>
                        <p className="mt-1 text-xs leading-relaxed text-zinc-400">Ask a question and your chat will appear here.</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {chats.map((chat) => (
                          <div
                            key={chat.id}
                            className="group flex items-center gap-1 rounded-2xl bg-white/[0.045] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.08)] transition-all duration-150 hover:bg-white/[0.08] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_0_1px_rgba(255,255,255,0.15)]"
                          >
                            <button type="button" onClick={() => loadChat(chat)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-left">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/30 text-zinc-300 ring-1 ring-white/10">
                                <HiOutlineChatBubbleLeftRight className="h-4 w-4" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-xs font-semibold text-zinc-100">{chat.title}</span>
                                <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-400 tabular-nums">
                                  <Clock className="h-3 w-3" />
                                  {formatChatTime(chat.updatedAt) || 'Saved chat'}
                                  <span className="text-zinc-600">·</span>
                                  {chat.messages.length} messages
                                </span>
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteChat(chat.id)}
                              aria-label={`Delete chat ${chat.title}`}
                              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-zinc-500 transition-colors duration-150 hover:bg-rose-500/15 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div ref={messagesAreaRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-color:#3f3f46_transparent] [scrollbar-width:thin] sm:px-5">
                    {!user?.uid || unreadNotice ? (
                      <div className="flex h-full min-h-[320px] flex-col items-center justify-center px-4 text-center">
                        <span className="flex h-14 w-14 items-center justify-center rounded-[22px] bg-gradient-to-br from-rose-500/25 via-red-500/20 to-amber-400/25 text-rose-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_0_1px_rgba(255,255,255,0.14)] backdrop-blur-xl">
                          <CinemaBrandGlyph className="h-6 w-6" />
                        </span>
                        <h3 className="mt-4 text-lg font-bold tracking-tight text-white">Sign in to ask Cinema Assistant</h3>
                        <p className="mt-2 max-w-[270px] text-xs leading-relaxed text-zinc-400">Get film picks, where to watch, cast facts, and answers from your own watchlist.</p>
                        <Link
                          to="/login"
                          onClick={closePanel}
                          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-gradient-to-b from-rose-500 to-red-600 px-6 text-xs font-bold text-white shadow-[0_10px_28px_rgba(225,29,72,0.34),inset_0_1px_0_rgba(255,255,255,0.35)] transition-all duration-150 hover:brightness-110 active:scale-[0.97]"
                        >
                          Sign in
                        </Link>
                      </div>
                    ) : messages.length === 0 && !streaming && !errorState ? (
                      <div>
                        <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-rose-500/[0.14] via-white/[0.05] to-amber-400/[0.08] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_16px_40px_rgba(0,0,0,0.36),0_0_0_1px_rgba(255,255,255,0.11)] backdrop-blur-2xl sm:p-5">
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent"
                          />
                          <div className="flex items-center gap-2.5">
                            <span className="inline-flex h-10 w-10 items-center justify-center rounded-[15px] bg-gradient-to-br from-rose-500 via-red-600 to-amber-500 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.42),0_8px_20px_rgba(225,29,72,0.3)]">
                              <VideoPlay size={20} variant="Bold" color="currentColor" />
                            </span>
                            <div className="flex items-center gap-1.5 text-zinc-400">
                              <HiOutlineFilm className="h-4 w-4 text-rose-300" />
                              <HiOutlineMagnifyingGlass className="h-3.5 w-3.5 text-amber-300" />
                              <Film className="h-3.5 w-3.5 text-zinc-300" />
                            </div>
                          </div>
                          <h3 className="mt-3.5 text-[18px] font-bold tracking-[-0.02em] text-white">What should we watch?</h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-zinc-300/90">
                            Ask in normal words. I use TMDB facts and your own library, so I never guess a title or a rating.
                          </p>
                        </div>
                        <p className="mb-2 mt-5 px-1 text-[9.5px] font-bold uppercase tracking-[.2em] text-zinc-500">Try asking</p>
                        <div className="space-y-2">
                          {SUGGESTIONS.map((suggestion) => (
                            <motion.button
                              key={suggestion}
                              type="button"
                              whileHover={reduceMotion ? undefined : { x: 2 }}
                              whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                              transition={SPRING_TACTILE}
                              onClick={() => void sendMessage(suggestion)}
                              className="group flex min-h-11 w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl bg-white/[0.045] px-3.5 py-2.5 text-left text-xs font-medium leading-snug text-zinc-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.08)] backdrop-blur-xl transition-all duration-150 hover:bg-white/[0.085] hover:text-white hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_0_1px_rgba(255,255,255,0.15)]"
                            >
                              <span>{suggestion}</span>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-rose-300" />
                            </motion.button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {messages.map((message) => (
                          message.role === 'user' ? (
                            <motion.div
                              key={message.id}
                              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.24, ease: EASE_APPLE }}
                              className="flex justify-end"
                            >
                              <div className="max-w-[88%] whitespace-pre-wrap break-words rounded-[22px] rounded-br-md bg-gradient-to-b from-rose-500/30 via-white/[0.13] to-white/[0.08] px-3.5 py-2.5 text-[13.5px] font-medium leading-relaxed text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_8px_24px_rgba(0,0,0,0.25),0_0_0_1px_rgba(251,113,133,0.3)] backdrop-blur-2xl">
                                {message.text}
                              </div>
                            </motion.div>
                          ) : renderAssistantMessage(message)
                        ))}

                        {streaming && (
                          <div className="flex items-start gap-2.5">
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[11px] bg-gradient-to-br from-rose-500/30 via-red-500/20 to-amber-400/25 text-rose-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_0_0_1px_rgba(255,255,255,0.14)] backdrop-blur-xl">
                              <CinemaBrandGlyph className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0 flex-1 rounded-[22px] rounded-tl-md bg-white/[0.055] px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_10px_28px_rgba(0,0,0,0.28),0_0_0_1px_rgba(255,255,255,0.09)] backdrop-blur-2xl">
                              {streamText ? (
                                <AnswerText text={streamText} />
                              ) : (
                                <div className="flex items-center gap-2.5 py-0.5 text-xs font-medium text-zinc-300">
                                  <TypingDots />
                                  <span>{streamStatus || 'Thinking'}</span>
                                </div>
                              )}
                              {streamText && streamCards.length > 0 && renderCards(streamCards)}
                            </div>
                          </div>
                        )}

                        {errorState && !streaming && (
                          <div className="flex items-start gap-2.5">
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[11px] bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/25">
                              <AlertCircle className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0 flex-1 rounded-[22px] rounded-tl-md bg-rose-500/[0.09] px-3.5 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(251,113,133,0.28)]">
                              <p className="text-xs leading-relaxed text-rose-100">{errorState.message}</p>
                              <motion.button
                                type="button"
                                whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                                transition={SPRING_TACTILE}
                                onClick={() => void sendMessage(errorState.question, { retry: true })}
                                disabled={streaming}
                                className="mt-2.5 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.1] px-3.5 text-[11px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_0_1px_rgba(255,255,255,0.15)] transition-colors duration-150 hover:bg-white/[0.16] disabled:opacity-40"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Try again
                              </motion.button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="relative border-t border-white/[0.09] bg-black/40 px-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-2xl sm:px-4">
                    <AnimatePresence>
                      {toast && (
                        <motion.p
                          initial={{ opacity: 0, y: 8, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 6, scale: 0.96 }}
                          transition={SPRING_TACTILE}
                          role="status"
                          className="pointer-events-none absolute -top-11 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-zinc-950/90 px-4 py-2 text-[10.5px] font-semibold text-zinc-100 shadow-[0_12px_32px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.16)] backdrop-blur-2xl"
                        >
                          {toast}
                        </motion.p>
                      )}
                    </AnimatePresence>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (streaming) return;
                        const text = input.trim();
                        if (!text || !user?.uid) return;
                        setInput('');
                        if (inputRef.current) inputRef.current.style.height = 'auto';
                        void sendMessage(text);
                      }}
                    >
                      <div className="flex items-end gap-2 rounded-[24px] bg-white/[0.065] p-1.5 pl-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_10px_30px_rgba(0,0,0,0.34),0_0_0_1px_rgba(255,255,255,0.12)] backdrop-blur-2xl transition-all duration-200 focus-within:bg-white/[0.09] focus-within:shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_34px_rgba(0,0,0,0.42),0_0_0_1px_rgba(251,113,133,0.45)]">
                        <textarea
                          ref={inputRef}
                          rows={1}
                          value={input}
                          onChange={(event) => {
                            setInput(event.target.value.slice(0, 1000));
                            event.target.style.height = 'auto';
                            event.target.style.height = `${Math.min(112, Math.max(24, event.target.scrollHeight))}px`;
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey) {
                              event.preventDefault();
                              if (streaming || !input.trim() || !user?.uid) return;
                              const text = input.trim();
                              setInput('');
                              if (inputRef.current) inputRef.current.style.height = 'auto';
                              void sendMessage(text);
                            }
                          }}
                          maxLength={1000}
                          disabled={!user?.uid}
                          placeholder={user?.uid ? 'Ask about a film, mood, or where to watch…' : 'Sign in to ask'}
                          aria-label="Ask Cinema Assistant"
                          className="max-h-28 min-h-6 flex-1 resize-none bg-transparent py-2 text-base leading-relaxed text-white outline-none placeholder:text-zinc-500 disabled:cursor-not-allowed sm:text-[13.5px]"
                        />
                        {streaming ? (
                          <motion.button
                            type="button"
                            whileTap={reduceMotion ? undefined : { scale: 0.94 }}
                            transition={SPRING_TACTILE}
                            onClick={stopStreaming}
                            aria-label="Stop answer"
                            className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-[17px] bg-white/[0.12] px-3.5 text-[11px] font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.16)] transition-colors duration-150 hover:bg-white/[0.18]"
                          >
                            <Square className="h-3 w-3 fill-current" />
                            Stop
                          </motion.button>
                        ) : (
                          <motion.button
                            type="submit"
                            whileTap={reduceMotion ? undefined : { scale: 0.93 }}
                            transition={SPRING_TACTILE}
                            disabled={!input.trim() || !user?.uid}
                            aria-label="Send question"
                            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[17px] bg-gradient-to-b from-rose-500 to-red-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.38),0_6px_18px_rgba(225,29,72,0.34)] transition-all duration-150 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <PaperPlaneTiltIcon className="h-4 w-4" weight="fill" />
                          </motion.button>
                        )}
                      </div>
                      <p className="mt-2 px-1 text-center text-[9.5px] leading-relaxed text-zinc-500">Answers use live TMDB data. Check showtimes and availability before you watch.</p>
                    </form>
                  </div>
                </>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {reportTarget && createPortal(
        <div className="fixed inset-0 z-[2147483001] flex items-end justify-center sm:items-center sm:p-5">
          <button type="button" aria-label="Close report" onClick={() => setReportTarget(null)} className="absolute inset-0 bg-black/65 backdrop-blur-md" />
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={SPRING_SHEET}
            role="dialog"
            aria-modal="true"
            aria-label="Report answer"
            className="relative z-10 w-full max-w-sm rounded-t-[30px] bg-[#0b0c10]/94 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_28px_90px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.22),0_0_0_1px_rgba(255,255,255,0.14)] backdrop-blur-3xl backdrop-saturate-[1.9] sm:rounded-[30px]"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/20 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[9.5px] font-bold uppercase tracking-[.2em] text-rose-300">Safety</p>
                <h3 className="mt-1 text-base font-bold tracking-tight text-white">Report this answer</h3>
                <p className="mt-1 text-[11.5px] leading-relaxed text-zinc-400">Tell us what went wrong. Reports stay private.</p>
              </div>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                aria-label="Close report"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_0_1px_rgba(255,255,255,0.09)] transition-colors duration-150 hover:bg-white/[0.12] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {reportDone ? (
              <div className="mt-5 flex flex-col items-center py-4 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_0_0_1px_rgba(110,231,183,0.35)]">
                  <Check className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-semibold text-white">Report sent</p>
              </div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap gap-2">
                  {REPORT_REASONS.map((reason) => {
                    const active = reportReason === reason;
                    return (
                      <motion.button
                        key={reason}
                        type="button"
                        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                        transition={SPRING_TACTILE}
                        onClick={() => setReportReason(reason)}
                        aria-pressed={active}
                        className={`min-h-9 cursor-pointer rounded-full px-3.5 text-[10.5px] font-semibold transition-all duration-150 ${
                          active
                            ? 'bg-white text-zinc-950 shadow-[0_6px_18px_rgba(255,255,255,0.22)]'
                            : 'bg-white/[0.06] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_0_1px_rgba(255,255,255,0.09)] hover:bg-white/[0.11] hover:text-white'
                        }`}
                      >
                        {reason}
                      </motion.button>
                    );
                  })}
                </div>
                <motion.button
                  type="button"
                  whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                  transition={SPRING_TACTILE}
                  onClick={() => void submitReport()}
                  disabled={reportSending}
                  className="mt-4 flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-rose-500 to-red-600 text-xs font-bold text-white shadow-[0_10px_26px_rgba(225,29,72,0.34),inset_0_1px_0_rgba(255,255,255,0.35)] transition-all duration-150 hover:brightness-110 disabled:opacity-50"
                >
                  {reportSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />}
                  Send report
                </motion.button>
              </>
            )}
          </motion.div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export default AiCinemaAssistant;