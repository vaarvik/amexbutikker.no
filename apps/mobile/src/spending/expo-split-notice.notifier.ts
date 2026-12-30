import type {
  ExpoSplitNotificationsModule,
  SpendingPresenter,
  SplitNotice,
  SplitNoticeNotifier,
} from './spending.ports';

/**
 * A local notification on this phone: "Johann delte et kjøp med deg", with this phone's part.
 * The amounts never leave the phone; they were unsealed here. A tap opens the purchase.
 */
export class ExpoSplitNoticeNotifier implements SplitNoticeNotifier {
  public constructor(
    private readonly notifications: ExpoSplitNotificationsModule,
    private readonly presenter: SpendingPresenter,
  ) {}

  public async notify(notice: SplitNotice): Promise<void> {
    const who = notice.byName === '' ? 'Noen' : notice.byName;
    const what = notice.merchant === null ? '' : `${notice.merchant}: `;
    try {
      await this.notifications.scheduleNotificationAsync({
        identifier: `split-${notice.purchaseId}`,
        content: {
          title: `${who} delte et kjøp med deg`,
          body: `${what}din del er ${this.presenter.amount(notice.myNok)} av ${this.presenter.amount(notice.totalNok)}.`,
          data: { kind: 'purchase', purchaseId: notice.purchaseId },
        },
        trigger: { type: 'timeInterval', seconds: 1, repeats: false },
      });
    } catch {
      // No permission or no notifications here: the purchase is in Bonus either way.
    }
  }
}
