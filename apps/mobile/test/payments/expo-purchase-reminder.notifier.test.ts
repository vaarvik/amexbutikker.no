import { describe, expect, it } from 'vitest';
import { ExpoPurchaseReminderNotifier } from '../../src/payments/expo-purchase-reminder.notifier';
import { NullPurchaseReminderNotifier } from '../../src/payments/null-purchase-reminder.notifier';
import type { ExpoReminderNotificationsModule } from '../../src/payments/payments.ports';
import { NorwegianSpendingPresenter } from '../../src/spending/norwegian-spending.presenter';
import { purchase } from '../spending/spending-test.data';

class FakeNotifications implements ExpoReminderNotificationsModule {
  public readonly scheduled: Parameters<
    ExpoReminderNotificationsModule['scheduleNotificationAsync']
  >[0][] = [];
  public readonly cancelled: string[] = [];

  public constructor(
    private readonly granted = true,
    private readonly failing = false,
  ) {}

  public requestPermissionsAsync(): Promise<{ readonly granted: boolean }> {
    return Promise.resolve({ granted: this.granted });
  }

  public scheduleNotificationAsync(
    request: Parameters<ExpoReminderNotificationsModule['scheduleNotificationAsync']>[0],
  ): Promise<string> {
    if (this.failing) {
      return Promise.reject(new Error('no'));
    }
    this.scheduled.push(request);
    return Promise.resolve(request.identifier);
  }

  public cancelScheduledNotificationAsync(identifier: string): Promise<void> {
    if (this.failing) {
      return Promise.reject(new Error('no'));
    }
    this.cancelled.push(identifier);
    return Promise.resolve();
  }
}

const PURCHASE = { ...purchase('2026-11-07', 249, 'p1'), merchant: 'Kafé Åsen' };

function notifier(notifications: FakeNotifications) {
  return new ExpoPurchaseReminderNotifier(notifications, new NorwegianSpendingPresenter(), {
    afterSeconds: 300,
  });
}

describe('ExpoPurchaseReminderNotifier', () => {
  it('asks Privat or Felles five minutes later, opening the purchase', async () => {
    const notifications = new FakeNotifications();

    await notifier(notifications).remind(PURCHASE);

    expect(notifications.scheduled).toHaveLength(1);
    expect(notifications.scheduled[0]).toMatchObject({
      identifier: 'purchase-p1',
      content: {
        title: 'Privat eller felles?',
        data: { kind: 'purchase', purchaseId: 'p1' },
      },
      trigger: { type: 'timeInterval', seconds: 300, repeats: false },
    });
    expect(notifications.scheduled[0]?.content.body).toContain('hos Kafé Åsen');
  });

  it('leaves out the place when there is none', async () => {
    const notifications = new FakeNotifications();

    await notifier(notifications).remind({ ...PURCHASE, merchant: null });

    expect(notifications.scheduled[0]?.content.body).not.toContain('hos');
  });

  it('schedules nothing without permission', async () => {
    const notifications = new FakeNotifications(false);

    await notifier(notifications).remind(PURCHASE);

    expect(notifications.scheduled).toEqual([]);
  });

  it('cancels the reminder of a purchase', async () => {
    const notifications = new FakeNotifications();

    await notifier(notifications).cancel('p1');

    expect(notifications.cancelled).toEqual(['purchase-p1']);
  });

  it('never throws', async () => {
    const notifications = new FakeNotifications(true, true);

    await expect(notifier(notifications).remind(PURCHASE)).resolves.toBeUndefined();
    await expect(notifier(notifications).cancel('p1')).resolves.toBeUndefined();
  });
});

describe('NullPurchaseReminderNotifier', () => {
  it('does nothing', async () => {
    const reminder = new NullPurchaseReminderNotifier();

    await expect(reminder.remind()).resolves.toBeUndefined();
    await expect(reminder.cancel()).resolves.toBeUndefined();
  });
});
