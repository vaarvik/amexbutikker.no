import type { PurchaseReminder } from './payments.ports';

/** The web app: no local notifications, so no reminder. */
export class NullPurchaseReminderNotifier implements PurchaseReminder {
  public remind(): Promise<void> {
    return Promise.resolve();
  }

  public cancel(): Promise<void> {
    return Promise.resolve();
  }
}
