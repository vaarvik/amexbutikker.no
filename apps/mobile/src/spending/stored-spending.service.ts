import type { Card, Clock } from '@amexbutikker/contracts';
import type {
  LocalDate,
  Milestone,
  Purchase,
  PurchasePortion,
  SpendingChange,
  SpendingState,
} from './spending.model';
import { MEMBER_NAME_MAX_LENGTH } from './spending.model';
import type {
  IdGenerator,
  LocalDateProvider,
  MemberIdProvider,
  MilestoneProgressCalculator,
  NewMilestone,
  NewPurchase,
  PersonTotal,
  PurchaseUpdate,
  SpendingOverview,
  SpendingChangeNotifier,
  SpendingService,
  SpendingShareCalculator,
  SpendingStateCalculator,
  SpendingStorage,
  SplitNoticeNotifier,
  YearSpendingSummarizer,
} from './spending.ports';

export interface StoredSpendingServiceConfig {
  /** A Split purchase dated longer ago than this is not told about (e.g. when joining). */
  readonly splitNoticeDays: number;
}

const DAY_MS = 86_400_000;

/** What a change looks like before it gets its id and time. */
type ChangeBody = SpendingChange extends infer C
  ? C extends SpendingChange
    ? Omit<C, 'id' | 'at'>
    : never
  : never;

/**
 * The Bonus tab over one stored document. Every change is a `SpendingChange`: replayed onto the
 * document, saved, and passed to the listener so a household can share it. The document is small
 * (a few hundred entries).
 */
export class StoredSpendingService implements SpendingService {
  public constructor(
    private readonly storage: SpendingStorage,
    private readonly calculator: MilestoneProgressCalculator,
    private readonly dates: LocalDateProvider,
    private readonly ids: IdGenerator,
    private readonly years: YearSpendingSummarizer,
    private readonly replay: SpendingStateCalculator,
    private readonly notifier: SpendingChangeNotifier,
    private readonly clock: Clock,
    private readonly shares: SpendingShareCalculator,
    private readonly me: MemberIdProvider,
    private readonly splitNotices: SplitNoticeNotifier,
    private readonly config: StoredSpendingServiceConfig,
  ) {}

  public async overview(): Promise<SpendingOverview> {
    return this.present(await this.storage.find());
  }

  public async addPurchase(purchase: NewPurchase): Promise<SpendingOverview> {
    await this.recordPurchase(purchase);
    return this.overview();
  }

  public async recordPurchase(purchase: NewPurchase): Promise<Purchase> {
    const portions = this.checkedPortions(
      purchase.unconfirmed === true ? undefined : purchase.split,
      purchase.portions,
      purchase.amountNok,
    );
    const added: Purchase = {
      kind: 'purchase',
      id: this.ids.next(),
      date: purchase.date,
      amountNok: purchase.amountNok,
      merchant: purchase.merchant ?? null,
      placeId: purchase.placeId ?? null,
      source: purchase.source ?? 'manual',
      paidBy: await this.me.current(),
      ...(purchase.unconfirmed === true
        ? { split: 'shared', unconfirmed: true }
        : { split: purchase.split ?? 'private' }),
      ...(portions === undefined ? {} : { portions }),
    };
    await this.change(() => [{ kind: 'entry_added', entry: added }]);
    return added;
  }

  public updateTotal(milestoneId: string, amountNok: number): Promise<SpendingOverview> {
    return this.change(() => [
      {
        kind: 'entry_added',
        entry: {
          kind: 'total',
          id: this.ids.next(),
          milestoneId,
          date: this.dates.today(),
          amountNok,
        },
      },
    ]);
  }

  public removeEntry(id: string): Promise<SpendingOverview> {
    return this.change(() => [{ kind: 'entry_removed', entryId: id }]);
  }

  public async updatePurchase(id: string, update: PurchaseUpdate): Promise<SpendingOverview> {
    if (update.split === 'split') {
      const current = (await this.storage.find()).entries.find(
        (entry): entry is Purchase => entry.kind === 'purchase' && entry.id === id,
      );
      if (current !== undefined) {
        this.checkedPortions(
          'split',
          update.portions ?? current.portions,
          update.amountNok ?? current.amountNok,
        );
      }
    }
    return this.change(() => [
      {
        kind: 'purchase_updated',
        entryId: id,
        paidBy: update.paidBy,
        split: update.split,
        ...(update.split === 'split' && update.portions !== undefined
          ? { portions: update.portions.filter((portion) => portion.amountNok > 0) }
          : {}),
        ...(update.date === undefined ? {} : { date: update.date }),
        ...(update.amountNok === undefined ? {} : { amountNok: update.amountNok }),
        ...(update.merchant === undefined
          ? {}
          : { merchant: update.merchant === null ? null : update.merchant.trim() || null }),
        ...(update.note === undefined
          ? {}
          : { note: update.note === null ? null : update.note.trim() || null }),
        ...(update.confirmed === true ? { confirmed: true } : {}),
      },
    ]);
  }

