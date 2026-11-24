import { describe, expect, it } from 'vitest';
import { SummingSpendingShareCalculator } from '../../src/spending/summing-spending-share.calculator';
import type { Purchase } from '../../src/spending/spending.model';
import { purchase } from './spending-test.data';

const JO = { id: 'jo', name: 'Johann' };
const KARI = { id: 'kari', name: 'Kari' };

function paid(amountNok: number, paidBy: string | null, split: Purchase['split'] = 'shared') {
  return {
    ...purchase('2026-11-01', amountNok, `${String(paidBy)}-${String(amountNok)}`),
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
});
