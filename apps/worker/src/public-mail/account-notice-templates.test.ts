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
          const mail = renderAccountNotice(kind, status, locale, { link, eventName: 'Open 2026', subEventName: 'MS' });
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
    const en = renderAccountNotice('CLAIM', 'REJECTED', 'en', { link, note });
    expect(en.html).not.toContain('<script>');
    expect(en.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot;<br>line2');
    expect(en.html).toContain('Note from the organisers');
    expect(en.text).toContain(note);
    expect(en.text).toContain('Note from the organisers:');
    expect(renderAccountNotice('CLAIM', 'REJECTED', 'vi', { link, note }).html).toContain('Ghi chú từ BTC');
  });

  it('treats a blank note as no note and escapes event labels', () => {
    expect(renderAccountNotice('CLAIM', 'APPROVED', 'vi', { link, note: '  \n ' }).html).not.toContain('<blockquote');
    const mail = renderAccountNotice('REGISTRATION', 'APPROVED', 'en', { link, eventName: '<b>X</b>', subEventName: 'MS' });
    expect(mail.html).not.toContain('<b>X</b>');
    expect(mail.html).toContain('&lt;b&gt;X&lt;/b&gt;');
  });
});
