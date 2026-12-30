import type { Card, PlaceId } from '@amexbutikker/contracts';
import { describe, expect, it } from 'vitest';
import { KeyValueSpendingStorage } from '../../src/spending/key-value-spending.storage';
import { MapKeyValueStorage } from '../shared/mobile-test.data';
import type { SpendingChange } from '../../src/spending/spending.model';
import type {
  SpendingChangeNotifier,
  SplitNotice,
  SplitNoticeNotifier,
} from '../../src/spending/spending.ports';
import {
  FixedLocalDateProvider,
  FixedMemberIdProvider,
  purchase,
  spendingService,
} from './spending-test.data';

function card(id: string, goals: Card['goals']): Card {
  return {
    id,
    name: `Kort ${id}`,
    shortName: id,
    goals,
    sourceUrl: 'https://example.no/vilkar',
    fetchedAt: '2026-11-08',
  };
}

const PREMIUM = card('premium', [
  { title: 'Kupong', targetNok: 150_000, period: { kind: 'calendar_year' }, reward: '2-for-1' },
  // Only yearly goals come with the card; a window needs a start date the user gives.
  { title: 'Velkomst', targetNok: 90_000, period: { kind: 'window', months: 9 }, reward: '' },
]);
const CLASSIC = card('classic', [
  { title: 'Kupong', targetNok: 100_000, period: { kind: 'calendar_year' }, reward: '2-for-1' },
]);

function setup() {
  const dates = new FixedLocalDateProvider('2026-11-07');
  const storage = new KeyValueSpendingStorage(new MapKeyValueStorage(), { key: 'spending' });
  const service = spendingService(storage, dates);
  return { service, storage, dates };
}

class RecordingSplitNotices implements SplitNoticeNotifier {
  public readonly notices: SplitNotice[] = [];

  public notify(notice: SplitNotice): Promise<void> {
    this.notices.push(notice);
    return Promise.resolve();
  }
}

function theirSplit(id: string, date: string, mine: number, at = '2026-11-07T10:00:00.000Z') {
  return {
    id: `c-${id}-${String(mine)}`,
    at,
    kind: 'entry_added' as const,
    entry: {
      ...purchase(date, 400, id),
      merchant: 'Kiwi',
      paidBy: 'kari',
      split: 'split' as const,
      portions: [
        { memberId: 'kari', amountNok: 400 - mine },
        { memberId: 'me', amountNok: mine },
      ],
    },
  };
}

