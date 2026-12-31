import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { todayIso } from '../domain/dates';
import { postDateFor } from '../domain/planned';
import { planReminders } from '../domain/reminders';
import type { PlannedItem } from '../domain/types';
import { getSettings, loadSnapshot, postPlanned, skipPlanned } from './repository';

// Local reminders for planned items. Nothing leaves the device. The when and what of each reminder comes from
// src/domain/reminders.ts; this file only talks to the system.

const CHANNEL_ID = 'planned-reminders';
const CATEGORY_ID = 'plannedreminder'; // no ':' or '-' in category ids
const CATEGORY_OPEN_ID = 'plannedreminderopen'; // no buttons: foreign-currency bills open the app instead
export const ACTION_PAY = 'pay';
export const ACTION_SKIP = 'skip';

let ready = false;

// Android channel, the Pay and Skip buttons, and how a reminder shows while the app is open. Safe to call again.
export async function setupNotifications(): Promise<void> {
  if (ready) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Planned payment reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await Notifications.setNotificationCategoryAsync(CATEGORY_ID, [
    { identifier: ACTION_PAY, buttonTitle: 'Pay', options: { opensAppToForeground: true } },
    { identifier: ACTION_SKIP, buttonTitle: 'Skip', options: { opensAppToForeground: true } },
  ]);
  await Notifications.setNotificationCategoryAsync(CATEGORY_OPEN_ID, []);
  ready = true;
}

export async function reminderPermissionGranted(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

// Asks the system for permission once. Returns whether reminders can be shown. If the owner refused earlier, the
// system will not ask again, and the caller should point them to the phone's settings.
export async function requestReminderPermission(): Promise<boolean> {
  await setupNotifications();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

// Replaces every pending reminder with the current plan. With reminders off, or no permission, none are left.
export async function syncReminders(items: PlannedItem[], enabled: boolean, daysBefore: number): Promise<number> {
  await setupNotifications();
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!(await reminderPermissionGranted())) return 0;
  const now = new Date();
  const plans = planReminders(items, {
    enabled,
    daysBefore,
    today: todayIso(),
    nowMinutes: now.getHours() * 60 + now.getMinutes(),
  });
  if (plans.length === 0) return 0;
  const byId = new Map(items.map((i) => [i.id, i]));
  const accountCurrency = new Map((await loadSnapshot()).accounts.map((a) => [a.id, a.currency]));
  for (const p of plans) {
    const bill = byId.get(p.plannedId);
    const foreign = !bill || accountCurrency.get(bill.accountId) !== bill.currency;
    const [y, m, d] = p.fireOn.split('-').map(Number);
    await Notifications.scheduleNotificationAsync({
      identifier: `planned_${p.plannedId}`,
      content: { title: p.title, body: p.body, data: { plannedId: p.plannedId }, categoryIdentifier: foreign ? CATEGORY_OPEN_ID : CATEGORY_ID },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(y, m - 1, d, p.hour, 0, 0), channelId: CHANNEL_ID },
    });
  }
  return plans.length;
}

const handled = new Set<string>();

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// Runs the Pay or Skip button of a reminder through the same functions the Plan screen uses. Each tap runs once.
// Returns what happened, or null when the tap was not a button, was already handled, or the item is no longer open.
export async function handleReminderResponse(response: Notifications.NotificationResponse): Promise<'paid' | 'skipped' | null> {
  const action = response.actionIdentifier;
  if (action !== ACTION_PAY && action !== ACTION_SKIP) return null;
  const key = `${response.notification.request.identifier}:${action}:${response.notification.date}`;
  if (handled.has(key)) return null;
  handled.add(key);
  const plannedId = (response.notification.request.content.data as { plannedId?: string } | null)?.plannedId;
  if (!plannedId) return null;
  const item = (await loadSnapshot()).planned.find((p) => p.id === plannedId);
  if (!item || item.status !== 'planned') return null;
  if (action === ACTION_SKIP) {
    await skipPlanned(plannedId);
    return 'skipped';
  }
  const settings = await getSettings();
  const acc = (await loadSnapshot()).accounts.find((a) => a.id === item.accountId);
  if (!acc || acc.currency !== item.currency) return null; // foreign bills are posted in the app, with the rate shown
  await postPlanned(plannedId, postDateFor(item, settings.postOn, todayIso()), hhmm(new Date()));
  return 'paid';
}
