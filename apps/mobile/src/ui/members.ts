import type { PurchaseSplit, SpendingMember, SpendingShares } from '../spending/spending.model';

export const SPLIT_OPTIONS: readonly { readonly value: PurchaseSplit; readonly label: string }[] = [
  { value: 'shared', label: 'Felles' },
  { value: 'private', label: 'Privat' },
];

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