describe('StoredSpendingService', () => {
  describe('Split', () => {
    it('saves the parts and counts each as that person’s own', async () => {
      const { service } = setup();
      await service.nameMe('Johann');
      await service.recordPurchase({ date: '2026-11-07', amountNok: 50, split: 'private' });
      const split = await service.recordPurchase({
        date: '2026-11-07',
        amountNok: 400,
        split: 'split',
        portions: [
          { memberId: 'me', amountNok: 300 },
          { memberId: 'kari', amountNok: 100 },
          { memberId: 'nobody', amountNok: 0 },
        ],
      });

      expect(split.portions).toEqual([
        { memberId: 'me', amountNok: 300 },
        { memberId: 'kari', amountNok: 100 },
      ]);
      const shares = (await service.overview()).shares;
      expect(shares?.sharedNok).toBe(0);
      expect(shares?.members.map((share) => [share.member.id, share.privateNok])).toEqual([
        ['me', 350],
        ['kari', 100],
      ]);
    });

    it('refuses parts that do not add up or name someone twice', async () => {
      const { service } = setup();

      await expect(
        service.recordPurchase({
          date: '2026-11-07',
          amountNok: 400,
          split: 'split',
          portions: [{ memberId: 'me', amountNok: 300 }],
        }),
      ).rejects.toThrow(RangeError);
      await expect(
        service.recordPurchase({
          date: '2026-11-07',
          amountNok: 400,
          split: 'split',
          portions: [
            { memberId: 'me', amountNok: 200 },
            { memberId: 'me', amountNok: 200 },
          ],
        }),
      ).rejects.toThrow(RangeError);
      expect((await service.overview()).purchases).toEqual([]);
    });

    it('changes the parts with the amount, and not the amount without them', async () => {
      const { service } = setup();
      const bought = await service.recordPurchase({ date: '2026-11-07', amountNok: 400 });

      await service.updatePurchase(bought.id, {
        paidBy: 'me',
        split: 'split',
        portions: [
          { memberId: 'me', amountNok: 200 },
          { memberId: 'kari', amountNok: 200 },
        ],
      });
      await expect(
        service.updatePurchase(bought.id, { paidBy: 'me', split: 'split', amountNok: 500 }),
      ).rejects.toThrow(RangeError);
      const overview = await service.updatePurchase(bought.id, {
        paidBy: 'me',
        split: 'split',
        amountNok: 500,
        portions: [
          { memberId: 'me', amountNok: 100 },
          { memberId: 'kari', amountNok: 400 },
        ],
      });

      expect(overview.purchases[0]).toMatchObject({
        amountNok: 500,
        split: 'split',
        portions: [
          { memberId: 'me', amountNok: 100 },
          { memberId: 'kari', amountNok: 400 },
        ],
      });

      const back = await service.updatePurchase(bought.id, { paidBy: 'me', split: 'shared' });
      expect(back.purchases[0]).not.toHaveProperty('portions');
    });

    it('moves this phone’s parts along when it takes over another member', async () => {
      const storage = new KeyValueSpendingStorage(new MapKeyValueStorage(), { key: 'spending' });
      const me = new FixedMemberIdProvider('new');
      const service = spendingService(storage, undefined, undefined, me);
      const added = theirSplit('p1', '2026-11-07', 150);
      await service.receive([
        {
          id: 'n',
          at: '2026-11-07T10:00:00.000Z',
          kind: 'member_named',
          member: { id: 'old', name: 'Johann' },
        },
        {
          ...added,
          entry: {
            ...added.entry,
            portions: [
              { memberId: 'kari', amountNok: 250 },
              { memberId: 'new', amountNok: 150 },
            ],
          },
        },
      ]);

      const overview = await service.becomeMember('old');

      expect(overview.purchases[0]?.portions).toEqual([
        { memberId: 'kari', amountNok: 250 },
        { memberId: 'old', amountNok: 150 },
      ]);
      expect(overview.purchases[0]?.paidBy).toBe('kari');
    });

    it('tells about a recent part someone else gave this phone, once per change', async () => {
      const storage = new KeyValueSpendingStorage(new MapKeyValueStorage(), { key: 'spending' });
      const notices = new RecordingSplitNotices();
      const service = spendingService(storage, undefined, undefined, undefined, notices);
      await service.receive([
        {
          id: 'n',
          at: '2026-11-07T10:00:00.000Z',
          kind: 'member_named',
          member: { id: 'kari', name: 'Kari' },
        },
        theirSplit('p1', '2026-11-06', 150),
        // Too old to tell about, e.g. when joining a household.
        theirSplit('p2', '2026-10-01', 100),
      ]);
      await service.receive([theirSplit('p1', '2026-11-06', 150)]);
      await service.receive([
        {
          id: 'u',
          at: '2026-11-07T11:00:00.000Z',
          kind: 'purchase_updated',
          entryId: 'p1',
          paidBy: 'kari',
          split: 'split',
          portions: [
            { memberId: 'kari', amountNok: 200 },
            { memberId: 'me', amountNok: 200 },
          ],
        },
      ]);

      expect(notices.notices).toEqual([
        { purchaseId: 'p1', byName: 'Kari', merchant: 'Kiwi', myNok: 150, totalNok: 400 },
        { purchaseId: 'p1', byName: 'Kari', merchant: 'Kiwi', myNok: 200, totalNok: 400 },
      ]);
    });
  });

  it('starts empty, without a card', async () => {
    const { storage } = setup();
    const service = spendingService(storage);

    await expect(service.overview()).resolves.toMatchObject({
      progress: [],
      purchases: [],
      year: { year: 2026, spentNok: 0, purchaseCount: 0 },
      card: null,
    });
    expect(service.today()).toBe('2026-11-07');
  });

  it('counts purchases towards a custom milestone and keeps them after a restart', async () => {
    const { service, storage } = setup();
    await service.addMilestone({
      title: 'Mål',
      targetNok: 10_000,
      period: { kind: 'calendar_year' },
      reward: 'Noe fint',
    });
    await service.addPurchase({ date: '2026-03-01', amountNok: 1_000 });
    const overview = await service.addPurchase({
      date: '2026-05-01',
      amountNok: 2_500,
      merchant: 'Kafé Åsen',
      placeId: '0190a000-0000-7000-8000-000000000001' as PlaceId,
    });

    expect(overview.progress[0]).toMatchObject({ spentNok: 3_500, remainingNok: 6_500 });
    expect(overview.purchases.map((purchase) => [purchase.date, purchase.merchant])).toEqual([
      ['2026-05-01', 'Kafé Åsen'],
      ['2026-03-01', null],
    ]);
    expect((await storage.find()).milestones).toHaveLength(1);
  });

  it('sums this year for the progress at the top', async () => {
    const { service } = setup();
    await service.addPurchase({ date: '2026-10-02', amountNok: 300 });
    const overview = await service.addPurchase({ date: '2026-11-01', amountNok: 200 });

    expect(overview.year).toMatchObject({ spentNok: 500, purchaseCount: 2 });
    expect(overview.year.months.slice(-2)).toEqual([
      { month: 10, nok: 300 },
      { month: 11, nok: 200 },
    ]);
  });

  it('records a purchase from the wallet and returns it with its id', async () => {
    const { service, storage } = setup();

    const purchase = await service.recordPurchase({
      date: '2026-11-07',
      amountNok: 249,
      merchant: 'Kaffebrenneriet',
      source: 'wallet',
    });

    expect(purchase.id).not.toBe('');
    expect(purchase).toEqual({
      kind: 'purchase',
      id: purchase.id,
      date: '2026-11-07',
      amountNok: 249,
      merchant: 'Kaffebrenneriet',
      placeId: null,
      source: 'wallet',
      paidBy: 'me',
      split: 'private',
    });
    expect((await storage.find()).entries).toEqual([purchase]);
    expect((await service.overview()).purchases[0]?.source).toBe('wallet');
  });

  it('marks a typed purchase as manual', async () => {
    const { service } = setup();

    const overview = await service.addPurchase({ date: '2026-11-07', amountNok: 1 });

    expect(overview.purchases[0]?.source).toBe('manual');
  });

  it('lists purchases newest first, the last added first on the same day', async () => {
    const { service } = setup();
    await service.addPurchase({ date: '2026-03-01', amountNok: 1 });
    await service.addPurchase({ date: '2026-03-02', amountNok: 2 });
    const overview = await service.addPurchase({ date: '2026-03-01', amountNok: 3 });

    expect(overview.purchases.map((purchase) => purchase.amountNok)).toEqual([2, 3, 1]);
  });

  it('records a typed total as of today and removes entries by id', async () => {
    const { service } = setup();
    const added = await service.addMilestone({
      title: 'Mål',
      targetNok: 100_000,
      period: { kind: 'calendar_year' },
      reward: '',
    });
    const id = added.progress[0]?.milestone.id ?? '';
    await service.addPurchase({ date: '2026-11-07', amountNok: 500 });

    const withTotal = await service.updateTotal(id, 40_000);
    const purchaseId = withTotal.purchases[0]?.id ?? '';
    const withoutPurchase = await service.removeEntry(purchaseId);

    expect(withTotal.progress[0]).toMatchObject({ spentNok: 40_000, totalAsOf: '2026-11-07' });
    expect(withoutPurchase.purchases).toEqual([]);
  });

  it('removes a milestone together with its totals', async () => {
    const { service, storage } = setup();
    const added = await service.addMilestone({
      title: 'Mål',
      targetNok: 100,
      period: { kind: 'calendar_year' },
      reward: '',
    });
    const id = added.progress[0]?.milestone.id ?? '';
    await service.updateTotal(id, 50);
    await service.addPurchase({ date: '2026-01-01', amountNok: 10 });

    await expect(service.removeMilestone(id)).resolves.toMatchObject({ progress: [] });
    expect((await storage.find()).entries.map((entry) => entry.kind)).toEqual(['purchase']);
  });

  it('sets up the yearly goals of the chosen card, first', async () => {
    const { service } = setup();
    await service.addMilestone({
      title: 'Velkomstbonus',
      targetNok: 90_000,
      period: { kind: 'window', start: '2026-02-01', months: 9 },
      reward: '',
    });

    const overview = await service.setCard(PREMIUM);

    expect(overview.card).toEqual({ id: 'premium', name: 'Kort premium', shortName: 'premium' });
    expect(overview.progress.map((progress) => progress.milestone)).toEqual([
      expect.objectContaining({
        title: 'Kupong',
        targetNok: 150_000,
        period: { kind: 'calendar_year' },
        programmeId: 'premium',
      }),
      expect.objectContaining({ title: 'Velkomstbonus', programmeId: null }),
    ]);
  });

  it('keeps the goals and their totals when the same card is chosen again', async () => {
    const { service } = setup();
    const first = await service.setCard(PREMIUM);
    const id = first.progress[0]?.milestone.id ?? '';
    await service.updateTotal(id, 40_000);

    const again = await service.setCard(PREMIUM);

    expect(again.progress).toHaveLength(1);
    expect(again.progress[0]).toMatchObject({ milestone: { id }, spentNok: 40_000 });
  });

  it('swaps the goals and drops their totals when another card is chosen', async () => {
    const { service, storage } = setup();
    const first = await service.setCard(PREMIUM);
    await service.updateTotal(first.progress[0]?.milestone.id ?? '', 40_000);

    const overview = await service.setCard(CLASSIC);

    expect(overview.progress.map((progress) => progress.milestone.targetNok)).toEqual([100_000]);
    expect((await storage.find()).entries).toEqual([]);
  });

  it('clears the card and its goals for "Annet kort", keeping the user\'s own', async () => {
    const { service } = setup();
    await service.setCard(CLASSIC);
    await service.addMilestone({
      title: 'Eget',
      targetNok: 10_000,
      period: { kind: 'calendar_year' },
      reward: '',
    });

    const overview = await service.setCard(null);

    expect(overview.card).toBeNull();
    expect(overview.progress.map((progress) => progress.milestone.title)).toEqual(['Eget']);
  });

  it('adds no goals for a card without any', async () => {
    const { service } = setup();

    const overview = await service.setCard(card('gold', []));

    expect(overview).toMatchObject({ card: { id: 'gold' }, progress: [] });
  });

  it('tells the notifier each change, with an id and time, and merges received ones silently', async () => {
    const notifier = new RecordingNotifier();
    const storage = new KeyValueSpendingStorage(new MapKeyValueStorage(), { key: 'spending' });
    const service = spendingService(storage, undefined, notifier);

    const bought = await service.recordPurchase({ date: '2026-11-07', amountNok: 120 });
    await service.removeEntry(bought.id);
    await service.setCard(CLASSIC);

    expect(notifier.received.map((change) => change.kind)).toEqual([
      'entry_added',
      'entry_removed',
      'card_set',
    ]);
    expect(notifier.received[0]).toMatchObject({ at: '2026-11-08T12:00:00.000Z' });

    const overview = await service.receive([
      {
        id: 'remote-1',
        at: '2026-11-08T13:00:00.000Z',
        kind: 'entry_added',
        entry: {
          kind: 'purchase',
          id: 'other-phone',
          date: '2026-11-06',
          amountNok: 900,
          merchant: 'Kafé',
          placeId: null,
          source: 'wallet',
          paidBy: 'partner',
          split: 'shared',
        },
      },
    ]);

    expect(overview.purchases.map((purchase) => purchase.id)).toEqual(['other-phone']);
    expect(notifier.received).toHaveLength(3);
  });

  it('keeps working when sharing a change fails', async () => {
    const storage = new KeyValueSpendingStorage(new MapKeyValueStorage(), { key: 'spending' });
    const service = spendingService(storage, undefined, new FailingNotifier());

    await expect(service.addPurchase({ date: '2026-11-07', amountNok: 50 })).resolves.toMatchObject(
      { purchases: [{ amountNok: 50 }] },
    );
  });
});