  public async nameMe(name: string): Promise<SpendingOverview> {
    const trimmed = name.trim().slice(0, MEMBER_NAME_MAX_LENGTH);
    if (trimmed === '') {
      return this.overview();
    }
    const id = await this.me.current();
    return this.change(() => [{ kind: 'member_named', member: { id, name: trimmed } }]);
  }

  public async becomeMember(id: string): Promise<SpendingOverview> {
    const state = await this.storage.find();
    const old = await this.me.current();
    if (id === old || !this.knows(state, id)) {
      return this.present(state);
    }
    await this.me.adopt(id);
    const moved = (portions: readonly PurchasePortion[]) =>
      portions.map((portion) =>
        portion.memberId === old ? { ...portion, memberId: id } : portion,
      );
    return this.change((current) =>
      current.entries
        .filter(
          (entry): entry is Purchase =>
            entry.kind === 'purchase' &&
            (entry.paidBy === old ||
              (entry.portions ?? []).some((portion) => portion.memberId === old)),
        )
        .map((purchase) => ({
          kind: 'purchase_updated',
          entryId: purchase.id,
          paidBy: purchase.paidBy === old ? id : purchase.paidBy,
          split: purchase.split,
          ...(purchase.portions === undefined ? {} : { portions: moved(purchase.portions) }),
        })),
    );
  }

  public async removeMember(id: string): Promise<SpendingOverview> {
    const state = await this.storage.find();
    const paid = state.entries.some((entry) => entry.kind === 'purchase' && entry.paidBy === id);
    if (paid || id === (await this.me.current())) {
      return this.present(state);
    }
    return this.change(() => [{ kind: 'member_removed', memberId: id }]);
  }

  public addCheckpoint(date: LocalDate): Promise<SpendingOverview> {
    return this.change((state) =>
      state.checkpoints.includes(date) ? [] : [{ kind: 'shares_checkpointed', date }],
    );
  }

  public moveCheckpoint(from: LocalDate, to: LocalDate): Promise<SpendingOverview> {
    return this.change((state) =>
      from === to || !state.checkpoints.includes(from) || state.checkpoints.includes(to)
        ? []
        : [
            { kind: 'checkpoint_removed', date: from },
            { kind: 'shares_checkpointed', date: to },
          ],
    );
  }

  public removeCheckpoint(date: LocalDate): Promise<SpendingOverview> {
    return this.change((state) =>
      state.checkpoints.includes(date) ? [{ kind: 'checkpoint_removed', date }] : [],
    );
  }

  public addMilestone(milestone: NewMilestone): Promise<SpendingOverview> {
    return this.change(() => [
      {
        kind: 'milestone_added',
        milestone: { ...milestone, id: this.ids.next(), programmeId: null },
      },
    ]);
  }

  public setCard(card: Card | null): Promise<SpendingOverview> {
    return this.change((state) => {
      // The same card keeps its goals (and their totals); another card brings its own.
      const kept = state.milestones.filter(
        (milestone) => card !== null && milestone.programmeId === card.id,
      );
      const goals: Milestone[] =
        card === null || kept.length > 0
          ? kept
          : card.goals
              .filter((goal) => goal.period.kind === 'calendar_year')
              .map((goal) => ({
                id: this.ids.next(),
                title: goal.title,
                targetNok: goal.targetNok,
                period: { kind: 'calendar_year' } as const,
                reward: goal.reward,
                programmeId: card.id,
              }));
      return [
        {
          kind: 'card_set',
          card: card === null ? null : { id: card.id, name: card.name, shortName: card.shortName },
          milestones: goals,
        },
      ];
    });
  }

  public removeMilestone(id: string): Promise<SpendingOverview> {
    return this.change(() => [{ kind: 'milestone_removed', milestoneId: id }]);
  }

  public async receive(changes: readonly SpendingChange[]): Promise<SpendingOverview> {
    const before = await this.storage.find();
    const next = this.replay.apply(before, changes);
    await this.storage.save(next);
    await this.tellSplits(before, next);
    return this.present(next);
  }

