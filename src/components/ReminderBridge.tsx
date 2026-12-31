import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useAppLocked } from './AppLockGate';
import { useToast } from './Toast';
import { handleReminderResponse, setupNotifications, syncReminders } from '../data/notifications';
import { refreshRatesIfDue } from '../data/fxRates';
import { useStore } from '../state/store';

// Keeps the pending reminders in step with the planned items, and runs the Pay and Skip buttons of a reminder.
// Renders nothing.
export function ReminderBridge() {
  const { snap, settings, refresh } = useStore();
  const locked = useAppLocked();
  const toast = useToast();
  const last = Notifications.useLastNotificationResponse();

  useEffect(() => {
    void setupNotifications().catch(() => {});
  }, []);

  // Re-plan when the items or the settings change, and when the app comes back (the day may have rolled over).
  useEffect(() => {
    const run = () => {
      void syncReminders(snap.planned, settings.remindersEnabled, settings.reminderDays).catch(() => {});
      // Exchange rates: cheap cache check, fetches only when older than 6 hours.
      void refreshRatesIfDue(false).catch(() => {});
    };
    run();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') run();
    });
    return () => sub.remove();
  }, [snap.planned, settings.remindersEnabled, settings.reminderDays]);

  // A button tap waits until the app is unlocked, then runs once.
  useEffect(() => {
    if (!last || locked) return;
    handleReminderResponse(last)
      .then(async (what) => {
        if (!what) return;
        await refresh();
        toast.show(what === 'paid' ? 'Payment recorded.' : 'Skipped.', 'neutral');
      })
      .catch((e) => toast.show(e instanceof Error ? e.message : 'Could not update the reminder.', 'error'));
  }, [last, locked, refresh, toast]);

  return null;
}
