const MAX_SLUG_LENGTH = 80;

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

export const mediaSlug = (name: unknown, year?: unknown): string => {
  const slug = slugify(name);
  const cleanYear = String(year ?? '').trim();
  return slug && /^\d{4}$/.test(cleanYear) ? `${slug}-${cleanYear}` : slug;
};

export const readIdSegment = (segment: string | undefined | null): string => {
  const raw = decodeURIComponent(String(segment ?? '').trim());
  return /^\d+$/.test(raw) ? raw : '';
};

export const readNameSlug = (segment: string | undefined | null): string =>
  decodeURIComponent(String(segment ?? '').trim()).toLowerCase();

export const readMediaId = readIdSegment;

export const readDocumentId = (segment: string | undefined | null): string =>
  decodeURIComponent(String(segment ?? '').trim());

export const readMemberUid = readDocumentId;

const pathWithSlug = (prefix: string, slug: string): string => (slug ? `${prefix}/${slug}` : '');

export const moviePath = (title: unknown, year?: unknown): string =>
  pathWithSlug('/film', mediaSlug(title, year));

export const tvPath = (name: unknown, year?: unknown): string =>
  pathWithSlug('/series', mediaSlug(name, year));

export const mediaRoutePath = (mediaType: unknown, id: unknown): string => {
  if (mediaType === 'person' || mediaType === 'talent') return `/talent/${id}`;
  if (mediaType === 'tv' || mediaType === 'series') return `/series/${id}`;
  return `/film/${id}`;
};

export const talentPath = (name: unknown): string => pathWithSlug('/talent', slugify(name));

export const talentConnectionsPath = (name: unknown): string => {
  const base = talentPath(name);
  return base ? `${base}/connections` : '';
};

export const memberPath = (name: unknown): string => pathWithSlug('/members', slugify(name));

export const franchisePath = (name: unknown): string => pathWithSlug('/franchise', slugify(name));

export const sharedListPath = (ownerName: unknown, listName: unknown): string => {
  const owner = slugify(ownerName);
  const list = slugify(listName);
  return owner && list ? `/shared-list/${owner}/${list}` : '';
};
