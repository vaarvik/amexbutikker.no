import type { ExpoReminderNotificationsModule, PaymentInbox } from './payments/payments.ports';
import type { DevicePlatform } from '@amexbutikker/contracts';
import { BrowserPasskeyClient } from './access/browser-passkey.client';
import type { PasskeyPrompt } from './access/access.ports';
import type { PlatformAdapters } from './composition-root';
import type { AppAttestModule } from './devices/devices.ports';
import { BrowserLocationProvider } from './location/browser-location.provider';
import type { LocationProvider } from './location/location.ports';
import { LocalStorageKeyValueStorage } from './shared/local-storage-key-value.storage';
import type { KeyValueStorage, RandomBytesModule } from './shared/shared.ports';
import type { RegionMonitor, VisitNotifier } from './visits/visits.ports';
import { NullNearbyWidgetWriter } from './widgets/null-nearby-widget.writer';
import type { NearbyWidgetWriter } from './widgets/widgets.ports';

/** The browser: localStorage for the device token, browser geolocation. */
export class CurrentPlatform implements PlatformAdapters {
  public readonly platform: DevicePlatform = 'web';
  public readonly tokenStorage: KeyValueStorage = new LocalStorageKeyValueStorage(
    typeof localStorage === 'undefined' ? undefined : localStorage,
  );
  public readonly location: LocationProvider = new BrowserLocationProvider(
    typeof navigator === 'undefined' ? undefined : navigator.geolocation,
    { maxAgeMs: 5 * 60_000, timeoutMs: 10_000 },
  );
  public readonly regionMonitor: RegionMonitor | null = null;
  public readonly visitNotifier: VisitNotifier | null = null;
  public readonly reminderNotifications: ExpoReminderNotificationsModule | null = null;
  public readonly paymentInbox: PaymentInbox | null = null;
  public readonly widgetWriter: NearbyWidgetWriter = new NullNearbyWidgetWriter();
  /** Browsers attest with Turnstile instead (ui/turnstile-gate.web.tsx). */
  public readonly appAttest: AppAttestModule | null = null;
  public readonly passkeys: PasskeyPrompt | null = new BrowserPasskeyClient();
  public readonly randomBytes: RandomBytesModule = {
    getRandomBytes: (count) => crypto.getRandomValues(new Uint8Array(count)),
  };
  /** Native-only features are hidden on the web, not stubbed. */
  public readonly native = false;
}
