export type PlayerSource =
  | "cinelite"
  | "vidapi"
  | "cinesrc"
  | "vidking"
  | "vsembed"
  | "vidsrc"
  | "twoembed"
  | "vidlink"
  | "vidly"
  | "vidy"
  | "vidrift"
  | "streamrip";

export interface MovieEmbedUrls {
  cinelite: string;
  vidapi: string;
  cinesrc: string;
  vidking: string;
  vsembed: string | null;
  vidsrc: string;
  twoembed: string;
  vidlink: string;
  vidly: string;
  vidy: string;
  vidrift: string;
  streamrip: string;
}

export interface TvEmbedUrls {
  cinelite: string;
  vidapi: string;
  cinesrc: string;
  vidking: string | null;
  vsembed: string | null;
  vidsrc: string;
  twoembed: string;
  vidlink: string;
  vidly: string;
  vidy: string;
  vidrift: string;
  streamrip: string;
}

export function getMovieEmbedUrls(
  tmdbId: string,
  imdbId?: string | null,
  progress?: number,
  dsLang?: string,
): MovieEmbedUrls {
  const progressParam =
    progress !== undefined && progress > 0
      ? `&progress=${Math.floor(progress)}`
      : "";
  const timeParam =
    progress !== undefined && progress > 0 ? `&t=${Math.floor(progress)}` : "";
  const resumeParam =
    progress !== undefined && progress > 0
      ? `resumeAt=${Math.floor(progress)}`
      : "";
  const subtitleParam = dsLang
    ? `ds_lang=${dsLang}&lang=${dsLang}`
    : "ds_lang=en&lang=en";

  const vidapiParams = [
    "color=%23FF0000",
    "title=1",
    "poster=1",
    "showTitle=1",
    "controls=1",
    "overlay=1",
    "thumbnail=1",
    resumeParam,
    subtitleParam,
  ]
    .filter(Boolean)
    .join("&");

  const cineliteParams = [
    "theme=red",
    "suggestionui=false",
    "quality=1080p",
    timeParam,
  ]
    .filter(Boolean)
    .join("&");

  return {
    cinelite: `https://embed.cinelite.xyz/${tmdbId}?${cineliteParams}`,
    vidapi: `https://vaplayer.ru/embed/movie/${tmdbId}?${vidapiParams}`,
    cinesrc: `https://cinesrc.st/embed/movie/${tmdbId}?${["color=%23ff0000", "quality=1080p", "continueprompt=1", timeParam].filter(Boolean).join("&")}`,
    vidking: `https://www.vidking.net/embed/movie/${tmdbId}?color=fa003f&nextEpisode=true&episodeSelector=true`,
    vsembed: imdbId ? `https://vsembed.ru/embed/movie/${imdbId}` : null,
    vidsrc: `https://vidsrc.sbs/embed/movie/${tmdbId}`,
    twoembed: `https://www.2embed.cc/embed/${tmdbId}`,
    vidlink: `https://vidlink.pro/movie/${tmdbId}`,
    vidly: `https://vidly.pro/movie/${tmdbId}?color=fa003f&audioPicker=1&theme=aurora`,
    vidy: `https://www.vidy.st/movie/${tmdbId}?color=fa003f${progressParam}`,
    vidrift: `https://embed.vidrift.net/embed/movie/${tmdbId}?brandColor=fa003f&download=1&autoplay=1`,
    streamrip: `https://streamrip.fun/movie/${tmdbId}`,
  };
}

export function getTvEmbedUrls(
  tmdbId: string,
  season: number,
  episode: number,
  imdbId?: string | null,
  progress?: number,
  dsLang?: string,
): TvEmbedUrls {
  const progressParam =
    progress !== undefined && progress > 0
      ? `&progress=${Math.floor(progress)}`
      : "";
  const timeParam =
    progress !== undefined && progress > 0 ? `&t=${Math.floor(progress)}` : "";
  const resumeParam =
    progress !== undefined && progress > 0
      ? `resumeAt=${Math.floor(progress)}`
      : "";
  const subtitleParam = dsLang
    ? `ds_lang=${dsLang}&lang=${dsLang}`
    : "ds_lang=en&lang=en";

  const vidapiParams = [resumeParam, subtitleParam].filter(Boolean).join("&");

  const cineliteParams = [
    "theme=blue",
    "suggestionui=false",
    "quality=1080p",
    timeParam,
  ]
    .filter(Boolean)
    .join("&");

  return {
    cinelite: `https://embed.cinelite.xyz/${tmdbId}/${season}/${episode}?${cineliteParams}`,
    vidapi: `https://vaplayer.ru/embed/tv/${tmdbId}/${season}/${episode}?${vidapiParams}`,
    cinesrc: `https://cinesrc.st/embed/tv/${tmdbId}?${["s=" + season, "e=" + episode, "color=%23ff0000", "quality=1080p", "continueprompt=1", timeParam].filter(Boolean).join("&")}`,
    vidking: `https://www.vidking.net/embed/tv/${tmdbId}/${season}/${episode}?color=fa003f&nextEpisode=true&episodeSelector=true`,
    vsembed: imdbId
      ? `https://vsembed.ru/embed/tv/${imdbId}/${season}/${episode}`
      : null,
    vidsrc: `https://vidsrc.mov/embed/tv/${tmdbId}/${season}/${episode}`,
    twoembed: `https://www.2embed.cc/embedtv/${tmdbId}&s=${season}&e=${episode}`,
    vidlink: `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}`,
    vidly: `https://vidly.pro/tv/${tmdbId}/${season}/${episode}?color=fa003f&audioPicker=1&theme=aurora&nextEpisode=1&episodeSelector=1`,
    vidy: `https://www.vidy.st/tv/${tmdbId}/${season}/${episode}?color=fa003f&nextEpisode=true&episodeSelector=true${progressParam}`,
    vidrift: `https://embed.vidrift.net/embed/tv/${tmdbId}/${season}/${episode}?brandColor=fa003f&download=1&autoplay=1`,
    streamrip: `https://streamrip.fun/tv/${tmdbId}/${season}/${episode}`,
  };
}
