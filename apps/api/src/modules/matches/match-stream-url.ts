import { isHttpsUrl } from '@kamito/shared';
import { parseVideoUrl, type VideoProvider } from '../videos/video-url-parser.js';

export interface MatchStream {
  /** Normalized link that is stored and shown. */
  url: string;
  /** Embeddable provider data; null for link-only hosts. */
  embed: { provider: VideoProvider; embedId: string } | null;
}

/** Hosts that open in a new tab and are never framed (no CSP entry exists for them). */
const LINK_ONLY_HOSTS = new Set(['tiktok.com', 'vt.tiktok.com']);
const YOUTUBE_HOSTS = new Set(['youtube.com', 'm.youtube.com']);
const LIVE_PATH = /^\/live\/([A-Za-z0-9_-]{6,32})$/;

/**
 * Validates a desk-pasted stream link. Embeds reuse `parseVideoUrl` (same allow-list as the Videos CMS);
 * YouTube `/live/<id>` is rewritten to a watch URL first. Returns null for anything unsafe or unsupported.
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
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (LINK_ONLY_HOSTS.has(host)) return { url: url.toString(), embed: null };
  const live = YOUTUBE_HOSTS.has(host) ? LIVE_PATH.exec(url.pathname) : null;
  const parsed = parseVideoUrl(live ? `https://www.youtube.com/watch?v=${live[1]}` : value, allowedHosts);
  return parsed ? { url: parsed.normalizedUrl, embed: { provider: parsed.provider, embedId: parsed.embedId } } : null;
}
