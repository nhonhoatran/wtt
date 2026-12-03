import { Prisma } from '@kamito/db';
import { slugifyVietnamese } from '@kamito/shared';

const MAX_BASE_LENGTH = 100;
/** A name with no letter or digit (e.g. only symbols); not "doi", which would prefix every "Đội ..." slug. */
const FALLBACK_SLUG = 'team';
const TEAM_SLUG_INDEX = 'Team_slug_key';

/** "Đội Hà Nội" -> "doi-ha-noi"; "-2", "-3"... when taken. Global, like the public team URL; ASCII [a-z0-9-] only. */
export async function nextTeamSlug(db: Pick<Prisma.TransactionClient, 'team'>, name: string): Promise<string> {
  const base = slugifyVietnamese(name, MAX_BASE_LENGTH) || FALLBACK_SLUG;
  const rows = await db.team.findMany({ where: { OR: [{ slug: base }, { slug: { startsWith: `${base}-` } }] }, select: { slug: true } });
  const taken = new Set(rows.map((row) => row.slug));
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

/** A concurrent create took the same slug: the caller retries the whole transaction. */
export function isTeamSlugClash(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return false;
  const meta = error.meta as { driverAdapterError?: { cause?: { constraint?: { index?: string; fields?: string[] } } }; target?: unknown } | undefined;
  const constraint = meta?.driverAdapterError?.cause?.constraint;
  if (constraint?.index) return constraint.index === TEAM_SLUG_INDEX;
  if (constraint?.fields) return constraint.fields.includes('slug');
  return typeof meta?.target === 'string' ? meta.target === TEAM_SLUG_INDEX : Array.isArray(meta?.target) && meta.target.includes('slug');
}
