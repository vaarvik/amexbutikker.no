import type { Card, PlaceId } from '@amexbutikker/contracts';
import type {
  ChosenCard,
  LocalDate,
  Milestone,
  MilestonePeriod,
  MilestoneProgress,
  Purchase,
  PurchasePortion,
  PurchaseSplit,
  SpendingChange,
  SpendingEntry,
  SpendingMember,
  SharesPeriod,
  SpendingShares,
  SpendingSource,
  SpendingState,
  YearSpending,
} from './spending.model';

/** The Bonus tab's document on the phone. */
export interface SpendingStorage {
  /** The empty state when nothing is stored or the stored value is unreadable. */
  find(): Promise<SpendingState>;
  save(state: SpendingState): Promise<void>;
}

/**
 * Applies changes to a state. Pure and idempotent: the same changes in the same order give the
 * same state, and a change applied twice does nothing. The household's phones all use it.
 */
export interface SpendingStateCalculator {
  apply(state: SpendingState, changes: readonly SpendingChange[]): SpendingState;
  /**
   * The changes that rebuild `state` from empty, to share what a phone had before joining. Their
   * ids derive from the items, so the same state gives the same changes.
   */
  changesFor(state: SpendingState, at: string): SpendingChange[];
}

/**
 * Told about every change made to spending on this phone, to share it. The household service is
 * one; a phone in no household drops them.
 */
export interface SpendingChangeNotifier {
  changed(changes: readonly SpendingChange[]): Promise<void>;
}

/** Where one milestone stands on `today`. Pure. */
export interface MilestoneProgressCalculator {
  calculate(
    milestone: Milestone,
    entries: readonly SpendingEntry[],
    today: LocalDate,
  ): MilestoneProgress;
}

/** This year's purchases, month by month. Pure. */
export interface YearSpendingSummarizer {
  summarize(purchases: readonly Purchase[], today: LocalDate): YearSpending;
}

/** How purchases split between a household's members. Pure. */
export interface SpendingShareCalculator {
  /**
   * Splits between this phone (`me`) and everyone who paid something. Named members who paid
   * nothing, such as phones that left the household, are left out. Who appears is decided from
   * every purchase; amounts count only purchases on or after `from` when given.
   *
   * @param members names the people; it does not decide who takes part.
   * @param from inclusive start of the Fordeling period; omit or null to count from the start.
   * @param until exclusive end of the period; omit or null to count up to now.
   * @returns null with fewer than two people: there is nothing to split.
   */
  calculate(
    purchases: readonly Purchase[],
    members: readonly SpendingMember[],
    me: string,
    from?: LocalDate | null,
    until?: LocalDate | null,
  ): SpendingShares | null;
}

/** "Johann delte et kjøp med deg": a Split purchase someone else paid gave this phone a part. */
export interface SplitNotice {
  readonly purchaseId: string;
  /** The payer's name; empty when they have not named themselves. */
  readonly byName: string;
  readonly merchant: string | null;
  readonly myNok: number;
  readonly totalNok: number;
}

/** Tells this phone's owner about a part of a purchase they were given. */
export interface SplitNoticeNotifier {
  /** Never throws: without permission there is simply no notice. */
  notify(notice: SplitNotice): Promise<void>;
}

/** The part of expo-notifications the split notice uses. */
export interface ExpoSplitNotificationsModule {
  scheduleNotificationAsync(request: {
    readonly identifier: string;
    readonly content: {
      readonly title: string;
      readonly body: string;
      readonly data: Readonly<Record<string, string>>;
    };
    readonly trigger: {
      readonly type: 'timeInterval';
      readonly seconds: number;
      readonly repeats: false;
    };
  }): Promise<string>;
}

/** This phone's member id: random, made once and kept on the phone. */
export interface MemberIdProvider {
  current(): Promise<string>;
  /** Takes over another member's id, e.g. the person's old phone or web app. Kept from now on. */
  adopt(id: string): Promise<void>;
}

/** Today's date on the phone. */
export interface LocalDateProvider {
  today(): LocalDate;
}

/** Ids for stored items. Unique on this phone. */
export interface IdGenerator {
  next(): string;
}

export interface NewPurchase {
  readonly date: LocalDate;
  readonly amountNok: number;
  readonly merchant?: string;
  readonly placeId?: PlaceId;
  /** Defaults to `manual`. */
  readonly source?: SpendingSource;
  /** Defaults to `private`. Paid by this phone's member. */
  readonly split?: PurchaseSplit;
  /** With `split`: each person's part, adding up to `amountNok`. */
  readonly portions?: readonly PurchasePortion[];
  /** Privat or Felles is not chosen yet (Apple Pay); `split` is then ignored. */
  readonly unconfirmed?: true;
}

/** A change to who paid a purchase and whom it is for. */
export interface PurchaseUpdate {
  readonly paidBy: string | null;
  readonly split: PurchaseSplit;
  /**
   * With `split`: each person's part, adding up to the amount (the corrected one when given).
   * Left out, a Split purchase keeps its parts, so the amount cannot change without them.
   */
  readonly portions?: readonly PurchasePortion[];
  /** Corrections; left out, the purchase keeps what it has. */
  readonly date?: LocalDate;
  readonly amountNok?: number;
  /** Null removes the place. */
  readonly merchant?: string | null;
  /** Null or blank removes the note. */
  readonly note?: string | null;
  /** The person chose `split`: an unconfirmed purchase becomes confirmed. */
  readonly confirmed?: true;
}

