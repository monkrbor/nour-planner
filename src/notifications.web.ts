import { useEffect, useState } from 'react';

import type { Reminder, UpcomingOccurrence } from './domain/reminders';
import type { ScheduleResult } from './notifications';

/**
 * Version web : l'iPhone ne sait pas programmer une alerte depuis une page web, donc on envoie la liste
 * des rappels au serveur (server/worker.ts), qui pousse chacun à son heure.
 */
const VAPID_PUBLIC = 'BE38k0Fx844BmNx7LwoKgPWKkcLAQ81PVqHcJLS6a3w7wLVt4z5pfKZqSJ322vC2Cw6DHp9QemQkXfPxtCXW4VY';

let last: Reminder[] = [];
let lastOcc: UpcomingOccurrence[] = [];
let queue: Promise<ScheduleResult> = Promise.resolve(null);

/** Jeton aléatoire de cet appareil : il désigne son calendrier sur le serveur, comme un mot de passe dans l'adresse. */
function token(): string {
  let t = localStorage.getItem('nour.device.token');
  if (!t) {
    t = crypto.randomUUID();
    localStorage.setItem('nour.device.token', t);
  }
  return t;
}

/** Ouvre l'abonnement du Calendrier de l'iPhone à ce calendrier (alertes gérées par l'iPhone, sans internet). */
export function addToCalendar() {
  window.location.href = `webcal://${location.host}/api/cal/${token()}.ics`;
}

// Sur iPhone, le push n'existe que dans l'app ajoutée à l'écran d'accueil.
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPhone dans Safari : sans l'ajout à l'écran d'accueil, pas de rappels (et les données de Safari n'y sont pas reprises). */
export const needsInstall = () => !supported() && (navigator as { standalone?: boolean }).standalone === false;

/** Appareil de l'utilisateur, pour lui montrer les bonnes étapes (un iPad se présente comme un Mac tactile). */
export const device: 'iphone' | 'android' | 'ordinateur' =
  /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iphone'
  : /Android/.test(navigator.userAgent) ? 'android' : 'ordinateur';

/** Ouvre le guide en images (public/aide.html), à la partie demandée. */
export const openGuide = (part = '') => {
  window.location.href = `/aide${part && `#${part}`}`;
};

/** Android et ordinateur : le bouton d'installation du navigateur, gardé par index.html. null s'il n'est pas disponible. */
export function useInstall(): (() => void) | null {
  const w = window as { nourInstall?: { prompt: () => void } | null };
  const [, refresh] = useState(0);
  useEffect(() => {
    const on = () => refresh((n) => n + 1);
    window.addEventListener('nour-install', on);
    return () => window.removeEventListener('nour-install', on);
  }, []);
  if (!w.nourInstall) return null;
  return () => {
    w.nourInstall?.prompt();
    w.nourInstall = null; // le navigateur n'accepte qu'un seul appel
    refresh((n) => n + 1);
  };
}

/** Efface du serveur ce que cet appareil y a mis (rappels, calendrier), puis coupe ses notifications. */
export async function forgetDevice() {
  const res = await fetch(`/api/device/${token()}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Effacement refusé');
  if (supported()) await (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())?.unsubscribe();
}

async function subscription(): Promise<PushSubscriptionJSON> {
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(VAPID_PUBLIC.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
  return sub.toJSON();
}

const post = (path: string, body: unknown) =>
  fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Envoie au serveur les rappels (si les notifications sont autorisées) et les occurrences pour le calendrier. */
export function scheduleReminders(list: Reminder[], occurrences: UpcomingOccurrence[] = []): Promise<ScheduleResult> {
  last = list;
  lastOcc = occurrences;
  // En file : deux envois rapprochés ne doivent pas arriver dans le désordre.
  queue = queue.then(async () => {
    let state: ScheduleResult = 'install';
    let sub: PushSubscriptionJSON | undefined;
    if (supported()) {
      state = Notification.permission === 'granted' ? list.length : Notification.permission === 'denied' ? false : 'ask';
      if (state === list.length) {
        // Navigateur qui bloque les envois (Brave par défaut) : le calendrier doit quand même partir.
        sub = await subscription().catch(() => undefined);
        if (!sub) state = false;
      }
    }
    const res = await post('/api/sync', {
      token: token(),
      sub,
      reminders: sub ? list.map((r) => ({ at: r.at.getTime(), title: r.title, body: r.body })) : [],
      occurrences: occurrences.map((o) => ({ id: o.id, start: o.start.getTime(), end: o.end.getTime(), title: o.title, reminders: o.reminders })),
    });
    return res.ok || typeof state !== 'number' ? state : null;
  }).catch((e) => {
    console.warn('Rappels non envoyés au serveur', e);
    return null;
  });
  return queue;
}

/** À appeler depuis un appui : Safari n'affiche la demande d'autorisation qu'à ce moment-là. */
export async function enableNotifications(): Promise<ScheduleResult> {
  if (!supported()) return 'install';
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') return answer === 'denied' ? false : 'ask'; // fenêtre fermée sans répondre : on pourra redemander
  return scheduleReminders(last, lastOcc);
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
