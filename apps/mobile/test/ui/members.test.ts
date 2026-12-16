import { describe, expect, it } from 'vitest';
import type { SpendingShares } from '../../src/spending/spending.model';
import { memberLabel, shareBreakdown } from '../../src/ui/members';

const JO = { id: 'jo', name: 'Johann' };
const KARI = { id: 'kari', name: 'Kari' };

describe('memberLabel', () => {
  it('labels this phone, a named member, and a nameless phone', () => {
    expect(memberLabel('jo', [JO, KARI], 'jo')).toBe('Meg');
    expect(memberLabel('kari', [JO, KARI], 'jo')).toBe('Kari');
    expect(memberLabel('other', [JO], 'jo')).toBe('Annen telefon');
    expect(memberLabel(null, [JO], 'jo')).toBe('Ukjent');
  });
});

describe('shareBreakdown', () => {
  it('keeps Felles separate from each member private amount', () => {
    const shares: SpendingShares = {
      sharedNok: 800,
      members: [
        { member: JO, paidSharedNok: 600, privateNok: 0 },
        { member: KARI, paidSharedNok: 200, privateNok: 50 },
      ],
      unassignedNok: 0,
      unconfirmedNok: 0,
    };

    expect(shareBreakdown(shares, [JO, KARI], 'jo')).toEqual([
      { key: 'shared', label: 'Felles', nok: 800 },
      { key: 'jo', label: 'Meg', nok: 0 },
      { key: 'kari', label: 'Kari', nok: 50 },
    ]);
  });

  it('appends Ukjent only when something is unassigned', () => {
    const shares: SpendingShares = {
      sharedNok: 100,
      members: [{ member: JO, paidSharedNok: 100, privateNok: 0 }],
      unassignedNok: 70,
      unconfirmedNok: 30,
    };

    expect(shareBreakdown(shares, [JO], 'jo').at(-2)).toEqual({
      key: 'unconfirmed',
      label: 'Ikke valgt',
      nok: 30,
    });
    expect(shareBreakdown(shares, [JO], 'jo').at(-1)).toEqual({
      key: 'unassigned',
      label: 'Ukjent',
      nok: 70,
    });
  });
});
