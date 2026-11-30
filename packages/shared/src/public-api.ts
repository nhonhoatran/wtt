/** Global route prefix of the API (no leading slash, as Nest expects). */
export const API_GLOBAL_PREFIX = 'api/v1';
export const PUBLIC_API_SEGMENT = 'public';

/** Technical path/cache-key bound; includes composed catalog codes (40 + separator + 40), and forbids traversal dots. */
export const PUBLIC_URL_PART_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** Header carrying SSR_INTERNAL_SECRET from the client's server renderer to the public API. */
export const SSR_SECRET_HEADER = 'x-internal-secret';
/** Header carrying REVALIDATE_SECRET from the worker to the client's /api/revalidate. */
export const REVALIDATE_SECRET_HEADER = 'x-revalidate-secret';
/** Admin polling marker on GET/HEAD: the API reads the session but does not extend its idle window. */
export const ADMIN_BACKGROUND_HEADER = 'x-kamito-background';
/** Upper bound of tags in one revalidate call; the worker splits nothing, so payloads above it are permanent errors. */
export const REVALIDATE_MAX_TAGS = 200;
