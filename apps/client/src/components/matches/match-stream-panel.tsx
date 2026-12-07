import type { PublicMatchDetail, PublicMatchStream } from '@kamito/shared';
import type { Dictionary } from '../../i18n/get-dictionary';
import { VideoEmbedFacade } from '../content/video-embed-facade';
import { streamActionLabel, streamAsVideo } from './match-stream-model';
import styles from './match-stream-panel.module.css';

interface MatchStreamPanelProps {
  stream: PublicMatchStream;
  status: PublicMatchDetail['status'];
  /** Names the embedded player for assistive technology. */
  title: string;
  t: Dictionary;
}

const EXTERNAL_LINK = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** Watch link of the match: a click-to-load player for YouTube and Facebook, a plain external button for TikTok. */
export function MatchStreamPanel({ stream, status, title, t }: MatchStreamPanelProps) {
  const copy = t.match.stream;
  const action = streamActionLabel(status, copy);
  const video = streamAsVideo(stream, title);
  return (
    <section className={styles.panel} aria-label={action}>
      {stream.label && <p className={styles.label}>{stream.label}</p>}
      {video ? (
        <>
          <VideoEmbedFacade video={video} label={action} />
          <a className={styles.fallback} href={stream.url} {...EXTERNAL_LINK}>
            {copy.openExternal}
            <span className="visually-hidden"> ({stream.embed?.provider})</span>
          </a>
        </>
      ) : (
        <a className="btn-primary" href={stream.url} {...EXTERNAL_LINK}>
          {action}
          <svg className={styles.glyph} viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 2.5h4.5V7M13.5 2.5 7 9M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3" />
          </svg>
        </a>
      )}
    </section>
  );
}
