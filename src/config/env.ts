/**
 * Central place for configuration that comes from environment variables.
 * Values are defined in `.env` (never committed) — see `.env.example`.
 */

// Create React App only exposes variables prefixed with REACT_APP_.
export const TMDB_API_KEY = process.env.REACT_APP_TMDB_API_KEY ?? '';

export const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
export const TMDB_IMAGE_BASE_URL = 'https://image.tmdb.org/t/p';
