import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Reminder, UpcomingOccurrence } from './domain/reminders';

// Afficher et sonner aussi quand l'app est ouverte.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Nombre programmé, false = refusé, null = erreur ; sur le web : 'ask' = à activer d'un appui, 'install' = ajouter à l'écran d'accueil. */
export type ScheduleResult = number | false | null | 'ask' | 'install';

export const needsInstall = () => false;
export const forgetDevice = async () => {};
export const device = 'iphone' as 'iphone' | 'android' | 'ordinateur';
export const openGuide = (_part?: string) => {};
export const useInstall = (): (() => void) | null => null;

const CHANNEL = 'rappels';
let queue: Promise<ScheduleResult> = Promise.resolve(null);

/** Demande l'autorisation (une seule fois à l'écran) et prépare le canal Android. */
async function ready(): Promise<boolean> {
  const { granted } = await Notifications.requestPermissionsAsync();
  if (granted && Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Rappels',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
    });
  }
  return granted;
}

/**
 * Remplace tous les rappels programmés par `list`.
 * Renvoie le nombre programmé, false si l'utilisateur a refusé les notifications, null sur le web ou en cas d'erreur.
 * shortcut: son système par défaut, pas d'adhan ni de sonnerie en mode silencieux ; il faut un build natif (voir ARCHITECTURE §4).
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function scheduleReminders(list: Reminder[], _occurrences?: UpcomingOccurrence[]): Promise<ScheduleResult> {
  // En file : deux reprogrammations rapprochées ne doivent pas se mélanger.
  queue = queue.then(async () => {
    if (Platform.OS === 'web') return null;
    if (!(await ready())) return false;
    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const r of list) {
      await Notifications.scheduleNotificationAsync({
        identifier: r.id,
        content: { title: r.title, body: r.body, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
    return list.length;
  }).catch((e) => {
    console.warn('Rappels non programmés', e);
    return null;
  });
  return queue;
}

/** Web seulement (voir notifications.web.ts) : l'app native programme déjà ses rappels sur le téléphone. */
export const addToCalendar = () => {};

/** Web seulement (voir notifications.web.ts) : sur téléphone l'autorisation est demandée au premier rappel. */
export async function enableNotifications(): Promise<ScheduleResult> {
  return null;
}

/** Notification d'essai dans 10 secondes, pour vérifier autorisation et son. */
export async function testReminder(): Promise<boolean> {
  if (Platform.OS === 'web' || !(await ready())) return false;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Nour Planner', body: 'Test de rappel : tout fonctionne.', sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 10, channelId: CHANNEL },
  });
  return true;
}
