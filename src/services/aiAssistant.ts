import { AI_ASSISTANT_URL } from '../config/env.ts';

export type AiCard = {
  id: number;
  mediaType: 'movie' | 'tv';
  title: string;
  year: string;
  rating: number;
  posterPath: string;
  href: string;
  section?: string;
};

export type AiHistoryMessage = {
  role: 'user' | 'model';
  text: string;
};

export type AssistantStreamOptions = {
  token: string;
  message: string;
  history: AiHistoryMessage[];
  region: string;
  spoilerFree: boolean;
  signal?: AbortSignal;
  onStatus?: (label: string) => void;
  onDelta?: (text: string) => void;
  onCards?: (cards: AiCard[]) => void;
};

const cleanCard = (value: any): AiCard | null => {
  const id = Number(value?.id);
  const mediaType = value?.mediaType === 'tv' ? 'tv' : value?.mediaType === 'movie' ? 'movie' : null;
  const title = typeof value?.title === 'string' ? value.title.trim() : '';
  if (!Number.isFinite(id) || id <= 0 || !mediaType || !title) return null;
  const year = typeof value?.year === 'string' ? value.year.slice(0, 4) : '';
  const ratingValue = Number(value?.rating);
  const posterPath = typeof value?.posterPath === 'string' ? value.posterPath : '';
  return {
    id,
    mediaType,
    title: title.slice(0, 180),
    year,
    rating: Number.isFinite(ratingValue) ? Math.min(10, Math.max(0, Math.round(ratingValue * 10) / 10)) : 0,
    posterPath: posterPath.slice(0, 300),
    href: `/${mediaType}/${id}`,
    section: typeof value?.section === 'string' ? value.section : undefined,
  };
};

export const assistantConfigured = Boolean(AI_ASSISTANT_URL);

export const streamAssistantReply = async (options: AssistantStreamOptions): Promise<{ text: string; cards: AiCard[] }> => {
  if (!AI_ASSISTANT_URL) {
    throw new Error('Cinema Assistant is not connected yet. Deploy the Cloud Function and set REACT_APP_AI_ASSISTANT_URL.');
  }
  let response: Response;
  try {
    response = await fetch(AI_ASSISTANT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.token}`,
      },
      body: JSON.stringify({
        message: options.message,
        history: options.history,
        region: options.region,
        spoilerFree: options.spoilerFree,
      }),
      signal: options.signal,
    });
  } catch (error: any) {
    if (error?.name === 'AbortError') throw error;
    throw new Error('Could not reach Cinema Assistant. Check your connection and try again.');
  }

  if (!response.ok) {
    let serverMessage = '';
    try {
      const payload = await response.json();
      serverMessage = typeof payload?.error === 'string' ? payload.error : '';
    } catch {
      serverMessage = '';
    }
    if (response.status === 401) throw new Error(serverMessage || 'Your sign-in expired. Sign in again and retry.');
    if (response.status === 429) throw new Error(serverMessage || 'You reached the assistant limit. Try again later.');
    throw new Error(serverMessage || 'Cinema Assistant could not answer right now. Try again.');
  }

  if (!response.body) {
    throw new Error('Your browser could not read the answer stream. Try another browser.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  let cards: AiCard[] = [];
  let streamError = '';

  const handleBlock = (block: string) => {
    const lines = block.split('\n');
    const eventLine = lines.find((line) => line.startsWith('event:'));
    const event = eventLine ? eventLine.slice(6).trim() : 'message';
    const dataText = lines
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    if (!dataText) return;
    let payload: any;
    try {
      payload = JSON.parse(dataText);
    } catch {
      return;
    }
    if (event === 'status' && typeof payload?.label === 'string') {
      options.onStatus?.(payload.label);
    } else if (event === 'delta' && typeof payload?.text === 'string') {
      accumulated += payload.text;
      options.onDelta?.(payload.text);
    } else if (event === 'cards' && Array.isArray(payload?.cards)) {
      cards = payload.cards.map(cleanCard).filter((card: AiCard | null): card is AiCard => Boolean(card));
      options.onCards?.(cards);
    } else if (event === 'error') {
      streamError = typeof payload?.message === 'string' ? payload.message : 'Cinema Assistant could not answer right now.';
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let separator = buffer.indexOf('\n\n');
    while (separator !== -1) {
      const block = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      if (block.trim()) handleBlock(block);
      separator = buffer.indexOf('\n\n');
    }
  }
  buffer += decoder.decode().replace(/\r\n/g, '\n');
  if (buffer.trim()) handleBlock(buffer);

  if (streamError) throw new Error(streamError);
  return { text: accumulated.trim(), cards };
};
