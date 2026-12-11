import type { Reminder } from './domain/reminders';
import type { ScheduleResult } from './notifications';

/**
 * Version web : l'iPhone ne sait pas programmer une alerte depuis une page web, donc on envoie la liste
 * des rappels au serveur (server/worker.ts), qui pousse chacun à son heure.
 */
const VAPID_PUBLIC = 'BE38k0Fx844BmNx7LwoKgPWKkcLAQ81PVqHcJLS6a3w7wLVt4z5pfKZqSJ322vC2Cw6DHp9QemQkXfPxtCXW4VY';

let last: Reminder[] = [];

// Sur iPhone, le push n'existe que dans l'app ajoutée à l'écran d'accueil.
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function subscription(): Promise<PushSubscriptionJSON> {
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(VAPID_PUBLIC.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  return sub.toJSON();
}

const post = (path: string, body: unknown) =>
  fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function scheduleReminders(list: Reminder[]): Promise<ScheduleResult> {
  last = list;
  try {
    if (!supported()) return 'install';
    if (Notification.permission === 'denied') return false;
    if (Notification.permission === 'default') return 'ask';
    const reminders = list.map((r) => ({ at: r.at.getTime(), title: r.title, body: r.body }));
    const res = await post('/api/sync', { sub: await subscription(), reminders });
    return res.ok ? list.length : null;
  } catch (e) {
    console.warn('Rappels non envoyés au serveur', e);
    return null;
  }
}

/** À appeler depuis un appui : Safari n'affiche la demande d'autorisation qu'à ce moment-là. */
export async function enableNotifications(): Promise<ScheduleResult> {
  if (!supported()) return 'install';
  if ((await Notification.requestPermission()) !== 'granted') return false;
  return scheduleReminders(last);
}

/** Notification d'essai envoyée tout de suite par le serveur : vérifie toute la chaîne. */
export async function testReminder(): Promise<boolean> {
  try {
    if (!supported() || Notification.permission !== 'granted') return false;
    return (await post('/api/test', { sub: await subscription() })).ok;
  } catch {
    return false;
  }
}