  /** Split parts must add up to the amount; parts of nothing are left out. */
  private checkedPortions(
    split: NewPurchase['split'],
    portions: readonly PurchasePortion[] | undefined,
    amountNok: number,
  ): readonly PurchasePortion[] | undefined {
    if (split !== 'split') {
      return undefined;
    }
    const kept = (portions ?? []).filter((portion) => portion.amountNok > 0);
    const sum = kept.reduce((total, portion) => total + portion.amountNok, 0);
    const people = new Set(kept.map((portion) => portion.memberId));
    if (sum !== amountNok || people.size !== kept.length) {
      throw new RangeError(`Split parts add up to ${String(sum)}, not ${String(amountNok)}`);
    }
    return kept;
  }

  /** Tells about each recent Split purchase someone else paid where this phone's part changed. */
  private async tellSplits(before: SpendingState, next: SpendingState): Promise<void> {
    const me = await this.me.current();
    const today = Date.parse(this.dates.today());
    const partOf = (state: SpendingState, id: string) => {
      const purchase = state.entries.find((entry) => entry.kind === 'purchase' && entry.id === id);
      return purchase?.kind === 'purchase' && purchase.split === 'split'
        ? (purchase.portions?.find((portion) => portion.memberId === me)?.amountNok ?? 0)
        : 0;
    };
    for (const entry of next.entries) {
      if (
        entry.kind !== 'purchase' ||
        entry.split !== 'split' ||
        entry.paidBy === null ||
        entry.paidBy === me ||
        today - Date.parse(entry.date) > this.config.splitNoticeDays * DAY_MS
      ) {
        continue;
      }
      const mine = partOf(next, entry.id);
      if (mine > 0 && mine !== partOf(before, entry.id)) {
        await this.splitNotices.notify({
          purchaseId: entry.id,
          byName: next.members.find((member) => member.id === entry.paidBy)?.name ?? '',
          merchant: entry.merchant,
          myNok: mine,
          totalNok: entry.amountNok,
        });
      }
    }
  }

  public today(): LocalDate {
    return this.dates.today();
  }

  private async change(
    describe: (state: SpendingState) => readonly ChangeBody[],
  ): Promise<SpendingOverview> {
    const state = await this.storage.find();
    const at = this.clock.now().toISOString();
    const changes: SpendingChange[] = describe(state).map((body) => ({
      ...body,
      id: this.ids.next(),
      at,
    }));
    const next = this.replay.apply(state, changes);
    await this.storage.save(next);
    // Sharing must never break the Bonus tab; a household catches up on its next sync.
    await this.notifier.changed(changes).catch(() => undefined);
    return this.present(next);
  }

  private async present(state: SpendingState): Promise<SpendingOverview> {
    const today = this.dates.today();
    const me = await this.me.current();
    const purchases = state.entries
      .filter((entry): entry is Purchase => entry.kind === 'purchase')
      .reverse()
      .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
    return {
      progress: state.milestones.map((milestone) =>
        this.calculator.calculate(milestone, state.entries, today),
      ),
      // Newest date first; on the same date, the one added last first.
      purchases,
      year: this.years.summarize(purchases, today),
      card: state.card,
      me,
      members: state.members,
      shares: this.shares.calculate(purchases, state.members, me, state.checkpoints.at(-1) ?? null),
      periods: [null, ...state.checkpoints].map((from, index) => {
        const until = state.checkpoints[index] ?? null;
        return {
          from,
          until,
          shares: this.shares.calculate(purchases, state.members, me, from, until),
        };
      }),
      people: this.people(purchases, state, me),
      sharesFrom: state.checkpoints.at(-1) ?? null,
    };
  }

  private people(purchases: readonly Purchase[], state: SpendingState, me: string): PersonTotal[] {
    const ids = [
      me,
      ...state.members.map((member) => member.id),
      ...purchases.flatMap((purchase) => purchase.paidBy ?? []),
    ].filter((id, index, all) => all.indexOf(id) === index);
    return ids.map((id) => {
      const paid = purchases.filter((purchase) => purchase.paidBy === id);
      return {
        id,
        name: state.members.find((member) => member.id === id)?.name ?? '',
        paidNok: paid.reduce((total, purchase) => total + purchase.amountNok, 0),
        purchaseCount: paid.length,
      };
    });
  }

  /** A named member or a phone that paid something. */
  private knows(state: SpendingState, id: string): boolean {
    return (
      state.members.some((member) => member.id === id) ||
      state.entries.some((entry) => entry.kind === 'purchase' && entry.paidBy === id)
    );
  }
}