class RecordingNotifier implements SpendingChangeNotifier {
  public readonly received: SpendingChange[] = [];

  public changed(changes: readonly SpendingChange[]): Promise<void> {
    this.received.push(...changes);
    return Promise.resolve();
  }
}

class FailingNotifier implements SpendingChangeNotifier {
  public changed(): Promise<void> {
    return Promise.reject(new Error('disk'));
  }
}

describe('StoredSpendingService members', () => {
  it('records a private purchase when asked', async () => {
    const { service } = setup();

    const purchase = await service.recordPurchase({
      date: '2026-11-07',
      amountNok: 100,
      split: 'private',
    });

    expect(purchase).toMatchObject({ paidBy: 'me', split: 'private' });
  });

  it('records an unconfirmed purchase and confirms it when the split is chosen', async () => {
    const { service } = setup();
    const purchase = await service.recordPurchase({
      date: '2026-11-07',
      amountNok: 100,
      split: 'private',
      unconfirmed: true,
    });
    expect(purchase).toMatchObject({ split: 'shared', unconfirmed: true });

    const noted = await service.updatePurchase(purchase.id, {
      paidBy: 'me',
      split: 'shared',
      note: 'Middag',
    });
    expect(noted.purchases[0]?.unconfirmed).toBe(true);

    const chosen = await service.updatePurchase(purchase.id, {
      paidBy: 'me',
      split: 'private',
      confirmed: true,
    });
    expect(chosen.purchases[0]?.unconfirmed).toBeUndefined();
    expect(chosen.purchases[0]?.split).toBe('private');
  });

  it('changes who paid and whom it is for', async () => {
    const { service } = setup();
    const purchase = await service.recordPurchase({ date: '2026-11-07', amountNok: 100 });

    const overview = await service.updatePurchase(purchase.id, {
      paidBy: 'partner',
      split: 'private',
    });

    expect(overview.purchases[0]).toMatchObject({ paidBy: 'partner', split: 'private' });
  });

  it("corrects a purchase's amount, date and place, trimming the place", async () => {
    const { service } = setup();
    const purchase = await service.recordPurchase({
      date: '2026-11-07',
      amountNok: 100,
      merchant: 'Kiwi',
    });

    const corrected = await service.updatePurchase(purchase.id, {
      paidBy: 'me',
      split: 'shared',
      amountNok: 129,
      date: '2026-11-06',
      merchant: '  Rema 1000 ',
    });
    expect(corrected.purchases[0]).toMatchObject({
      amountNok: 129,
      date: '2026-11-06',
      merchant: 'Rema 1000',
    });

    const cleared = await service.updatePurchase(purchase.id, {
      paidBy: 'me',
      split: 'shared',
      merchant: null,
    });
    expect(cleared.purchases[0]).toMatchObject({ amountNok: 129, merchant: null });
  });

  it('notes what a purchase was, trimmed, and removes a blank note', async () => {
    const { service } = setup();
    const purchase = await service.recordPurchase({ date: '2026-11-07', amountNok: 100 });

    const noted = await service.updatePurchase(purchase.id, {
      paidBy: 'me',
      split: 'shared',
      note: '  Middag med Kari ',
    });
    expect(noted.purchases[0]?.note).toBe('Middag med Kari');

    const cleared = await service.updatePurchase(purchase.id, {
      paidBy: 'me',
      split: 'shared',
      note: '  ',
    });
    expect(cleared.purchases[0]?.note).toBeUndefined();

    await service.updatePurchase(purchase.id, { paidBy: 'me', split: 'shared', note: 'Kino' });
    const removed = await service.updatePurchase(purchase.id, {
      paidBy: 'me',
      split: 'shared',
      note: null,
    });
    expect(removed.purchases[0]?.note).toBeUndefined();
  });

  it('becomes a named member from an old phone and moves its own purchases along', async () => {
    const { service } = setup();
    await service.receive([
      {
        id: 'n1',
        at: '2026-11-08T13:00:00.000Z',
        kind: 'member_named',
        member: { id: 'old-web', name: 'Johann' },
      },
    ]);
    const mine = await service.recordPurchase({ date: '2026-11-07', amountNok: 100 });

    const overview = await service.becomeMember('old-web');

    expect(overview.me).toBe('old-web');
    expect(overview.purchases.find((each) => each.id === mine.id)?.paidBy).toBe('old-web');
    expect((await service.recordPurchase({ date: '2026-11-07', amountNok: 5 })).paidBy).toBe(
      'old-web',
    );
  });

  it('lists everyone with what they paid, this phone first', async () => {
    const { service } = setup();
    await service.receive([
      {
        id: 'n1',
        at: '2026-11-08T13:00:00.000Z',
        kind: 'member_named',
        member: { id: 'kari', name: 'Karoline' },
      },
      {
        id: 'e1',
        at: '2026-11-08T13:00:00.000Z',
        kind: 'entry_added',
        entry: {
          ...purchase('2026-11-06', 900, 'old-1'),
          paidBy: 'old-web',
        },
      },
    ]);
    await service.recordPurchase({ date: '2026-11-07', amountNok: 100 });

    const { people } = await service.overview();

    expect(people).toEqual([
      { id: 'me', name: '', paidNok: 100, purchaseCount: 1 },
      { id: 'kari', name: 'Karoline', paidNok: 0, purchaseCount: 0 },
      { id: 'old-web', name: '', paidNok: 900, purchaseCount: 1 },
    ]);
  });

  it('becomes an unnamed phone that paid, taking over its purchases', async () => {
    const { service } = setup();
    await service.receive([
      {
        id: 'e1',
        at: '2026-11-08T13:00:00.000Z',
        kind: 'entry_added',
        entry: { ...purchase('2026-11-06', 900, 'old-1'), paidBy: 'old-web' },
      },
    ]);
    await service.recordPurchase({ date: '2026-11-07', amountNok: 100 });

    const overview = await service.becomeMember('old-web');

    expect(overview.me).toBe('old-web');
    expect(overview.people).toEqual([{ id: 'old-web', name: '', paidNok: 1000, purchaseCount: 2 }]);
  });

  it('removes a member without purchases, but never a payer or this phone', async () => {
    const { service } = setup();
    await service.receive([
      {
        id: 'n1',
        at: '2026-11-08T13:00:00.000Z',
        kind: 'member_named',
        member: { id: 'spare', name: 'Test' },
      },
      {
        id: 'e1',
        at: '2026-11-08T13:00:00.000Z',
        kind: 'entry_added',
        entry: { ...purchase('2026-11-06', 900, 'old-1'), paidBy: 'old-web' },
      },
    ]);

    await service.removeMember('old-web');
    await service.removeMember('me');
    const overview = await service.removeMember('spare');

    expect(overview.people.map((person) => person.id)).toEqual(['me', 'old-web']);
  });

  it('stays itself for an unknown member or its own id', async () => {
    const { service } = setup();

    expect((await service.becomeMember('nobody')).me).toBe('me');
    expect((await service.becomeMember('me')).me).toBe('me');
  });

  it('names this phone, trimmed, and ignores an empty name', async () => {
    const { service } = setup();

    await service.nameMe('  Johann ');
    const overview = await service.nameMe('   ');

    expect(overview.me).toBe('me');
    expect(overview.members).toEqual([{ id: 'me', name: 'Johann' }]);
    expect(overview.shares).toBeNull();
  });

  it('defaults a new purchase to private', async () => {
    const { service } = setup();

    const purchase = await service.recordPurchase({ date: '2026-11-07', amountNok: 100 });

    expect(purchase.split).toBe('private');
  });

  it('zeros Fordeling from a shares checkpoint without deleting purchases', async () => {
    const { service, storage } = setup();
    await service.nameMe('Johann');
    await service.recordPurchase({
      date: '2026-11-01',
      amountNok: 300,
      split: 'shared',
    });
    const theirs = await service.recordPurchase({
      date: '2026-11-07',
      amountNok: 100,
      split: 'shared',
    });
    await service.updatePurchase(theirs.id, { paidBy: 'partner', split: 'shared' });

    const overview = await service.addCheckpoint('2026-11-07');

    expect(overview.sharesFrom).toBe('2026-11-07');
    expect(overview.periods.map((period) => [period.from, period.until])).toEqual([
      [null, '2026-11-07'],
      ['2026-11-07', null],
    ]);
    expect(overview.periods[0]?.shares?.sharedNok).toBe(300);
    expect(overview.shares).toMatchObject({
      sharedNok: 100,
      members: [
        { member: { id: 'me', name: 'Johann' }, paidSharedNok: 0, privateNok: 0 },
        { member: { id: 'partner', name: '' }, paidSharedNok: 100, privateNok: 0 },
      ],
    });
    expect((await storage.find()).entries).toHaveLength(2);
  });

  it('adds a historic oppgjør, moves one and takes one away', async () => {
    const { service } = setup();
    await service.addCheckpoint('2026-12-01');
    await service.addCheckpoint('2026-10-01');
    await service.addCheckpoint('2026-10-01');

    expect((await service.overview()).periods.map((period) => period.from)).toEqual([
      null,
      '2026-10-01',
      '2026-12-01',
    ]);

    await service.moveCheckpoint('2026-10-01', '2026-11-01');
    await service.moveCheckpoint('2026-11-01', '2026-12-01');
    await service.moveCheckpoint('2026-09-01', '2026-09-15');
    expect((await service.overview()).periods.map((period) => period.from)).toEqual([
      null,
      '2026-11-01',
      '2026-12-01',
    ]);

    const overview = await service.removeCheckpoint('2026-12-01');
    expect(overview.periods.map((period) => [period.from, period.until])).toEqual([
      [null, '2026-11-01'],
      ['2026-11-01', null],
    ]);
    expect(overview.sharesFrom).toBe('2026-11-01');
  });

  it('splits shared purchases once two members paid', async () => {
    const { service } = setup();
    await service.nameMe('Johann');
    await service.recordPurchase({ date: '2026-11-07', amountNok: 300, split: 'shared' });
    const theirs = await service.recordPurchase({
      date: '2026-11-07',
      amountNok: 100,
      split: 'shared',
    });

    const overview = await service.updatePurchase(theirs.id, {
      paidBy: 'partner',
      split: 'shared',
    });

    expect(overview.shares).toMatchObject({
      sharedNok: 400,
      members: [
        { member: { id: 'me', name: 'Johann' }, paidSharedNok: 300 },
        { member: { id: 'partner', name: '' }, paidSharedNok: 100 },
      ],
    });
  });
});
