import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { currentMembershipYear, PUBLIC_ACCOUNT_ROUTES } from '@kamito/shared';
import { MembershipWorld } from './support/membership-world.js';
import { cleanupAccountLinks, createClaim, openEventForRegistration } from './support/online-registration-fixtures.js';
import { PublicAccountKit, type Visitor } from './support/public-account-kit.js';
import { configureBankAccount } from './support/registration-payment-fixtures.js';

const R = PUBLIC_ACCOUNT_ROUTES;
const YEAR = currentMembershipYear(new Date(), 'Asia/Ho_Chi_Minh');
const NEXT = YEAR + 1;

describe('visitor membership section lists the years the entry gate asks for (real Postgres)', () => {
  let kit: PublicAccountKit;
  let world: MembershipWorld;
  let restoreBank: () => Promise<void>;
  let visitor: Visitor;
  let playerId: string;
  type View = { year: number; status: string; code: string | null };
  const mine = async () => (await kit.get(R.memberships, visitor.cookie).expect(200)).body.data as View[];
  const setEvent = (data: object) => kit.prisma.event.update({ where: { id: world.fx.eventId }, data });

  beforeAll(async () => {
    kit = await PublicAccountKit.start();
    world = await MembershipWorld.start(kit.admin, await kit.adminCookie());
    restoreBank = await configureBankAccount(kit.prisma);
    await world.setFee(100_000);
    visitor = await kit.visitor('years');
    playerId = (await world.player('years')).id;
    await createClaim(kit.prisma, { publicUserId: visitor.id, playerId, status: 'APPROVED' });
  }, 120_000);

  afterAll(async () => {
    try {
      await cleanupAccountLinks(kit.prisma, { publicUserIds: [visitor.id] });
      await world.close();
      await restoreBank();
    } finally {
      await kit.close();
    }
  }, 60_000);

  it('adds the start year of an event with open registration, each year with its own row and code', async () => {
    await setEvent({ startDate: new Date(`${NEXT}-01-10`), endDate: new Date(`${NEXT}-01-11`) });
    expect((await mine()).filter((view) => view.year === NEXT)).toEqual([]);

    await openEventForRegistration(kit.prisma, world.fx.eventId);
    const views = (await mine()).filter((view) => [YEAR, NEXT].includes(view.year));
    expect(views.map((view) => view.year)).toEqual([YEAR, NEXT]);

    const issued = await kit.post(R.membershipPaymentCode(playerId), { year: NEXT }, visitor.cookie).expect(200);
    expect(issued.body.data).toMatchObject({ year: NEXT, status: 'PENDING' });
    expect((await kit.prisma.membership.findUniqueOrThrow({ where: { playerId_year: { playerId, year: NEXT } } })).paymentCode).toBe(issued.body.data.code);
    expect(await kit.prisma.membership.count({ where: { playerId, year: YEAR } })).toBe(0);

    const current = await kit.post(R.membershipPaymentCode(playerId), {}, visitor.cookie).expect(200);
    expect(current.body.data).toMatchObject({ year: YEAR });
  });

  it('refuses a year the section does not list; an issued code stays visible (no new request) when the window closes', async () => {
    const refused = await kit.post(R.membershipPaymentCode(playerId), { year: NEXT + 3 }, visitor.cookie).expect(422);
    expect(refused.body.error.code).toBe('VALIDATION_FAILED');
    await setEvent({ isCancelled: true });
    // The code issued for NEXT earlier is still shown (never disappears), but no new request is offered or accepted.
    const kept = (await mine()).filter((view) => view.year === NEXT);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ status: 'PENDING', canRequestCode: false });
    expect(kept[0]!.code).toBeTruthy();
    await kit.post(R.membershipPaymentCode(playerId), { year: NEXT }, visitor.cookie).expect(422);
    // A year with no row and no open window is not listed at all.
    expect((await mine()).filter((view) => view.year === NEXT + 3)).toEqual([]);
  });
});
