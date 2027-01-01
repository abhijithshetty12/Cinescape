import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

type AmbientPalette = { primary: string; secondary: string; tertiary: string };

export type AmbientState = { src: string | null; palette: AmbientPalette | null };

let currentAmbient: AmbientState | null = null;
const ambientListeners = new Set<(state: AmbientState | null) => void>();

const emitAmbient = (state: AmbientState | null) => {
  currentAmbient = state;
  ambientListeners.forEach((listener) => listener(state));
};

export const subscribeAmbient = (listener: (state: AmbientState | null) => void) => {
  ambientListeners.add(listener);
  return () => { ambientListeners.delete(listener); };
};

export const getAmbientSnapshot = () => currentAmbient;

const AMBIENT_FALLBACK: AmbientPalette = { primary: '218 55% 26%', secondary: '22 48% 22%', tertiary: '268 42% 22%' };

const hashAmbientPalette = (seed: string): AmbientPalette => {
  const clean = seed.trim().toLowerCase();
  if (!clean) return AMBIENT_FALLBACK;
  let hash = 0;
  for (let index = 0; index < clean.length; index += 1) hash = (hash * 31 + clean.charCodeAt(index)) % 360;
  const hue = (hash + 14) % 360;
  return {
    primary: `${hue} 58% 26%`,
    secondary: `${(hue + 42) % 360} 50% 22%`,
    tertiary: `${(hue + 190) % 360} 46% 20%`,
  };
};

const rgbHue = (r: number, g: number, b: number) => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return null;
  const delta = max - min;
  let h = 0;
  if (max === r) h = (g - b) / delta + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  const l = (max + min) / 2;
  const s = delta / (1 - Math.abs(2 * l - 1));
  return { h: (((h * 60) % 360) + 360) % 360, s, l };
};

const paletteFromImage = (src: string) => new Promise<AmbientPalette | null>((resolve) => {
  if (!src || typeof document === 'undefined') {
    resolve(null);
    return;
  }
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.decoding = 'async';
  image.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 72;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) {
        resolve(null);
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const weights = new Array(36).fill(0);
      const saturations = new Array(36).fill(0);
      const lightness = new Array(36).fill(0);
      for (let index = 0; index < data.length; index += 4) {
        const r = data[index] / 255;
        const g = data[index + 1] / 255;
        const b = data[index + 2] / 255;
        const hsl = rgbHue(r, g, b);
        if (!hsl || hsl.l < 0.06 || hsl.l > 0.95) continue;
        const bin = Math.floor(hsl.h / 10) % 36;
        const weight = (0.2 + hsl.s) * (1 - Math.abs(hsl.l - 0.5));
        weights[bin] += weight;
        saturations[bin] += hsl.s * weight;
        lightness[bin] += hsl.l * weight;
      }
      const ranked = weights
        .map((weight, bin) => ({ bin, weight, s: weight ? saturations[bin] / weight : 0, l: weight ? lightness[bin] / weight : 0 }))
        .filter((entry) => entry.weight > 0)
        .sort((a, b) => b.weight - a.weight);
      if (!ranked.length) {
        resolve(null);
        return;
      }
      const pick = (used: number[]) => ranked.find((entry) => used.every((hue) => {
        const diff = Math.abs(entry.bin * 10 - hue);
        return Math.min(diff, 360 - diff) > 28;
      })) || ranked[0];
      const first = ranked[0];
      const second = pick([first.bin * 10]);
      const third = pick([first.bin * 10, second.bin * 10]);
      const tone = (entry: typeof first, index: number) => {
        const hue = (entry.bin * 10 + 5) % 360;
        const saturation = Math.round(Math.min(78, Math.max(46, (entry.s + 0.22) * 100 - index * 4)));
        const light = Math.round(Math.min(32, Math.max(18, 20 + entry.l * 16 - index * 2)));
        return `${hue} ${saturation}% ${light}%`;
      };
      resolve({ primary: tone(first, 0), secondary: tone(second, 1), tertiary: tone(third, 2) });
    } catch {
      resolve(null);
    }
  };
  image.onerror = () => resolve(null);
  image.src = src;
});

