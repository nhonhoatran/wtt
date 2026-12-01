import { Logger } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RegistrationQuestion } from '@kamito/shared';
import { API } from './support/entries-fixtures.js';
import { configureBankAccount, setSubEventFee } from './support/registration-payment-fixtures.js';
import { PLAIN_QUESTIONS, QuestionsHarness, R, SECRET_PHONE } from './support/registration-questions-kit.js';

describe('registration questions: event write, context and submit (real Postgres + Redis)', () => {
  let h: QuestionsHarness;
  const diffs = () => h.kit.prisma.auditLog.count({ where: { entityId: h.fx.eventId, action: 'event.update' } });

  beforeAll(async () => {
    h = await QuestionsHarness.start();
  }, 120_000);
  afterAll(async () => {
    if (h) await h.close();
  }, 60_000);

  it('assigns ids on PATCH, returns them in the detail and audits a real change only once', async () => {
    const before = await diffs();
    const saved = await h.setQuestions();
    expect(saved).toHaveLength(4);
    expect(saved.every((q) => /^[a-z0-9]{8}$/.test(q.id))).toBe(true);
    await h.patchEvent({ registrationQuestions: saved }).expect(200);
    // labelEn omitted and labelEn null both mean "none": neither is a change.
    await h.patchEvent({ registrationQuestions: saved.map(({ labelEn: _omitted, ...rest }) => rest) }).expect(200);
    await h.patchEvent({ registrationQuestions: saved.map((q) => ({ ...q, labelEn: null })) }).expect(200);
    expect(await diffs()).toBe(before + 1);
    await h.patchEvent({ registrationQuestions: saved.map((q, i) => (i === 0 ? { ...q, labelEn: 'Shirt size' } : q)) }).expect(200);
    expect(await diffs()).toBe(before + 2);
    const detail = await h.kit.admin.http.get(`${API}/events/${h.fx.eventId}`).set('Cookie', h.admin).expect(200);
    expect(detail.body.data.registrationQuestions.map((q: RegistrationQuestion) => q.id)).toEqual(saved.map((q) => q.id));
  });

  it('rejects bad question sets with 422, never a 500, and refuses the operator role', async () => {
    const tooMany = Array.from({ length: 11 }, (_, i) => ({ label: `Q${i}`, type: 'TEXT', required: false }));
    await h.patchEvent({ registrationQuestions: tooMany }).expect(422);
    await h.patchEvent({ registrationQuestions: [{ label: 'x', type: 'CHOICE', required: true }] }).expect(422);
    for (const label of ['bad\u0000label', 'x\u202ey', 'Size\uD800', '\uDC00Size', 'a\ufffeb']) {
      await h.patchEvent({ registrationQuestions: [{ label, type: 'TEXT', required: true }] }).expect(422);
    }
    await h.patchEvent({ registrationQuestions: [{ label: 'Q', type: 'CHOICE', required: true, options: ['a', 'b\uD800'] }] }).expect(422);
    const operator = await h.kit.operatorCookie();
    await h.patchEvent({ registrationQuestions: PLAIN_QUESTIONS }, operator).expect(403);
  });

  it('keeps only ids issued for this event, or ids that already have answers', async () => {
    const [size] = await h.setQuestions([{ label: 'Size', type: 'TEXT', required: false }, { label: 'Other', type: 'TEXT', required: false }]);
    const forged = await h.patchEvent({ registrationQuestions: [size, { id: 'neverish', label: 'Forged', type: 'TEXT', required: false }] }).expect(200);
    expect(forged.body.data.registrationQuestions[0].id).toBe(size!.id);
    expect(forged.body.data.registrationQuestions[1].id).not.toBe('neverish');
    // A removed question's id is gone from the stored list, so a client may not bring it back ...
    await h.patchEvent({ registrationQuestions: [] }).expect(200);
    const back = await h.patchEvent({ registrationQuestions: [size] }).expect(200);
    expect(back.body.data.registrationQuestions[0].id).not.toBe(size!.id);
    // ... unless registrations already answered it.
    const [asked] = await h.setQuestions([{ label: 'Asked', type: 'TEXT', required: true }]);
    const v = await h.visitor('reuse');
    const mine = await h.owned(v, 'Reuse');
    h.regIds.push((await h.submit(v, 'MS', [mine.id], { [asked!.id]: 'x' }).expect(201)).body.data.id);
    await h.patchEvent({ registrationQuestions: [] }).expect(200);
    const again = await h.patchEvent({ registrationQuestions: [asked] }).expect(200);
    expect(again.body.data.registrationQuestions[0].id).toBe(asked!.id);
  });

  it('lists the questions in the context and skips a drifted stored item with one id-only warning', async () => {
    const saved = await h.setQuestions();
    const stored = [...saved, { id: 'zzzzzzzz', label: 'SECRET-LABEL', type: 'BOGUS', required: true }];
    await h.kit.prisma.event.update({ where: { id: h.fx.eventId }, data: { registrationQuestions: stored } });
    const warn = vi.spyOn(Logger.prototype, 'warn');
    try {
      const me = await h.visitor('ctx');
      const res = await h.kit.get(R.registrationContext(h.slug), me.cookie).expect(200);
      expect(res.body.data.questions.map((q: RegistrationQuestion) => q.id)).toEqual(saved.map((q) => q.id));
      const lines = warn.mock.calls.map((call) => String(call[0])).filter((line) => line.includes(h.fx.eventId));
      expect(lines).toHaveLength(1);
      expect(lines[0]).not.toContain('SECRET-LABEL');
    } finally {
      warn.mockRestore();
      await h.kit.prisma.event.update({ where: { id: h.fx.eventId }, data: { registrationQuestions: saved } });
    }
  });

  it('refuses invalid answers with an error code per field, never echoing the value, and never a 500', async () => {
    await h.setQuestions();
    const me = await h.visitor('bad');
    const mine = await h.owned(me, 'Bad Answers');
    const [size, phone, agree] = [h.idOf('Size áo'), h.idOf('Số điện thoại'), h.idOf('Đồng ý điều lệ')];
    const res = await h.submit(me, 'MS', [mine.id], { [size]: 'XXL', [phone]: '12345', [agree]: false }).expect(422);
    expect(res.body.error.fields).toEqual({ [`answers.${size}`]: 'invalid', [`answers.${phone}`]: 'invalid', [`answers.${agree}`]: 'required' });
    expect(JSON.stringify(res.body)).not.toContain('12345');
    const note = h.idOf('Ghi chú');
    for (const bad of ['a\u0000b', 'a\uD800b', 'a\ufffeb', '\uDC00']) {
      const r = await h.submit(me, 'MS', [mine.id], { ...h.goodAnswers(), [note]: bad }).expect(422);
      expect(r.body.error.fields).toEqual({ [`answers.${note}`]: 'invalid' });
    }
    const text = await h.patchEvent({ registrationQuestions: [{ label: 'T', type: 'TEXT', required: true }] }).expect(200);
    const tid = text.body.data.registrationQuestions[0].id;
    expect((await h.submit(me, 'MS', [mine.id], { [tid]: 'a\uD800b' }).expect(422)).body.error.fields).toEqual({ [`answers.${tid}`]: 'invalid' });
    // Zod-level problems also surface as codes only.
    expect((await h.submit(me, 'MS', [mine.id], { [tid]: 5 }).expect(422)).body.error.fields).toEqual({ [`answers.${tid}`]: 'invalid' });
    expect((await h.submit(me, 'MS', [mine.id], { [tid]: 'x'.repeat(1001) }).expect(422)).body.error.fields).toEqual({ [`answers.${tid}`]: 'too_long' });
    expect((await h.submit(me, 'MS', [mine.id], 'text').expect(422)).body.error.fields).toEqual({ answers: 'invalid' });
    const crowd = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, 'x']));
    expect((await h.submit(me, 'MS', [mine.id], crowd).expect(422)).body.error.fields).toEqual({ answers: 'too_long' });
    await h.submit(me, 'MS', [mine.id]).expect(422);
  });

  it('stores the snapshot with both labels; only the registrant and admin see it; the audit has a count only', async () => {
    await h.setQuestions([...PLAIN_QUESTIONS.slice(0, 1), { label: 'Số điện thoại', labelEn: 'Phone', type: 'PHONE', required: true }, ...PLAIN_QUESTIONS.slice(2)]);
    const [a, b] = [await h.visitor('reg'), await h.visitor('partner')];
    const [pa, pb] = [await h.owned(a, 'Typist'), await h.owned(b, 'Partner Owner')];
    const res = await h.submit(a, 'MD', [pa.id, pb.id], h.goodAnswers()).expect(201);
    const id = res.body.data.id as string;
    h.regIds.push(id);
    const expected = [
      { questionId: h.idOf('Size áo'), label: 'Size áo', type: 'CHOICE', value: 'M' },
      { questionId: h.idOf('Số điện thoại'), label: 'Số điện thoại', labelEn: 'Phone', type: 'PHONE', value: SECRET_PHONE },
      { questionId: h.idOf('Ghi chú'), label: 'Ghi chú', type: 'PARAGRAPH', value: 'dòng 1\ndòng 2' },
      { questionId: h.idOf('Đồng ý điều lệ'), label: 'Đồng ý điều lệ', type: 'YES_NO', value: true },
    ];
    expect(res.body.data.answers).toHaveLength(4);
    expect(res.body.data.answers).toEqual(expect.arrayContaining(expected));
    const mine = await h.kit.get(R.registrations, a.cookie).expect(200);
    expect(mine.body.data.find((r: { id: string }) => r.id === id).answers).toEqual(expect.arrayContaining(expected));
    const theirs = await h.kit.get(R.registrations, b.cookie).expect(200);
    expect(theirs.body.data.find((r: { id: string }) => r.id === id)).toMatchObject({ byMe: false, answers: [] });
    expect(JSON.stringify(theirs.body)).not.toContain(SECRET_PHONE);
    const inbox = await h.kit.admin.http.get(`${API}/registrations?filter[subEventId]=${h.fx.subEvents.MD}`).set('Cookie', h.admin).expect(200);
    expect(inbox.body.data.find((r: { id: string }) => r.id === id).answers).toEqual(expect.arrayContaining(expected));
    const audit = await h.kit.prisma.auditLog.findMany({ where: { entityId: id } });
    expect(JSON.stringify(audit)).not.toContain(SECRET_PHONE);
    expect(audit.find((x) => x.action === 'registration.create')?.after).toMatchObject({ answerCount: 4 });
  });

  it('keeps the paid flow intact when answers are sent', async () => {
    await h.setQuestions();
    const restore = await configureBankAccount(h.kit.prisma);
    await setSubEventFee(h.kit.prisma, h.fx.subEvents.WS!, 150000);
    try {
      const me = await h.visitor('paid');
      const mine = await h.owned(me, 'Paid Answers');
      const res = await h.submit(me, 'WS', [mine.id], h.goodAnswers()).expect(201);
      h.regIds.push(res.body.data.id);
      expect(res.body.data.payment).toMatchObject({ feeVnd: 150000 });
      expect(res.body.data.answers).toHaveLength(4);
    } finally {
      await setSubEventFee(h.kit.prisma, h.fx.subEvents.WS!, 0);
      await restore();
    }
  });
});
