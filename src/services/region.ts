export type CountryOption = {
    code: string;
    name: string;
    flag: string;
};

export const COUNTRY_OPTIONS: CountryOption[] = [
    { code: 'IN', name: 'India', flag: '🇮🇳' },
    { code: 'US', name: 'United States', flag: '🇺🇸' },
    { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
    { code: 'CA', name: 'Canada', flag: '🇨🇦' },
    { code: 'AU', name: 'Australia', flag: '🇦🇺' },
    { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪' },
    { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦' },
    { code: 'SG', name: 'Singapore', flag: '🇸🇬' },
    { code: 'MY', name: 'Malaysia', flag: '🇲🇾' },
    { code: 'ID', name: 'Indonesia', flag: '🇮🇩' },
    { code: 'PH', name: 'Philippines', flag: '🇵🇭' },
    { code: 'PK', name: 'Pakistan', flag: '🇵🇰' },
    { code: 'BD', name: 'Bangladesh', flag: '🇧🇩' },
    { code: 'LK', name: 'Sri Lanka', flag: '🇱🇰' },
    { code: 'NP', name: 'Nepal', flag: '🇳🇵' },
    { code: 'DE', name: 'Germany', flag: '🇩🇪' },
    { code: 'FR', name: 'France', flag: '🇫🇷' },
    { code: 'ES', name: 'Spain', flag: '🇪🇸' },
    { code: 'IT', name: 'Italy', flag: '🇮🇹' },
    { code: 'NL', name: 'Netherlands', flag: '🇳🇱' },
    { code: 'BE', name: 'Belgium', flag: '🇧🇪' },
    { code: 'AT', name: 'Austria', flag: '🇦🇹' },
    { code: 'CH', name: 'Switzerland', flag: '🇨🇭' },
    { code: 'SE', name: 'Sweden', flag: '🇸🇪' },
    { code: 'NO', name: 'Norway', flag: '🇳🇴' },
    { code: 'DK', name: 'Denmark', flag: '🇩🇰' },
    { code: 'FI', name: 'Finland', flag: '🇫🇮' },
    { code: 'PL', name: 'Poland', flag: '🇵🇱' },
    { code: 'PT', name: 'Portugal', flag: '🇵🇹' },
    { code: 'IE', name: 'Ireland', flag: '🇮🇪' },
    { code: 'GR', name: 'Greece', flag: '🇬🇷' },
    { code: 'CZ', name: 'Czechia', flag: '🇨🇿' },
    { code: 'JP', name: 'Japan', flag: '🇯🇵' },
    { code: 'KR', name: 'South Korea', flag: '🇰🇷' },
    { code: 'CN', name: 'China', flag: '🇨🇳' },
    { code: 'TH', name: 'Thailand', flag: '🇹🇭' },
    { code: 'VN', name: 'Vietnam', flag: '🇻🇳' },
    { code: 'TR', name: 'Türkiye', flag: '🇹🇷' },
    { code: 'IL', name: 'Israel', flag: '🇮🇱' },
    { code: 'EG', name: 'Egypt', flag: '🇪🇬' },
    { code: 'ZA', name: 'South Africa', flag: '🇿🇦' },
    { code: 'NG', name: 'Nigeria', flag: '🇳🇬' },
    { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
    { code: 'MX', name: 'Mexico', flag: '🇲🇽' },
    { code: 'AR', name: 'Argentina', flag: '🇦🇷' },
    { code: 'CL', name: 'Chile', flag: '🇨🇱' },
    { code: 'CO', name: 'Colombia', flag: '🇨🇴' },
    { code: 'PE', name: 'Peru', flag: '🇵🇪' },
    { code: 'NZ', name: 'New Zealand', flag: '🇳🇿' },
    { code: 'RU', name: 'Russia', flag: '🇷🇺' },
    { code: 'UA', name: 'Ukraine', flag: '🇺🇦' },
];

const STORAGE_KEY = 'cinescape:watch-region';
const REGION_EVENT = 'cinescape:region-changed';

const isSupported = (code: string) => COUNTRY_OPTIONS.some((country) => country.code === code);

const detectRegion = () => {
    if (typeof navigator === 'undefined') return 'IN';
    const languages = [navigator.language, ...(navigator.languages || [])].filter(Boolean);
    for (const language of languages) {
        const match = String(language).match(/[-_]([A-Za-z]{2})\b/);
        const code = match?.[1]?.toUpperCase();
        if (code && isSupported(code)) return code;
    }
    return 'IN';
};

export const getWatchRegion = () => {
    if (typeof window === 'undefined') return 'IN';
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        if (stored && isSupported(stored.toUpperCase())) return stored.toUpperCase();
    } catch {
    }
    return detectRegion();
};

export const setWatchRegion = (code: string) => {
    const next = isSupported(code.toUpperCase()) ? code.toUpperCase() : 'IN';
    if (typeof window !== 'undefined') {
        try {
            window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
        }
        window.dispatchEvent(new CustomEvent(REGION_EVENT, { detail: next }));
    }
    return next;
};

export const subscribeWatchRegion = (listener: (code: string) => void) => {
    if (typeof window === 'undefined') return () => undefined;
    const handler = () => listener(getWatchRegion());
    const customHandler = (event: Event) => {
        const detail = (event as CustomEvent<string>).detail;
        listener(detail || getWatchRegion());
    };
    window.addEventListener('storage', handler);
    window.addEventListener(REGION_EVENT, customHandler);
    return () => {
        window.removeEventListener('storage', handler);
        window.removeEventListener(REGION_EVENT, customHandler);
    };
};

export const countryOption = (code: string) => {
    const normalized = (code || '').toUpperCase();
    return COUNTRY_OPTIONS.find((country) => country.code === normalized) || { code: normalized || 'IN', name: normalized || 'India', flag: '🌍' };
};

export const countryFlagUrl = (code: string) =>
    `https://flagcdn.com/${(code || 'in').trim().toLowerCase()}.svg`;

export const countryLabel = (code: string) => {
    const country = countryOption(code);
    return `${country.flag} ${country.name}`;
};
