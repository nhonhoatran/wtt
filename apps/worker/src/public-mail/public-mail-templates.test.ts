import { describe, expect, it } from 'vitest';
import { buildPublicMailLink, renderPublicMail, type PublicMailKind, type PublicMailLocale } from './public-mail-templates.js';

const kinds: PublicMailKind[] = ['VERIFY_EMAIL', 'RESET_PASSWORD'];
const locales: PublicMailLocale[] = ['vi', 'en'];

describe('buildPublicMailLink', () => {
  it('uses a fragment token, strips trailing slashes and encodes the token', () => {
    expect(buildPublicMailLink('https://site.test/', 'en', 'VERIFY_EMAIL', 'a b/c')).toBe('https://site.test/en/verify-email#token=a%20b%2Fc');
    expect(buildPublicMailLink('https://site.test', 'vi', 'RESET_PASSWORD', 'tok')).toBe('https://site.test/vi/reset-password#token=tok');
  });
});

describe('renderPublicMail', () => {
  for (const kind of kinds) {
    for (const locale of locales) {
      it(`renders ${kind} in ${locale} with fragment link in text and html`, () => {
        const link = buildPublicMailLink('https://site.test', locale, kind, 'tok123');
        const mail = renderPublicMail(kind, locale, link);
        expect(mail.subject.length).toBeGreaterThan(0);
        expect(mail.text).toContain(link);
        expect(mail.html).toContain(`href="${link}"`);
        expect(link).toContain('#token=tok123');
        expect(mail.text + mail.html).not.toContain('?token=');
        expect(mail.html).not.toMatch(/<img|https?:\/\/[^"]*\.(png|gif|jpg)/);
      });
    }
  }

  it('uses locale-specific copy and validity windows', () => {
    const link = 'https://site.test/x';
    expect(renderPublicMail('VERIFY_EMAIL', 'en', link).text).toContain('24 hours');
    expect(renderPublicMail('RESET_PASSWORD', 'en', link).text).toContain('1 hour');
    expect(renderPublicMail('VERIFY_EMAIL', 'vi', link).text).toContain('24 giờ');
    expect(renderPublicMail('RESET_PASSWORD', 'vi', link).text).toContain('1 giờ');
  });

  it('never renders a user-chosen display name: generic greeting only, no name parameter', () => {
    const link = 'https://site.test/x';
    expect(renderPublicMail.length).toBe(3);
    for (const kind of kinds) {
      for (const locale of locales) {
        const mail = renderPublicMail(kind, locale, link);
        expect(mail.text.split('\n')[0]).toBe(locale === 'en' ? 'Hello,' : 'Xin chào,');
        expect(mail.html).toContain(locale === 'en' ? '<p>Hello,</p>' : '<p>Xin chào,</p>');
      }
    }
  });
});
