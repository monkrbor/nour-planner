/**
 * Serveur gratuit Cloudflare : sert la web-app (dist/), garde les rappels de chaque appareil
 * et envoie chaque minute ceux qui tombent maintenant (Web Push). Lit aussi les pages Mawaqit pour la web-app (CORS).
 * shortcut: tous les appareils dans une seule clé KV, assez pour une famille ; passer à D1 au-delà de ~20 appareils.
 */
import { sendPush, type PushSub, type Vapid } from './webpush';

interface Env {
  SUBS: { get(k: string): Promise<string | null>; put(k: string, v: string): Promise<void> };
  ASSETS: { fetch(r: Request): Promise<Response> };
  VAPID_PUBLIC: string;
  VAPID_PRIVATE_JWK: string;
  VAPID_SUBJECT: string;
}

export interface ServerReminder {
  at: number; // ms epoch
  title: string;
  body: string;
}

interface Device {
  sub: PushSub;
  reminders: ServerReminder[];
  seen: number;
}

type Store = Record<string, Device>;

const MAX_DEVICES = 20;
const MAX_REMINDERS = 1000;
const PUSH_HOSTS = ['.push.apple.com', 'fcm.googleapis.com', '.push.services.mozilla.com', '.notify.windows.com'];

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/** Abonnement push valide et vers un vrai service push (jamais une adresse quelconque). */
export function cleanSub(v: unknown): PushSub | null {
  const s = v as PushSub | undefined;
  if (!s || !str(s.endpoint, 1000) || !str(s.keys?.p256dh, 200) || !str(s.keys?.auth, 100)) return null;
  let url: URL;
  try {
    url = new URL(s.endpoint);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (url.protocol !== 'https:' || !PUSH_HOSTS.some((h) => host === h.replace(/^\./, '') || host.endsWith(h))) return null;
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}

/** Rappels futurs valides, triés, au plus MAX_REMINDERS. */
export function cleanReminders(v: unknown, now: number): ServerReminder[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((r) => r && Number.isFinite(r.at) && r.at > now && str(r.title, 200) && typeof r.body === 'string' && r.body.length <= 300)
    .map((r) => ({ at: r.at, title: r.title, body: r.body }))
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_REMINDERS);
}

/** Rappels à envoyer pour la minute qui se termine à `t` : at dans ]t − 60 s, t]. */
export function due(reminders: ServerReminder[], t: number): ServerReminder[] {
  return reminders.filter((r) => r.at > t - 60_000 && r.at <= t);
}

/** Ajoute ou remplace un appareil ; au-delà de MAX_DEVICES, oublie celui vu le moins récemment. */
export function upsert(store: Store, sub: PushSub, reminders: ServerReminder[], now: number): Store {
  const next = { ...store, [sub.endpoint]: { sub, reminders, seen: now } };
  const keys = Object.keys(next).sort((a, b) => next[b].seen - next[a].seen);
  for (const k of keys.slice(MAX_DEVICES)) delete next[k];
  return next;
}

const load = async (env: Env): Promise<Store> => JSON.parse((await env.SUBS.get('devices')) ?? '{}');
const save = (env: Env, s: Store) => env.SUBS.put('devices', JSON.stringify(s));
const vapid = (env: Env): Vapid => ({ publicKey: env.VAPID_PUBLIC, privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK), subject: env.VAPID_SUBJECT });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function readJson(req: Request): Promise<any> {
  const text = await req.text();
  if (text.length > 300_000) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function api(req: Request, env: Env, path: string): Promise<Response> {
  const mq = /^\/api\/mawaqit\/([a-z0-9-]{1,120})$/.exec(path);
  if (mq && req.method === 'GET') {
    const res = await fetch(`https://mawaqit.net/fr/${mq[1]}`, { cf: { cacheTtl: 3600 } } as RequestInit);
    // En texte brut : la page de Mawaqit ne doit jamais s'exécuter sur notre domaine.
    return new Response(await res.text(), {
      status: res.status,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  if (req.method !== 'POST') return json(404, { error: 'not found' });
  const body = await readJson(req);
  const sub = cleanSub(body?.sub);
  if (!sub) return json(400, { error: 'abonnement invalide' });

  if (path === '/api/test') {
    const status = await sendPush(sub, JSON.stringify({ title: 'Nour Planner', body: 'Test de rappel : tout fonctionne.' }), vapid(env));
    return json(status < 300 ? 200 : 502, { status });
  }
  if (path === '/api/sync') {
    const now = Date.now();
    const reminders = cleanReminders(body?.reminders, now);
    if (!reminders) return json(400, { error: 'rappels invalides' });
    await save(env, upsert(await load(env), sub, reminders, now));
    return json(200, { count: reminders.length });
  }
  return json(404, { error: 'not found' });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/api/')) return api(req, env, path);
    return env.ASSETS.fetch(req);
  },

  async scheduled(event: { scheduledTime: number }, env: Env): Promise<void> {
    const store = await load(env);
    const v = vapid(env);
    let changed = false;
    for (const [key, d] of Object.entries(store)) {
      for (const r of due(d.reminders, event.scheduledTime)) {
        const status = await sendPush(d.sub, JSON.stringify({ title: r.title, body: r.body }), v).catch(() => 0);
        if (status === 404 || status === 410) {
          delete store[key]; // l'appareil s'est désabonné
          changed = true;
          break;
        }
      }
    }
    if (changed) await save(env, store);
  },
};
