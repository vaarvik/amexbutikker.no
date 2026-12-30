import { describe, expect, it } from 'vitest';
import { SummingSpendingShareCalculator } from '../../src/spending/summing-spending-share.calculator';
import type { Purchase } from '../../src/spending/spending.model';
import { purchase } from './spending-test.data';

const JO = { id: 'jo', name: 'Johann' };
const KARI = { id: 'kari', name: 'Kari' };

function paid(
  amountNok: number,
  paidBy: string | null,
  split: Purchase['split'] = 'shared',
  date = '2026-11-01',
) {
  return {
    ...purchase(date, amountNok, `${String(paidBy)}-${String(amountNok)}-${date}`),
    paidBy,
    split,
  };
}

describe('SummingSpendingShareCalculator', () => {
  const calculator = new SummingSpendingShareCalculator();

  it('is null with fewer than two members', () => {
    expect(calculator.calculate([paid(100, 'jo')], [JO], 'jo')).toBeNull();
    expect(calculator.calculate([], [], 'jo')).toBeNull();
  });

  it('sums what each member paid, shared and private', () => {
    const shares = calculator.calculate(
      [paid(600, 'jo'), paid(200, 'kari'), paid(50, 'kari', 'private'), paid(70, null)],
      [JO, KARI],
      'jo',
    );

    expect(shares).toEqual({
      sharedNok: 800,
      members: [
        { member: JO, paidSharedNok: 600, privateNok: 0 },
        { member: KARI, paidSharedNok: 200, privateNok: 50 },
      ],
      unconfirmedNok: 0,
      unassignedNok: 70,
    });
  });

  it('counts a payer who has not named themselves', () => {
    const shares = calculator.calculate([paid(300, 'jo'), paid(20, 'other')], [JO], 'jo');

    expect(shares?.members.map((share) => [share.member, share.paidSharedNok])).toEqual([
      [JO, 300],
      [{ id: 'other', name: '' }, 20],
    ]);
  });

  it('leaves out named members who paid nothing, such as phones that left', () => {
    const gone = { id: 'gone', name: 'Gammel telefon' };
    const shares = calculator.calculate(
      [paid(400, 'jo'), paid(100, 'kari')],
      [JO, KARI, gone],
      'jo',
    );

    expect(shares?.members.map((share) => share.member.id)).toEqual(['jo', 'kari']);
  });

  it('always counts this phone, also before it pays', () => {
    const shares = calculator.calculate([paid(100, 'kari')], [JO, KARI], 'jo');

    expect(shares?.members.map((share) => share.member.id)).toEqual(['jo', 'kari']);
  });

  it('counts amounts only from a checkpoint while keeping who appears', () => {
    const shares = calculator.calculate(
      [
        paid(600, 'jo', 'shared', '2026-10-01'),
        paid(50, 'kari', 'private', '2026-10-15'),
        paid(200, 'jo', 'shared', '2026-11-01'),
        paid(80, 'kari', 'private', '2026-11-02'),
      ],
      [JO, KARI],
      'jo',
      '2026-11-01',
    );

    expect(shares).toEqual({
      sharedNok: 200,
      members: [
        { member: JO, paidSharedNok: 200, privateNok: 0 },
        { member: KARI, paidSharedNok: 0, privateNok: 80 },
      ],
      unconfirmedNok: 0,
      unassignedNok: 0,
    });
  });

  it('counts an old period up to the next oppgjør', () => {
    const shares = calculator.calculate(
      [
        paid(600, 'jo', 'shared', '2026-09-30'),
        paid(50, 'kari', 'private', '2026-10-01'),
        paid(200, 'jo', 'shared', '2026-10-31'),
        paid(80, null, 'shared', '2026-10-20'),
        paid(70, 'kari', 'shared', '2026-11-01'),
      ],
      [JO, KARI],
      'jo',
      '2026-10-01',
      '2026-11-01',
    );

    expect(shares).toMatchObject({ sharedNok: 200, unassignedNok: 80 });
    expect(shares?.members.map((share) => share.privateNok)).toEqual([0, 50]);
  });

  it('keeps both members after a checkpoint even when only one paid since', () => {
    const shares = calculator.calculate(
      [paid(600, 'jo', 'shared', '2026-10-01'), paid(50, 'kari', 'private', '2026-10-15')],
      [JO, KARI],
      'jo',
      '2026-11-01',
    );

    expect(shares).toEqual({
      sharedNok: 0,
      members: [
        { member: JO, paidSharedNok: 0, privateNok: 0 },
        { member: KARI, paidSharedNok: 0, privateNok: 0 },
      ],
      unconfirmedNok: 0,
      unassignedNok: 0,
    });
  });

  it('counts a purchase nobody has chosen Privat or Felles for on its own', () => {
    const open = { ...paid(300, 'kari'), unconfirmed: true as const };

    const shares = calculator.calculate([paid(100, 'jo'), open], [JO, KARI], 'jo');

    expect(shares).toMatchObject({
      sharedNok: 100,
      unconfirmedNok: 300,
      members: [
        { member: JO, paidSharedNok: 100, privateNok: 0 },
        { member: KARI, paidSharedNok: 0, privateNok: 0 },
      ],
    });
  });
});
