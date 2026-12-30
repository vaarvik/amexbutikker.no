import { describe, expect, it } from 'vitest';
import { ExpoSplitNoticeNotifier } from '../../src/spending/expo-split-notice.notifier';
import { NorwegianSpendingPresenter } from '../../src/spending/norwegian-spending.presenter';
import { NullSplitNoticeNotifier } from '../../src/spending/null-split-notice.notifier';
import type { ExpoSplitNotificationsModule } from '../../src/spending/spending.ports';

type Request = Parameters<ExpoSplitNotificationsModule['scheduleNotificationAsync']>[0];

class FakeNotifications implements ExpoSplitNotificationsModule {
  public readonly scheduled: Request[] = [];

  public constructor(private readonly failing = false) {}

  public scheduleNotificationAsync(request: Request): Promise<string> {
    if (this.failing) {
      return Promise.reject(new Error('no'));
    }
    this.scheduled.push(request);
    return Promise.resolve(request.identifier);
  }
}

const NOTICE = {
  purchaseId: 'p1',
  byName: 'Johann',
  merchant: 'Kiwi',
  myNok: 150,
  totalNok: 400,
};

describe('ExpoSplitNoticeNotifier', () => {
  it('says who split what, with this phone’s part, and opens the purchase', async () => {
    const notifications = new FakeNotifications();

    await new ExpoSplitNoticeNotifier(notifications, new NorwegianSpendingPresenter()).notify(
      NOTICE,
    );

    expect(notifications.scheduled).toHaveLength(1);
    expect(notifications.scheduled[0]).toMatchObject({
      identifier: 'split-p1',
      content: {
        title: 'Johann delte et kjøp med deg',
        data: { kind: 'purchase', purchaseId: 'p1' },
      },
      trigger: { type: 'timeInterval', repeats: false },
    });
    expect(notifications.scheduled[0]?.content.body).toMatch(
      /^Kiwi: din del er 150\s?kr av 400\s?kr\.$/u,
    );
  });

  it('names nobody and no place when it does not know them', async () => {
    const notifications = new FakeNotifications();

    await new ExpoSplitNoticeNotifier(notifications, new NorwegianSpendingPresenter()).notify({
      ...NOTICE,
      byName: '',
      merchant: null,
    });

    expect(notifications.scheduled[0]?.content.title).toBe('Noen delte et kjøp med deg');
    expect(notifications.scheduled[0]?.content.body).toMatch(/^din del er/u);
  });

  it('never throws', async () => {
    await expect(
      new ExpoSplitNoticeNotifier(
        new FakeNotifications(true),
        new NorwegianSpendingPresenter(),
      ).notify(NOTICE),
    ).resolves.toBeUndefined();
    await expect(new NullSplitNoticeNotifier().notify()).resolves.toBeUndefined();
  });
});
