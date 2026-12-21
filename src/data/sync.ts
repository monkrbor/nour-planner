import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { Done } from '../domain/done';
import type { MosqueSettings } from '../domain/prayerCalc';
import type { CalendarEvent } from '../domain/types';
import { parseImport } from './importEvents';

/**
 * Web : sauvegarde automatique sur le serveur et synchro entre appareils liés, sans compte.
 * Tous les appareils liés partagent la même clé aléatoire ; le lien qui la contient sert de mot de passe.
 */
export interface Synced {
  events: CalendarEvent[];
  done: Done;
  mosque: MosqueSettings;
}

const KEY = 'nour.sync.key';
const AT = 'nour.sync.at'; // date de la dernière modification connue (ici ou sur le serveur)
const PENDING = 'nour.sync.pending'; // modification locale pas encore envoyée
const MERGE = 'nour.sync.merge'; // appareil qui vient d'être lié : garder aussi ses événements

const web = Platform.OS === 'web';

export function syncKey(): string {
  let k = localStorage.getItem(KEY);
  if (!k) {
    k = crypto.randomUUID();
    localStorage.setItem(KEY, k);
  }
  return k;
}

/** Lien à ouvrir sur un autre appareil pour le lier à celui-ci. */
export const linkUrl = () => `${location.origin}/#lien=${syncKey()}`;

/** Efface la sauvegarde du serveur. */
export async function eraseSave() {
  if (!(await fetch(`/api/data/${syncKey()}`, { method: 'DELETE' })).ok) throw new Error('Effacement refusé');
}

/** Lie cet appareil au lien d'un autre (collé dans l'app). false si le texte n'est pas un lien Nour Planner. */
export function linkWith(text: string): boolean {
  const m = /#lien=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(text);
  if (!m) return false;
  localStorage.setItem(KEY, m[1]);
  localStorage.setItem(AT, '0');
  localStorage.setItem(MERGE, '1');
  return true;
}

// Lien ouvert dans le navigateur : adopte la clé, puis retire-la de l'adresse.
// (Sur iPhone, l'app de l'écran d'accueil a son propre stockage : là, il faut coller le lien dans l'app.)
if (web && typeof location !== 'undefined' && linkWith(location.hash)) history.replaceState(null, '', location.pathname);

/** Données relues du serveur, vérifiées comme une importation. */
export function parseSynced(text: string): (Synced & { at: number }) | null {
  try {
    const d = JSON.parse(text);
    const { events, mosque } = parseImport(text);
    const doneOk = d.done && typeof d.done === 'object' && Object.values(d.done).every((v) => Array.isArray(v) && v.every((x) => typeof x === 'string'));
    if (!Number.isFinite(d.at) || !doneOk || !mosque) return null;
    return { events, done: d.done, mosque, at: d.at };
  } catch {
    return null;
  }
}

const body = (d: Synced) => JSON.stringify({ events: d.events, done: d.done, mosque: d.mosque });

/** `data` null tant que rien n'est chargé. `apply` remplace les données locales par celles du serveur. */
export function useSync(data: Synced | null, apply: (d: Synced) => void) {
  const [ready, setReady] = useState(false);
  const known = useRef<string | null>(null); // dernier état envoyé ou reçu
  const current = useRef(data);
  current.current = data;
  const loaded = data !== null;

  async function send(d: Synced) {
    const at = Number(localStorage.getItem(AT));
    const res = await fetch(`/api/data/${syncKey()}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...d, at }) });
    if (res.ok) localStorage.removeItem(PENDING);
  }

  useEffect(() => {
    if (!web || !loaded) return;
    const check = async () => {
      try {
        const res = await fetch(`/api/data/${syncKey()}`, { cache: 'no-store' });
        const remote = res.ok ? parseSynced(await res.text()) : null;
        const local = current.current!;
        if (remote && remote.at > Number(localStorage.getItem(AT) ?? 0)) {
          const extra = localStorage.getItem(MERGE) ? local.events.filter((e) => !remote.events.some((r) => r.id === e.id)) : [];
          const next = { ...remote, events: [...remote.events, ...extra] };
          localStorage.setItem(AT, String(extra.length ? Date.now() : remote.at));
          known.current = body(next);
          apply(next);
          if (extra.length) {
            // Appareil lié : ses propres événements rejoignent les autres.
            localStorage.setItem(PENDING, '1');
            await send(next);
          }
        } else if (res.status === 404 || localStorage.getItem(PENDING)) {
          localStorage.setItem(PENDING, '1');
          known.current = body(local);
          if (!localStorage.getItem(AT) || localStorage.getItem(AT) === '0') localStorage.setItem(AT, String(Date.now()));
          await send(local);
        }
        localStorage.removeItem(MERGE);
      } catch {
        // Hors connexion : on réessaiera au prochain retour dans l'app.
      }
      setReady(true);
    };
    check();
    const onShow = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chaque modification locale part au serveur 1,5 s plus tard (plusieurs modifications rapprochées = un envoi).
  useEffect(() => {
    if (!web || !ready || !data) return;
    const b = body(data);
    if (b === known.current) return;
    known.current = b;
    localStorage.setItem(AT, String(Date.now()));
    localStorage.setItem(PENDING, '1');
    const t = setTimeout(() => send(current.current!).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [ready, data]); // eslint-disable-line react-hooks/exhaustive-deps
}
