const MAX_SLUG_LENGTH = 80;

/** Turn a title or name into a URL-safe slug: "Spider-Man: No Way Home" -> "spider-man-no-way-home". */
export const slugify = (value: unknown): string =>
  String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '');

/** Readable slug for a title: "Inception" + "2010" -> "inception-2010". */
export const mediaSlug = (name: unknown, year?: unknown): string => {
  const slug = slugify(name);
  const cleanYear = String(year ?? '').trim();
  return slug && /^\d{4}$/.test(cleanYear) ? `${slug}-${cleanYear}` : slug;
};

/**
 * A pure numeric segment is a legacy id-based URL (`/movie/27205`).
 * Name slugs always carry a title, so they are never all digits (`1917-2019`).
 */
export const readIdSegment = (segment: string | undefined | null): string => {
  const raw = decodeURIComponent(String(segment ?? '').trim());
  return /^\d+$/.test(raw) ? raw : '';
};

/** The readable part of a route segment, e.g. `inception-2010`. */
export const readNameSlug = (segment: string | undefined | null): string =>
  decodeURIComponent(String(segment ?? '').trim()).toLowerCase();

/** Kept for older call sites that only read the numeric id. */
export const readMediaId = readIdSegment;

/** Read an opaque document id out of a route segment (legacy `:id` routes). */
export const readDocumentId = (segment: string | undefined | null): string =>
  decodeURIComponent(String(segment ?? '').trim());

/** Read a member uid out of a route segment (legacy `:uid` routes). */
export const readMemberUid = readDocumentId;

const pathWithSlug = (prefix: string, slug: string): string => (slug ? `${prefix}/${slug}` : '');

export const moviePath = (title: unknown, year?: unknown): string =>
  pathWithSlug('/movie', mediaSlug(title, year));

export const tvPath = (name: unknown, year?: unknown): string =>
  pathWithSlug('/tv', mediaSlug(name, year));

export const talentPath = (name: unknown): string => pathWithSlug('/talent', slugify(name));

export const talentConnectionsPath = (name: unknown): string => {
  const base = talentPath(name);
  return base ? `${base}/connections` : '';
};

export const memberPath = (name: unknown): string => pathWithSlug('/members', slugify(name));

export const sharedListPath = (ownerName: unknown, listName: unknown): string => {
  const owner = slugify(ownerName);
  const list = slugify(listName);
  return owner && list ? `/shared-list/${owner}/${list}` : '';
};
