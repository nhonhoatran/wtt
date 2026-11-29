export type PublicMailKind = 'VERIFY_EMAIL' | 'RESET_PASSWORD';
export type PublicMailLocale = 'vi' | 'en';

export interface RenderedPublicMail {
  subject: string;
  text: string;
  html: string;
}

const ROUTE: Record<PublicMailKind, string> = { VERIFY_EMAIL: 'verify-email', RESET_PASSWORD: 'reset-password' };

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);

/** Token goes in the URL fragment so it never reaches the client server logs or Referer. */
export function buildPublicMailLink(siteUrl: string, locale: PublicMailLocale, kind: PublicMailKind, token: string): string {
  return `${siteUrl.replace(/\/+$/, '')}/${locale}/${ROUTE[kind]}#token=${encodeURIComponent(token)}`;
}

interface Copy {
  subject: string;
  greeting: string;
  intro: string;
  cta: string;
  validity: string;
  ignore: string;
}

const COPY: Record<PublicMailLocale, Record<PublicMailKind, Copy>> = {
  vi: {
    VERIFY_EMAIL: {
      subject: 'Xác minh địa chỉ email của bạn',
      greeting: 'Xin chào,',
      intro: 'Cảm ơn bạn đã đăng ký tài khoản. Vui lòng xác minh email bằng liên kết bên dưới.',
      cta: 'Xác minh email',
      validity: 'Liên kết có hiệu lực trong 24 giờ.',
      ignore: 'Nếu bạn không yêu cầu, hãy bỏ qua email này.',
    },
    RESET_PASSWORD: {
      subject: 'Đặt lại mật khẩu của bạn',
      greeting: 'Xin chào,',
      intro: 'Chúng tôi nhận được yêu cầu đặt lại mật khẩu. Dùng liên kết bên dưới để chọn mật khẩu mới.',
      cta: 'Đặt lại mật khẩu',
      validity: 'Liên kết có hiệu lực trong 1 giờ.',
      ignore: 'Nếu bạn không yêu cầu, hãy bỏ qua email này; mật khẩu của bạn sẽ không thay đổi.',
    },
  },
  en: {
    VERIFY_EMAIL: {
      subject: 'Verify your email address',
      greeting: 'Hello,',
      intro: 'Thanks for creating an account. Please verify your email using the link below.',
      cta: 'Verify email',
      validity: 'This link is valid for 24 hours.',
      ignore: 'If you did not request this, you can ignore this email.',
    },
    RESET_PASSWORD: {
      subject: 'Reset your password',
      greeting: 'Hello,',
      intro: 'We received a request to reset your password. Use the link below to choose a new one.',
      cta: 'Reset password',
      validity: 'This link is valid for 1 hour.',
      ignore: 'If you did not request this, you can ignore this email; your password will not change.',
    },
  },
};

export function renderPublicMail(kind: PublicMailKind, locale: PublicMailLocale, link: string): RenderedPublicMail {
  const copy = COPY[locale][kind];
  const text = [copy.greeting, '', copy.intro, '', link, '', copy.validity, copy.ignore].join('\n');
  const html = [
    '<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.5;color:#111">',
    `<p>${escapeHtml(copy.greeting)}</p>`,
    `<p>${escapeHtml(copy.intro)}</p>`,
    `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#111;color:#fff;text-decoration:none;border-radius:4px">${escapeHtml(copy.cta)}</a></p>`,
    `<p>${escapeHtml(copy.validity)}<br>${escapeHtml(copy.ignore)}</p>`,
    '</body></html>',
  ].join('');
  return { subject: copy.subject, text, html };
}
