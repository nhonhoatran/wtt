import type { PublicMailLocale, RenderedPublicMail } from './public-mail-templates.js';

export type AccountNoticeStatus = 'APPROVED' | 'REJECTED' | 'EXPIRED';
type DecisionStatus = 'APPROVED' | 'REJECTED';

/** Only combinations that have copy exist, so an unknown one fails typecheck. */
export type NoticeSelector =
  | { kind: 'CLAIM'; status: DecisionStatus }
  | { kind: 'REGISTRATION'; status: AccountNoticeStatus };

export interface AccountNoticeContext {
  /** Link to the account page, built by the caller from PUBLIC_SITE_URL. */
  link: string;
  /** Registration mails only: public event / sub-event labels. */
  eventName?: string;
  subEventName?: string;
  /** BTC decision note: the only free text a notice may carry. */
  note?: string | null;
  /** Rejected registration that had been paid: adds the fixed refund line (no amount, no account). */
  refund?: boolean;
}

// Copy of the 2-line helper in public-mail-templates.ts (not exported there; auth mails stay untouched).
const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);

interface Copy {
  subject: string;
  intro: string;
  cta: string;
}

const COPY: Record<PublicMailLocale, { CLAIM: Record<DecisionStatus, Copy>; REGISTRATION: Record<AccountNoticeStatus, Copy> }> = {
  vi: {
    CLAIM: {
      APPROVED: {
        subject: 'Yêu cầu hồ sơ VĐV của bạn đã được duyệt',
        intro: 'Ban tổ chức đã duyệt yêu cầu hồ sơ vận động viên của bạn. Bạn có thể xem chi tiết trong tài khoản.',
        cta: 'Mở tài khoản',
      },
      REJECTED: {
        subject: 'Yêu cầu hồ sơ VĐV của bạn chưa được chấp nhận',
        intro: 'Ban tổ chức chưa chấp nhận yêu cầu hồ sơ vận động viên của bạn. Bạn có thể xem chi tiết trong tài khoản.',
        cta: 'Mở tài khoản',
      },
    },
    REGISTRATION: {
      APPROVED: {
        subject: 'Đăng ký thi đấu của bạn đã được duyệt',
        intro: 'Ban tổ chức đã duyệt đăng ký thi đấu của bạn.',
        cta: 'Xem đăng ký',
      },
      REJECTED: {
        subject: 'Đăng ký thi đấu chưa được chấp nhận',
        intro: 'Ban tổ chức chưa chấp nhận đăng ký thi đấu của bạn.',
        cta: 'Xem đăng ký',
      },
      EXPIRED: {
        subject: 'Đăng ký thi đấu đã hủy vì hết hạn chuyển khoản',
        intro: 'Ban tổ chức chưa nhận được lệ phí đúng hạn nên đăng ký thi đấu của bạn đã tự hủy. Bạn có thể đăng ký lại nếu giải còn nhận đăng ký. Nếu bạn đã chuyển khoản, hãy liên hệ ban tổ chức.',
        cta: 'Xem đăng ký',
      },
    },
  },
  en: {
    CLAIM: {
      APPROVED: {
        subject: 'Your player profile request was approved',
        intro: 'The organisers approved your player profile request. You can see the details in your account.',
        cta: 'Open account',
      },
      REJECTED: {
        subject: 'Your player profile request was not accepted',
        intro: 'The organisers did not accept your player profile request. You can see the details in your account.',
        cta: 'Open account',
      },
    },
    REGISTRATION: {
      APPROVED: {
        subject: 'Your tournament registration was approved',
        intro: 'The organisers approved your tournament registration.',
        cta: 'View registration',
      },
      REJECTED: {
        subject: 'Your tournament registration was not accepted',
        intro: 'The organisers did not accept your tournament registration.',
        cta: 'View registration',
      },
      EXPIRED: {
        subject: 'Your tournament registration was cancelled because the fee was not received in time',
        intro: 'The organisers did not receive the fee in time, so your tournament registration was cancelled automatically. You can register again while registration is open. If you already paid, please contact the organisers.',
        cta: 'View registration',
      },
    },
  },
};

const LABELS: Record<PublicMailLocale, { greeting: string; event: string; note: string; refund: string }> = {
  vi: { greeting: 'Xin chào,', event: 'Giải đấu', note: 'Ghi chú từ BTC', refund: 'Nếu bạn đã chuyển lệ phí, BTC sẽ liên hệ để hoàn tiền.' },
  en: { greeting: 'Hello,', event: 'Event', note: 'Note from the organisers', refund: 'If you paid the fee, the organisers will contact you about a refund.' },
};

export function renderAccountNotice(
  { kind, status }: NoticeSelector,
  locale: PublicMailLocale,
  ctx: AccountNoticeContext,
): RenderedPublicMail {
  const copy = (COPY[locale][kind] as Partial<Record<AccountNoticeStatus, Copy>>)[status];
  if (!copy) throw new Error(`no account notice copy for ${kind}_${status}`);
  const labels = LABELS[locale];
  const note = ctx.note?.trim() ? ctx.note.trim() : undefined;
  const eventLine = kind === 'REGISTRATION' && ctx.eventName
    ? `${labels.event}: ${ctx.eventName}${ctx.subEventName ? ` - ${ctx.subEventName}` : ''}`
    : undefined;

  const refund = kind === 'REGISTRATION' && status === 'REJECTED' && ctx.refund ? labels.refund : undefined;
  const text = [
    labels.greeting, '', copy.intro,
    ...(refund ? ['', refund] : []),
    ...(eventLine ? ['', eventLine] : []),
    ...(note ? ['', `${labels.note}:`, note] : []),
    '', ctx.link,
  ].join('\n');

  const html = [
    '<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.5;color:#111">',
    `<p>${escapeHtml(labels.greeting)}</p>`,
    `<p>${escapeHtml(copy.intro)}</p>`,
    refund ? `<p>${escapeHtml(refund)}</p>` : '',
    eventLine ? `<p>${escapeHtml(eventLine)}</p>` : '',
    note
      ? `<blockquote style="margin:0 0 16px;padding:8px 12px;border-left:3px solid #999"><strong>${escapeHtml(labels.note)}</strong><br>${escapeHtml(note).replace(/\r?\n/g, '<br>')}</blockquote>`
      : '',
    `<p><a href="${escapeHtml(ctx.link)}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;text-decoration:none;border-radius:4px">${escapeHtml(copy.cta)}</a></p>`,
    '</body></html>',
  ].join('');
  return { subject: copy.subject, text, html };
}
