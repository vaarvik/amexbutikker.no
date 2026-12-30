import { describe, expect, it } from 'vitest';
import { ReplayingSpendingStateCalculator } from '../../src/spending/replaying-spending-state.calculator';
import { EMPTY_SPENDING_STATE } from '../../src/spending/spending.model';
import type { SpendingChange, SpendingState } from '../../src/spending/spending.model';
import { milestone, purchase, total } from './spending-test.data';

const AT = '2026-11-08T12:00:00.000Z';
const calculator = new ReplayingSpendingStateCalculator();
const card = { id: 'premium', name: 'SAS Amex Premium', shortName: 'SAS Premium' };
const goal = milestone({ id: 'g1', programmeId: 'premium' });
const own = milestone({ id: 'o1', title: 'Velkomst' });

let n = 0;
function change(body: Record<string, unknown>): SpendingChange {
  n += 1;
  return { ...body, id: `c${String(n)}`, at: AT } as unknown as SpendingChange;
}

describe('ReplayingSpendingStateCalculator', () => {
  it('adds an entry once, however often it arrives', () => {
    const added = change({ kind: 'entry_added', entry: purchase('2026-11-01', 100, 'p1') });

    expect(calculator.apply(EMPTY_SPENDING_STATE, [added, added]).entries).toEqual([
      purchase('2026-11-01', 100, 'p1'),
    ]);
  });

  it('keeps a removal final, even when the addition arrives again later', () => {
    const state = calculator.apply(EMPTY_SPENDING_STATE, [
      change({ kind: 'entry_added', entry: purchase('2026-11-01', 100, 'p1') }),
      change({ kind: 'entry_removed', entryId: 'p1' }),
      change({ kind: 'entry_removed', entryId: 'p1' }),
      change({ kind: 'entry_added', entry: purchase('2026-11-01', 100, 'p1') }),
    ]);

    expect(state.entries).toEqual([]);
    expect(state.removedIds).toEqual(['p1']);
  });

  it('sets the card and its goals first, keeping the own goals', () => {
    const state = calculator.apply(EMPTY_SPENDING_STATE, [
      change({ kind: 'milestone_added', milestone: own }),
      change({ kind: 'card_set', card, milestones: [goal] }),
    ]);

    expect(state.card).toEqual(card);
    expect(state.milestones).toEqual([goal, own]);
  });

  it('drops the totals of goals a new card replaces', () => {
    const state = calculator.apply(EMPTY_SPENDING_STATE, [
      change({ kind: 'card_set', card, milestones: [goal] }),
      change({ kind: 'entry_added', entry: total('2026-11-01', 5_000, 'g1') }),
      change({ kind: 'entry_added', entry: purchase('2026-11-01', 100, 'p1') }),
      change({ kind: 'card_set', card: null, milestones: [] }),
    ]);

    expect(state.card).toBeNull();
    expect(state.milestones).toEqual([]);
    expect(state.entries).toEqual([purchase('2026-11-01', 100, 'p1')]);
  });

  it('adds a goal once and removes it with its totals for good', () => {
    const added = change({ kind: 'milestone_added', milestone: own });
    const state = calculator.apply(EMPTY_SPENDING_STATE, [
      added,
      added,
      change({ kind: 'entry_added', entry: total('2026-11-01', 5_000, 'o1') }),
      change({ kind: 'milestone_removed', milestoneId: 'o1' }),
      added,
      change({ kind: 'card_set', card, milestones: [goal, own] }),
    ]);

    expect(state.milestones).toEqual([goal]);
    expect(state.entries).toEqual([]);
  });

  it('turns a state into changes that rebuild it', () => {
    const state: SpendingState = {
      card,
      milestones: [goal, own],
      entries: [purchase('2026-11-01', 100, 'p1'), total('2026-11-02', 900, 'g1')],
      removedIds: [],
      members: [{ id: 'me', name: 'Johann' }],
      checkpoints: ['2026-10-01', '2026-11-01'],
    };

    const changes = calculator.changesFor(state, AT);

    expect(calculator.apply(EMPTY_SPENDING_STATE, changes)).toEqual(state);
    expect(calculator.changesFor(state, AT)).toEqual(changes);
    expect(changes.every((each) => each.at === AT)).toBe(true);
  });

  it('keeps a Split purchase’s parts until it is no longer split', () => {
    const portions = [
      { memberId: 'me', amountNok: 60 },
      { memberId: 'kari', amountNok: 40 },
    ];
    const split = calculator.apply(EMPTY_SPENDING_STATE, [
      { id: 'a', at: AT, kind: 'entry_added', entry: purchase('2026-11-01', 100, 'p1') },
      {
        id: 'b',
        at: AT,
        kind: 'purchase_updated',
        entryId: 'p1',
        paidBy: 'me',
        split: 'split',
        portions,
      },
      { id: 'c', at: AT, kind: 'purchase_updated', entryId: 'p1', paidBy: 'kari', split: 'split' },
    ]);
    expect(split.entries[0]).toMatchObject({ paidBy: 'kari', split: 'split', portions });

    const shared = calculator.apply(split, [
      { id: 'd', at: AT, kind: 'purchase_updated', entryId: 'p1', paidBy: 'kari', split: 'shared' },
    ]);
    expect(shared.entries[0]).not.toHaveProperty('portions');
  });

  it('keeps every oppgjør, oldest first and each day once, and takes one away', () => {
    const state = calculator.apply(EMPTY_SPENDING_STATE, [
      { id: 'c1', at: AT, kind: 'shares_checkpointed', date: '2026-12-01' },
      { id: 'c2', at: AT, kind: 'shares_checkpointed', date: '2026-10-01' },
      { id: 'c3', at: AT, kind: 'shares_checkpointed', date: '2026-11-01' },
      { id: 'c4', at: AT, kind: 'shares_checkpointed', date: '2026-12-01' },
    ]);
    expect(state.checkpoints).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);

    const after = calculator.apply(state, [
      { id: 'c5', at: AT, kind: 'checkpoint_removed', date: '2026-11-01' },
    ]);
    expect(after.checkpoints).toEqual(['2026-10-01', '2026-12-01']);
  });

  it('has nothing to share for an empty state', () => {
    expect(calculator.changesFor(EMPTY_SPENDING_STATE, AT)).toEqual([]);
  });

  it('updates who paid a purchase, the latest change winning, and skips other ids', () => {
    const start: SpendingState = {
      ...EMPTY_SPENDING_STATE,
      entries: [purchase('2026-11-01', 100, 'p1'), total('2026-11-02', 900, 'g1')],
    };

    const state = calculator.apply(start, [
      { id: 'u1', at: AT, kind: 'purchase_updated', entryId: 'p1', paidBy: 'a', split: 'private' },
      { id: 'u2', at: AT, kind: 'purchase_updated', entryId: 'p1', paidBy: 'b', split: 'shared' },
      { id: 'u3', at: AT, kind: 'purchase_updated', entryId: 'g1', paidBy: 'a', split: 'shared' },
      { id: 'u4', at: AT, kind: 'purchase_updated', entryId: 'x', paidBy: 'a', split: 'shared' },
    ]);

    expect(state.entries).toEqual([
      { ...purchase('2026-11-01', 100, 'p1'), paidBy: 'b', split: 'shared' },
      total('2026-11-02', 900, 'g1'),
    ]);
  });

  it("corrects a purchase's amount, date and place only when given", () => {
    const start: SpendingState = {
      ...EMPTY_SPENDING_STATE,
      entries: [{ ...purchase('2026-11-01', 100, 'p1'), merchant: 'Kiwi' }],
    };

    const state = calculator.apply(start, [
      {
        id: 'u1',
        at: AT,
        kind: 'purchase_updated',
        entryId: 'p1',
        paidBy: 'a',
        split: 'shared',
        amountNok: 250,
        date: '2026-11-03',
        merchant: null,
      },
      { id: 'u2', at: AT, kind: 'purchase_updated', entryId: 'p1', paidBy: 'b', split: 'private' },
    ]);

    expect(state.entries).toEqual([
      {
        ...purchase('2026-11-03', 250, 'p1'),
        merchant: null,
        paidBy: 'b',
        split: 'private',
      },
    ]);
  });

  it('keeps a purchase unconfirmed until a change confirms it', () => {
    const start: SpendingState = {
      ...EMPTY_SPENDING_STATE,
      entries: [{ ...purchase('2026-11-01', 100, 'p1'), unconfirmed: true }],
    };
    const base = { at: AT, kind: 'purchase_updated', entryId: 'p1', paidBy: 'a' } as const;

    const moved = calculator.apply(start, [{ ...base, id: 'u1', split: 'shared' }]);
    const chosen = calculator.apply(moved, [
      { ...base, id: 'u2', split: 'private', confirmed: true },
    ]);

    expect(moved.entries[0]).toMatchObject({ unconfirmed: true });
    expect(chosen.entries[0]).not.toHaveProperty('unconfirmed');
    expect(chosen.entries[0]).toMatchObject({ split: 'private' });
  });

  it('sets, keeps and removes a purchase note', () => {
    const start: SpendingState = {
      ...EMPTY_SPENDING_STATE,
      entries: [purchase('2026-11-01', 100, 'p1')],
    };
    const base = { at: AT, kind: 'purchase_updated', entryId: 'p1', paidBy: 'a' } as const;

    const noted = calculator.apply(start, [
      { ...base, id: 'u1', split: 'shared', note: 'Middag' },
      { ...base, id: 'u2', split: 'private' },
    ]);
    const cleared = calculator.apply(noted, [{ ...base, id: 'u3', split: 'private', note: null }]);

    expect(noted.entries).toEqual([
      { ...purchase('2026-11-01', 100, 'p1'), paidBy: 'a', split: 'private', note: 'Middag' },
    ]);
    expect(cleared.entries).toEqual([
      { ...purchase('2026-11-01', 100, 'p1'), paidBy: 'a', split: 'private' },
    ]);
  });

  it('removes a member and lets naming bring it back', () => {
    const named = calculator.apply(EMPTY_SPENDING_STATE, [
      { id: 'n1', at: AT, kind: 'member_named', member: { id: 'a', name: 'Jo' } },
      { id: 'n2', at: AT, kind: 'member_named', member: { id: 'b', name: 'Kari' } },
      { id: 'r1', at: AT, kind: 'member_removed', memberId: 'a' },
    ]);
    const back = calculator.apply(named, [
      { id: 'n3', at: AT, kind: 'member_named', member: { id: 'a', name: 'Johann' } },
    ]);

    expect(named.members).toEqual([{ id: 'b', name: 'Kari' }]);
    expect(back.members).toEqual([
      { id: 'b', name: 'Kari' },
      { id: 'a', name: 'Johann' },
    ]);
  });

  it('adds a member and renames it', () => {
    const state = calculator.apply(EMPTY_SPENDING_STATE, [
      { id: 'n1', at: AT, kind: 'member_named', member: { id: 'a', name: 'Jo' } },
      { id: 'n2', at: AT, kind: 'member_named', member: { id: 'b', name: 'Kari' } },
      { id: 'n3', at: AT, kind: 'member_named', member: { id: 'a', name: 'Johann' } },
    ]);

    expect(state.members).toEqual([
      { id: 'a', name: 'Johann' },
      { id: 'b', name: 'Kari' },
    ]);
  });
});
