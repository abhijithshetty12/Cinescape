let lastHapticAt = 0;

export const haptic = (duration = 8) => {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const now = Date.now();
  if (now - lastHapticAt < 40) return;
  lastHapticAt = now;
  try { navigator.vibrate(duration); } catch { }
};

type ToastTone = 'success' | 'error' | 'info' | 'delete';

let audioCtx: AudioContext | null = null;
let lastSoundAt = 0;

const getAudio = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try { audioCtx = new Ctor(); } catch { return null; }
  }
  if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => undefined);
  return audioCtx;
};

const projectorTick = (ctx: AudioContext, start: number) => {
  try {
    const frames = Math.floor(ctx.sampleRate * 0.035);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frames, 3);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.055, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.035);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(start);
    source.stop(start + 0.04);
  } catch { }
};

const chimeNote = (ctx: AudioContext, freq: number, start: number, duration: number, peak: number) => {
  try {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    overtone.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    overtone.frequency.setValueAtTime(freq * 2, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(peak * 0.18, start);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.6);
    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    overtone.start(start);
    osc.stop(start + duration + 0.02);
    overtone.stop(start + duration + 0.02);
  } catch { }
};

const TONES: Record<ToastTone, { notes: number[]; gap: number; peak: number }> = {
  success: { notes: [783.99, 1174.66], gap: 0.085, peak: 0.075 },
  error: { notes: [392, 293.66], gap: 0.1, peak: 0.07 },
  info: { notes: [880], gap: 0.08, peak: 0.06 },
  delete: { notes: [523.25, 392], gap: 0.07, peak: 0.06 },
};

export const playToastSound = (tone: ToastTone = 'success') => {
  const now = Date.now();
  if (now - lastSoundAt < 140) return;
  lastSoundAt = now;
  const ctx = getAudio();
  if (!ctx) return;
  const base = ctx.currentTime + 0.01;
  projectorTick(ctx, base);
  projectorTick(ctx, base + 0.05);
  const { notes, gap, peak } = TONES[tone] || TONES.success;
  notes.forEach((freq, index) => chimeNote(ctx, freq, base + 0.04 + index * gap, 0.42, peak));
};
