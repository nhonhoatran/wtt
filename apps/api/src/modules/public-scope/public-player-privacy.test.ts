import { describe, expect, it } from 'vitest';
import { Prisma } from '@kamito/db';
import { publicPlayerSlug } from '@kamito/shared';
import { hasPublicProfile, PUBLIC_PROFILE_WHERE, publicProfileSlug, publicProfileSql } from './public-player-privacy.js';

const ID = '3faeafee-c3bc-44ce-958b-70927db52d17';
const flags = (isActive: boolean, isPublicProfile: boolean, mergedIntoId: string | null) => ({ id: ID, isActive, isPublicProfile, mergedIntoId });

describe('public profile predicate', () => {
  it.each([
    [true, true, null, true],
    [true, false, null, false],
    [false, true, null, false],
    [true, true, 'other', false],
    [false, false, 'other', false],
  ])('active=%s public=%s merged=%s -> %s', (active, isPublic, merged, expected) => {
    expect(hasPublicProfile(flags(active, isPublic, merged))).toBe(expected);
    expect(publicProfileSlug(flags(active, isPublic, merged))).toBe(expected ? publicPlayerSlug(ID) : null);
  });

  it('keeps the Prisma where and the SQL fragment on the same three conditions', () => {
    expect(PUBLIC_PROFILE_WHERE).toEqual({ isActive: true, isPublicProfile: true, mergedIntoId: null });
    const sql = publicProfileSql('p');
    expect(sql).toBeInstanceOf(Prisma.Sql);
    expect(sql.sql).toBe('(p."isActive" = true AND p."isPublicProfile" = true AND p."mergedIntoId" IS NULL)');
    expect(sql.values).toEqual([]);
  });

  it('rejects an alias that is not a plain identifier', () => {
    expect(() => publicProfileSql('p; DROP TABLE "Player"')).toThrow('Invalid SQL alias');
  });
});
