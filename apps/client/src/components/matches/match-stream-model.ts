import type { PublicMatchDetail, PublicMatchStream, PublicVideo } from '@kamito/shared';

export interface StreamCopy {
  watchLive: string;
  watchVideo: string;
}

/** An unfinished match (scheduled or live) invites to watch live; a finished one points at the recorded video. */
export const streamActionLabel = (status: PublicMatchDetail['status'], copy: StreamCopy): string => (status === 'OFFICIAL' ? copy.watchVideo : copy.watchLive);

/**
 * The shape `VideoEmbedFacade` renders. Null for link-only hosts (TikTok), which never get an iframe.
 * The facade builds its iframe URL only for YouTube and Facebook, the two origins in the CSP `frame-src`.
 */
export function streamAsVideo(stream: PublicMatchStream, title: string): PublicVideo | null {
  if (!stream.embed) return null;
  return {
    slug: `match-stream-${stream.embed.embedId}`,
    title,
    titleEn: null,
    provider: stream.embed.provider,
    embedId: stream.embed.embedId,
    url: stream.url,
    thumbnailUrl: null,
    durationText: null,
    durationTextEn: null,
    publishedAt: '',
    eventSlug: null,
  };
}
