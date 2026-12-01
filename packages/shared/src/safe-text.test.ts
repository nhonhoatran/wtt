import { describe, expect, it } from 'vitest';
import { isSafeText } from './safe-text.js';

describe('isSafeText', () => {
  it.each([
    ['plain Vietnamese', 'Nguyễn Văn Á', true],
    ['an emoji (valid surrogate pair)', 'ok \u{1F3F8}', true],
    ['a NUL', 'a\u0000b', false],
    ['a newline', 'a\nb', false],
    ['a bidi override', 'a\u202eb', false],
    ['a lone high surrogate', 'a\uD800b', false],
    ['a lone low surrogate', 'a\uDC00b', false],
    ['a trailing high surrogate', 'Size\uD800', false],
    ['U+FFFE', 'a\ufffeb', false],
    ['U+FFFF', 'a\uffffb', false],
  ])('%s', (_label, value, expected) => {
    expect(isSafeText(value)).toBe(expected);
  });
});
