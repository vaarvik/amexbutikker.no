import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useServices } from './services';

/**
 * Opens the payment screen for every payment the Shortcuts action saved while the app could
 * not open (plugins/payment-intent/PaymentInbox.swift): when the app becomes active, and when
 * the "Betalt" notification is tapped while it already is. Renders nothing.
 * Native only: the root layout leaves it out on the web.
 */
export function PaymentInboxRouter() {
  const { paymentInbox } = useServices();

  useEffect(() => {
    if (paymentInbox === null) {
      return;
    }
    const open = () => {
      paymentInbox
        .take()
        .then((payments) => {
          for (const params of payments) {
            router.push({ pathname: '/paid', params: { ...params } });
          }
        })
        .catch(() => undefined);
    };
    if (AppState.currentState === 'active') {
      open();
    }
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        open();
      }
    });
    const tapped = Notifications.addNotificationResponseReceivedListener((response) => {
      if (response.notification.request.content.data?.kind === 'payment') {
        open();
      }
    });
    return () => {
      state.remove();
      tapped.remove();
    };
  }, [paymentInbox]);

  return null;
}