const AmbientBackground = ({ src, seed = '', backdropSrc = null }: { src: string | null; seed?: string; backdropSrc?: string | null }) => {
  const reduced = useReducedMotion();
  const navSrc = backdropSrc || src;
  const [palette, setPalette] = useState<AmbientPalette | null>(() => (src ? null : hashAmbientPalette(seed)));

  useEffect(() => {
    let alive = true;
    const applyVars = (next: AmbientPalette | null) => {
      const root = document.documentElement;
      if (next) {
        root.style.setProperty('--ambient-primary', next.primary);
        root.style.setProperty('--ambient-secondary', next.secondary);
      } else {
        root.style.removeProperty('--ambient-primary');
        root.style.removeProperty('--ambient-secondary');
      }
    };
    const seeded = src ? null : hashAmbientPalette(seed);
    setPalette(seeded);
    applyVars(seeded);
    if (!src) return () => { alive = false; applyVars(null); };
    void paletteFromImage(src)
      .then((next) => next || paletteFromImage(src.replace(/\/w\d+\//, '/w185/')))
      .then((next) => {
        if (!alive || !next) return;
        setPalette(next);
        applyVars(next);
      })
      .catch(() => undefined);
    return () => { alive = false; applyVars(null); };
  }, [src, seed]);

  useEffect(() => {
    let alive = true;
    emitAmbient(navSrc ? { src: navSrc, palette: null } : null);
    if (!navSrc) return () => { alive = false; };
    void paletteFromImage(navSrc)
      .then((next) => next || paletteFromImage(navSrc.replace(/\/w\d+\//, '/w780/')))
      .then((next) => {
        if (!alive || !next) return;
        emitAmbient({ src: navSrc, palette: next });
      })
      .catch(() => undefined);
    return () => { alive = false; emitAmbient(null); };
  }, [navSrc]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#050507]">
      {src && (
        <motion.img
          src={src}
          alt=""
          initial={false}
          animate={reduced ? undefined : {
            scale: [1.35, 1.46, 1.35],
            x: ['-1.5%', '1.5%', '-1.5%'],
            y: ['-1%', '1.2%', '-1%'],
          }}
          transition={reduced ? undefined : { duration: 26, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute inset-0 h-full w-full object-cover opacity-60 brightness-[0.72] blur-[90px] saturate-[1.75] transition-opacity duration-1000"
        />
      )}
      {palette && (
        <>
          <div
            className="absolute inset-0 transition-[background] duration-1000 ease-out"
            style={{
              background: `radial-gradient(110% 90% at 18% 8%, hsl(${palette.primary} / 0.55), transparent 62%), radial-gradient(95% 85% at 84% 16%, hsl(${palette.secondary} / 0.5), transparent 62%)`,
            }}
          />
          <motion.div
            className="absolute -left-[16%] -top-[18%] h-[70vh] w-[85vw] rounded-full opacity-50 blur-[120px] transition-colors duration-1000 ease-out sm:w-[58vw]"
            style={{ background: `hsl(${palette.primary} / 0.8)` }}
            animate={reduced ? undefined : {
              x: ['0%', '12%', '-6%', '0%'],
              y: ['0%', '8%', '-4%', '0%'],
              scale: [1, 1.12, 0.96, 1],
            }}
            transition={reduced ? undefined : { duration: 24, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            className="absolute -right-[14%] top-[-12%] h-[76vh] w-[90vw] rounded-full opacity-45 blur-[130px] transition-colors duration-1000 ease-out sm:w-[60vw]"
            style={{ background: `hsl(${palette.secondary} / 0.7)` }}
            animate={reduced ? undefined : {
              x: ['0%', '-14%', '4%', '0%'],
              y: ['0%', '10%', '2%', '0%'],
              scale: [1, 0.94, 1.14, 1],
            }}
            transition={reduced ? undefined : { duration: 30, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            className="absolute left-[22%] top-[26%] h-[50vh] w-[64vw] rounded-full opacity-35 blur-[140px] transition-colors duration-1000 ease-out sm:w-[44vw]"
            style={{ background: `hsl(${palette.tertiary} / 0.6)` }}
            animate={reduced ? undefined : {
              x: ['0%', '-10%', '10%', '0%'],
              y: ['0%', '-8%', '6%', '0%'],
              scale: [1, 1.18, 0.92, 1],
            }}
            transition={reduced ? undefined : { duration: 36, repeat: Infinity, ease: 'easeInOut' }}
          />
        </>
      )}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,6,8,0.32)_0%,rgba(5,6,8,0.48)_55%,rgba(4,4,5,0.72)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 h-[55vh] bg-gradient-to-t from-[#030304]/90 via-[#030304]/45 to-transparent" />
    </div>
  );
};

export default AmbientBackground;
