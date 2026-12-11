import { describe, expect, it } from 'vitest';
import { query, siteUrl } from './api';

describe('mobile API origin', () => {
  it('accepts HTTPS production origins and local HTTP development origins', () => {
    expect(siteUrl('https://vttf.example/', false)).toBe('https://vttf.example');
    expect(siteUrl('http://localhost:3001/', true)).toBe('http://localhost:3001');
  });

  it.each([
    'http://vttf.example/',
    'https://vttf.example/path',
    'https://user:secret@vttf.example',
    'https://vttf.example?q=x',
    'javascript:alert(1)',
    'bad',
  ])('rejects invalid production origin %s', (url) => {
    expect(siteUrl(url, false)).toBeNull();
  });

  it('serializes only defined query values', () => {
    expect(query({ q: 'Hà Nội', page: 2, state: undefined })).toBe('?q=H%C3%A0+N%E1%BB%99i&page=2');
  });
});
