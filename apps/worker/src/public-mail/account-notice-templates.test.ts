import { describe, expect, it } from 'vitest';
import { renderAccountNotice } from './account-notice-templates.js';

const link = 'https://site.test/vi/account';

describe('renderAccountNotice', () => {
  const subjects = {
    vi: {
      CLAIM_APPROVED: 'Yêu cầu hồ sơ VĐV của bạn đã được duyệt',
      CLAIM_REJECTED: 'Yêu cầu hồ sơ VĐV của bạn chưa được chấp nhận',
      REGISTRATION_APPROVED: 'Đăng ký thi đấu của bạn đã được duyệt',
      REGISTRATION_REJECTED: 'Đăng ký thi đấu chưa được chấp nhận',
    },
    en: {
      CLAIM_APPROVED: 'Your player profile request was approved',
      CLAIM_REJECTED: 'Your player profile request was not accepted',
      REGISTRATION_APPROVED: 'Your tournament registration was approved',
      REGISTRATION_REJECTED: 'Your tournament registration was not accepted',
    },
  } as const;

  for (const locale of ['vi', 'en'] as const) {
    for (const kind of ['CLAIM', 'REGISTRATION'] as const) {
      for (const status of ['APPROVED', 'REJECTED'] as const) {
        it(`renders ${kind} ${status} in ${locale} with the account link`, () => {
          const mail = renderAccountNotice({ kind: kind, status: status }, locale, { link, eventName: 'Open 2026', subEventName: 'MS' });
          expect(mail.subject).toBe(subjects[locale][`${kind}_${status}`]);
          expect(mail.text).toContain(link);
          expect(mail.html).toContain(`href="${link}"`);
          expect(mail.html).not.toContain('Ghi chú từ BTC');
          expect(mail.html).not.toContain('Note from the organisers');
          expect(mail.html).not.toContain('<blockquote');
          if (kind === 'REGISTRATION') expect(mail.text).toContain('Open 2026 - MS');
          else expect(mail.text).not.toContain('Open 2026');
        });
      }
    }
  }

  it('escapes the note in HTML, keeps it verbatim in text and labels the block', () => {
    const note = '<script>alert(1)</script> & "q"\nline2';
    const en = renderAccountNotice({ kind: 'CLAIM', status: 'REJECTED' }, 'en', { link, note });
    expect(en.html).not.toContain('<script>');
    expect(en.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot;<br>line2');
    expect(en.html).toContain('Note from the organisers');
    expect(en.text).toContain(note);
    expect(en.text).toContain('Note from the organisers:');
    expect(renderAccountNotice({ kind: 'CLAIM', status: 'REJECTED' }, 'vi', { link, note }).html).toContain('Ghi chú từ BTC');
  });

  it('treats a blank note as no note and escapes event labels', () => {
    expect(renderAccountNotice({ kind: 'CLAIM', status: 'APPROVED' }, 'vi', { link, note: '  \n ' }).html).not.toContain('<blockquote');
    const mail = renderAccountNotice({ kind: 'REGISTRATION', status: 'APPROVED' }, 'en', { link, eventName: '<b>X</b>', subEventName: 'MS' });
    expect(mail.html).not.toContain('<b>X</b>');
    expect(mail.html).toContain('&lt;b&gt;X&lt;/b&gt;');
  });

  it('renders the registration EXPIRED copy with the contact sentence in both locales', () => {
    const vi = renderAccountNotice({ kind: 'REGISTRATION', status: 'EXPIRED' }, 'vi', { link, eventName: 'Open 2026', subEventName: 'MS' });
    expect(vi.subject).toBe('Đăng ký thi đấu đã hủy vì hết hạn chuyển khoản');
    expect(vi.text).toContain('Nếu bạn đã chuyển khoản, hãy liên hệ ban tổ chức.');
    expect(vi.html).toContain('href="' + link + '"');
    const en = renderAccountNotice({ kind: 'REGISTRATION', status: 'EXPIRED' }, 'en', { link });
    expect(en.subject).toBe('Your tournament registration was cancelled because the fee was not received in time');
    expect(en.text).toContain('If you already paid, please contact the organisers.');
    expect(en.html).toContain('If you already paid, please contact the organisers.');
  });

  it('adds the refund line to a rejected registration only when asked, in both locales', () => {
    const line = { vi: 'Nếu bạn đã chuyển lệ phí, BTC sẽ liên hệ để hoàn tiền.', en: 'If you paid the fee, the organisers will contact you about a refund.' };
    for (const locale of ['vi', 'en'] as const) {
      const withRefund = renderAccountNotice({ kind: 'REGISTRATION', status: 'REJECTED' }, locale, { link, refund: true });
      expect(withRefund.text).toContain(line[locale]);
      expect(withRefund.html).toContain(line[locale]);
      expect(renderAccountNotice({ kind: 'REGISTRATION', status: 'REJECTED' }, locale, { link }).text).not.toContain(line[locale]);
      expect(renderAccountNotice({ kind: 'REGISTRATION', status: 'APPROVED' }, locale, { link, refund: true }).text).not.toContain(line[locale]);
    }
  });
});
