import type {
  LocalDate,
  MemberShare,
  Purchase,
  SpendingMember,
  SpendingShares,
} from './spending.model';
import type { SpendingShareCalculator } from './spending.ports';

/**
 * Sums Felles (`sharedNok`) and each member's own spend: Privat plus their parts of Split
 * purchases. `paidSharedNok` is who floated a
 * Felles purchase (for the purchase editor), not something to merge into that person's total. A
 * named member who never paid (a phone that left, a test) is left out. Nobody owes anybody: the
 * household spends towards one card's goals. Who appears comes from every purchase; amounts count
 * only the period from `from` up to `until`, so an oppgjør splits the totals without deleting
 * purchases.
 */
export class SummingSpendingShareCalculator implements SpendingShareCalculator {
  public calculate(
    purchases: readonly Purchase[],
    members: readonly SpendingMember[],
    me: string,
    from: LocalDate | null = null,
    until: LocalDate | null = null,
  ): SpendingShares | null {
    const ids = [
      me,
      ...purchases.flatMap((purchase) => [
        ...(purchase.paidBy === null ? [] : [purchase.paidBy]),
        ...(purchase.portions ?? []).map((portion) => portion.memberId),
      ]),
    ].filter((id, index, all) => all.indexOf(id) === index);
    // A payer whose owner has not named themselves yet has no name.
    const everyone = ids.map(
      (id): SpendingMember => members.find((member) => member.id === id) ?? { id, name: '' },
    );
    if (everyone.length < 2) {
      return null;
    }
    const period = purchases.filter(
      (purchase) =>
        (from === null || purchase.date >= from) && (until === null || purchase.date < until),
    );
    const inPeriod = period.filter((purchase) => purchase.paidBy !== null);
    // Not chosen yet: neither Felles nor anyone's own until someone picks.
    const counted = inPeriod.filter((purchase) => purchase.unconfirmed !== true);
    const sharedNok = this.sum(counted.filter((purchase) => purchase.split === 'shared'));
    const shares = everyone.map((member): MemberShare => {
      const paid = counted.filter((purchase) => purchase.paidBy === member.id);
      return {
        member,
        paidSharedNok: this.sum(paid.filter((purchase) => purchase.split === 'shared')),
        privateNok:
          this.sum(paid.filter((purchase) => purchase.split === 'private')) +
          this.portionOf(member.id, counted),
      };
    });
    return {
      sharedNok,
      unconfirmedNok: this.sum(inPeriod.filter((purchase) => purchase.unconfirmed === true)),
      members: shares,
      unassignedNok: this.sum(period.filter((purchase) => purchase.paidBy === null)),
    };
  }

  /** A person's parts of the Split purchases, whoever paid them. */
  private portionOf(memberId: string, purchases: readonly Purchase[]): number {
    return purchases
      .filter((purchase) => purchase.split === 'split')
      .flatMap((purchase) => purchase.portions ?? [])
      .filter((portion) => portion.memberId === memberId)
      .reduce((total, portion) => total + portion.amountNok, 0);
  }

  private sum(purchases: readonly Purchase[]): number {
    return purchases.reduce((total, purchase) => total + purchase.amountNok, 0);
  }
}
