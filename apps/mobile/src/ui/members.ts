import type { PurchaseSplit, SpendingMember, SpendingShares } from '../spending/spending.model';

export const SPLIT_OPTIONS: readonly { readonly value: PurchaseSplit; readonly label: string }[] = [
  { value: 'shared', label: 'Felles' },
  { value: 'private', label: 'Privat' },
  { value: 'split', label: 'Split' },
];

/** Felles and Privat only: Split needs two people. */
export function splitOptions(people: number) {
  return people < 2 ? SPLIT_OPTIONS.filter((option) => option.value !== 'split') : SPLIT_OPTIONS;
}

/**
 * Who can pay or get a part: this phone, everyone named in the household (also before their first
 * purchase), and the payer as it is now.
 */
export function householdPeople(
  me: string,
  members: readonly SpendingMember[],
  paidBy: string | null = null,
): readonly { readonly id: string; readonly label: string }[] {
  return [me, ...members.map((member) => member.id), ...(paidBy === null ? [] : [paidBy])]
    .filter((id, index, all) => all.indexOf(id) === index)
    .map((id) => ({ id, label: memberLabel(id, members, me) }));
}

/** One line in the Bonus fordeling card. */
export interface ShareBreakdownRow {
  readonly key: string;
  readonly label: string;
  readonly nok: number;
}

/** "Meg" for this phone, the member's name, or a stand-in for a phone without one. */
export function memberLabel(
  id: string | null,
  members: readonly SpendingMember[],
  me: string,
): string {
  if (id === null) {
    return 'Ukjent';
  }
  if (id === me) {
    return 'Meg';
  }
  const name = members.find((member) => member.id === id)?.name ?? '';
  return name === '' ? 'Annen telefon' : name;
}

/**
 * Felles first, then each member's private amount. Shared spend is never added into a person —
 * who floated a Felles purchase stays on the purchase, not in this total.
 */
export function shareBreakdown(
  shares: SpendingShares,
  members: readonly SpendingMember[],
  me: string,
): readonly ShareBreakdownRow[] {
  const rows: ShareBreakdownRow[] = [
    { key: 'shared', label: 'Felles', nok: shares.sharedNok },
    ...shares.members.map((share) => ({
      key: share.member.id,
      label: memberLabel(share.member.id, members, me),
      nok: share.privateNok,
    })),
  ];
  if (shares.unconfirmedNok > 0) {
    rows.push({ key: 'unconfirmed', label: 'Ikke valgt', nok: shares.unconfirmedNok });
  }
  if (shares.unassignedNok > 0) {
    rows.push({ key: 'unassigned', label: 'Ukjent', nok: shares.unassignedNok });
  }
  return rows;
}
