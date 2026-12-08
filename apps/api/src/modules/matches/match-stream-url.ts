import { isHttpsUrl } from '@kamito/shared';
import { parseVideoUrl, type VideoProvider } from '../videos/video-url-parser.js';

export interface MatchStream {
  /** Normalized link that is stored and shown. */
  url: string;
  /** Embeddable provider data; null for link-only hosts. */
  embed: { provider: VideoProvider; embedId: string } | null;
}

/** Stored length cap (Match_streamUrl_length_check); normalization percent-encodes non-ASCII, so it is checked on the result. */
const MAX_STORED_LENGTH = 2048;
/** Hosts that open in a new tab and are never framed (no CSP entry exists for them). */
const LINK_ONLY_HOSTS = new Set(['tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com']);
const YOUTUBE_HOSTS = new Set(['youtube.com', 'm.youtube.com']);
const YOUTUBE_LIVE_PATH = /^\/live\/([A-Za-z0-9_-]{6,32})\/?$/;
/** Channel "live now" link: shown as a plain link, the video id is unknown until the broadcast starts. */
const YOUTUBE_CHANNEL_LIVE_PATH = /^\/@[\p{L}\p{N}._-]{1,100}\/live\/?$/u;
const FACEBOOK_LIVE_PATH = /^\/watch\/live\/?$/;
/** What "Share, Copy link" produces on Facebook; resolves server-side, so it cannot be embedded. */
const FACEBOOK_SHARE_PATH = /^\/share\/(?:v|r)\/[A-Za-z0-9_-]{4,64}\/?$/;

/** `url.pathname` is percent-encoded; decode the handle before matching so non-ASCII handles work (a decoded `/` inside the handle is still refused by the pattern). */
function isChannelLivePath(pathname: string): boolean {
  try {
    return YOUTUBE_CHANNEL_LIVE_PATH.test(decodeURIComponent(pathname));
  } catch {
    return false;
  }
}

const linkOnly = (url: URL): MatchStream => ({ url: url.toString(), embed: null });

function classify(url: URL, host: string, value: string, allowedHosts?: string): MatchStream | null {
  if (LINK_ONLY_HOSTS.has(host)) return linkOnly(url);
  if (YOUTUBE_HOSTS.has(host) && isChannelLivePath(url.pathname)) return linkOnly(url);
  if (host === 'facebook.com' && FACEBOOK_SHARE_PATH.test(url.pathname)) return linkOnly(url);
  const live = YOUTUBE_HOSTS.has(host) ? YOUTUBE_LIVE_PATH.exec(url.pathname) : null;
  const fbLiveId = host === 'facebook.com' && FACEBOOK_LIVE_PATH.test(url.pathname) ? url.searchParams.get('v') : null;
  const source = live ? `https://www.youtube.com/watch?v=${live[1]}` : fbLiveId ? `https://www.facebook.com/watch?v=${encodeURIComponent(fbLiveId)}` : value;
  const parsed = parseVideoUrl(source, allowedHosts);
  return parsed ? { url: parsed.normalizedUrl, embed: { provider: parsed.provider, embedId: parsed.embedId } } : null;
}

/**
 * Validates a desk-pasted stream link. Embeds reuse `parseVideoUrl` (same allow-list as the Videos CMS);
 * YouTube `/live/<id>` and Facebook `/watch/live/?v=<id>` are rewritten to watch URLs first. Returns null for anything unsafe or unsupported.
 */
export function parseMatchStream(value: string, allowedHosts?: string): MatchStream | null {
  if (!isHttpsUrl(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.port) return null;
  const rawHost = url.hostname.toLowerCase();
  // www. prefixes only the main hosts; the short-link hosts (vm., vt.) have no www form.
  if (/^www\.v[mt]\.tiktok\.com$/.test(rawHost)) return null;
  const result = classify(url, rawHost.replace(/^www\./, ''), value, allowedHosts);
  return result && result.url.length <= MAX_STORED_LENGTH ? result : null;
}
