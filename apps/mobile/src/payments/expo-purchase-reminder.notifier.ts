import type { Purchase } from '../spending/spending.model';
import type { SpendingPresenter } from '../spending/spending.ports';
import type { ExpoReminderNotificationsModule, PurchaseReminder } from './payments.ports';

export interface ExpoPurchaseReminderNotifierConfig {
  /** How long after the payment the reminder comes. */
  readonly afterSeconds: number;
}

/** A local notification through expo-notifications; nothing goes to a push server. */
export class ExpoPurchaseReminderNotifier implements PurchaseReminder {
  public constructor(
    private readonly notifications: ExpoReminderNotificationsModule,
    private readonly format: SpendingPresenter,
    private readonly config: ExpoPurchaseReminderNotifierConfig,
  ) {}

  public async remind(purchase: Purchase): Promise<void> {
    try {
      const { granted } = await this.notifications.requestPermissionsAsync();
      if (!granted) {
        return;
      }
      const where = purchase.merchant === null ? '' : ` hos ${purchase.merchant}`;
      await this.notifications.scheduleNotificationAsync({
        identifier: this.identifier(purchase.id),
        content: {
          title: 'Privat eller felles?',
          body: `${this.format.amount(purchase.amountNok)}${where}. Trykk for å velge.`,
          data: { kind: 'purchase', purchaseId: purchase.id },
        },
        trigger: { type: 'timeInterval', seconds: this.config.afterSeconds, repeats: false },
      });
    } catch {
      // A reminder is a nicety; the purchase is saved either way.
    }
  }

  public async cancel(purchaseId: string): Promise<void> {
    try {
      await this.notifications.cancelScheduledNotificationAsync(this.identifier(purchaseId));
    } catch {
      // Nothing scheduled, or already shown.
    }
  }

  private identifier(purchaseId: string): string {
    return `purchase-${purchaseId}`;
  }
}