export interface NewMilestone {
  readonly title: string;
  readonly targetNok: number;
  readonly period: MilestonePeriod;
  readonly reward: string;
}

/** What the Bonus tab shows. */
export interface SpendingOverview {
  readonly progress: readonly MilestoneProgress[];
  /** Newest first. */
  readonly purchases: readonly Purchase[];
  /** Registered purchases this calendar year. */
  readonly year: YearSpending;
  /** The card the user has chosen; null until then. */
  readonly card: ChosenCard | null;
  /** This phone's member id. */
  readonly me: string;
  /** The household's named members, this phone's included once it is named. */
  readonly members: readonly SpendingMember[];
  /** The period now; null with fewer than two members. */
  readonly shares: SpendingShares | null;
  /** Every Fordeling period, oldest first; the last is the period now. Always at least one. */
  readonly periods: readonly SharesPeriod[];
  /**
   * Everyone in Bonus: this phone first, then the named members and anyone else who paid, with
   * everything they paid (all time, every split).
   */
  readonly people: readonly PersonTotal[];
  /** The last oppgjør: the period now starts that day. Null before any. */
  readonly sharesFrom: LocalDate | null;
}

/** One person (or unnamed phone) in Bonus and what they paid. */
export interface PersonTotal {
  readonly id: string;
  /** Empty when the phone's owner has not named themselves. */
  readonly name: string;
  readonly paidNok: number;
  readonly purchaseCount: number;
}

/** Everything the Bonus tab does. Every change returns the new overview. */
export interface SpendingService {
  overview(): Promise<SpendingOverview>;
  addPurchase(purchase: NewPurchase): Promise<SpendingOverview>;
  /** Adds a purchase like `addPurchase`, and returns it, with its id, instead of the overview. */
  recordPurchase(purchase: NewPurchase): Promise<Purchase>;
  /** Records "spent so far in this milestone's period", as of today. */
  updateTotal(milestoneId: string, amountNok: number): Promise<SpendingOverview>;
  removeEntry(id: string): Promise<SpendingOverview>;
  /**
   * Changes who paid a purchase and whom it is for, and corrects its amount, date or place.
   * Rejects Split parts that do not add up to the amount.
   */
  updatePurchase(id: string, update: PurchaseUpdate): Promise<SpendingOverview>;
  /** Names this phone's member, as the other phones in the household see it. */
  nameMe(name: string): Promise<SpendingOverview>;
  /**
   * "Jeg er Johann" on a new phone: this phone becomes that member (named, or a phone that paid),
   * and the purchases it paid as its old member move along. Does nothing for an unknown id.
   */
  becomeMember(id: string): Promise<SpendingOverview>;
  /** Takes a member with no purchases out of the list. Does nothing for this phone or a payer. */
  removeMember(id: string): Promise<SpendingOverview>;
  /**
   * Adds an oppgjør on `date`: a new Fordeling period starts that day. After the last one it is a
   * new period now; before it, a historic one splits an old period. The purchases stay. Does
   * nothing for a day that already has one.
   */
  addCheckpoint(date: LocalDate): Promise<SpendingOverview>;
  /** Moves the oppgjør on `from` to `to`. Does nothing when `from` has none or `to` already has one. */
  moveCheckpoint(from: LocalDate, to: LocalDate): Promise<SpendingOverview>;
  /** Takes the oppgjør on `date` away; its period joins the one before. */
  removeCheckpoint(date: LocalDate): Promise<SpendingOverview>;
  addMilestone(milestone: NewMilestone): Promise<SpendingOverview>;
  /**
   * Chooses the user's card (null: none). Its yearly goals are added; goals of a card chosen
   * before are removed with their typed totals. Choosing the same card again keeps them.
   */
  setCard(card: Card | null): Promise<SpendingOverview>;
  /** Removes the milestone and its typed totals. */
  removeMilestone(id: string): Promise<SpendingOverview>;
  /**
   * Merges changes from the other phones in the household. They are not passed on to the
   * notifier again. A recent Split purchase someone else paid that now gives this phone a part
   * (a new one, or a changed part) is told to the split notifier.
   */
  receive(changes: readonly SpendingChange[]): Promise<SpendingOverview>;
  /** Today on the phone, the default date for a new purchase. */
  today(): LocalDate;
}

/** Norwegian text for amounts and dates, and parsing what the user types. */
export interface SpendingPresenter {
  /** `150 000 kr`. */
  amount(nok: number): string;
  /** `31. des. 2026`. */
  date(date: LocalDate): string;
  /** `150 000`, `150000`, `1 299,50` → whole kroner; null when it is not a positive amount. */
  parseAmount(text: string): number | null;
  /** `31.12.2026`, `31.12.26`, `2026-12-31` → LocalDate; null when it is not a real date. */
  parseDate(text: string): LocalDate | null;
  /** `31.12.2026`, the form `parseDate` reads. */
  dateInput(date: LocalDate): string;
}

/** `GET /v1/cards`. */
export interface CardsApiClient {
  list(): Promise<readonly Card[]>;
}
