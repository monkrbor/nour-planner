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

/** Une occurrence pour le calendrier abonné de l'iPhone. */
export interface ServerOccurrence {
  id: string;
  start: number; // ms epoch
  end: number;
  title: string;
  reminders: number[]; // minutes avant le début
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
const TOKEN = /^[0-9a-f-]{36}$/;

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

/** Rappels futurs valides, triés, au plus MAX_REMINDERS. Un titre trop long est coupé, pas rejeté. */
export function cleanReminders(v: unknown, now: number): ServerReminder[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter((r) => r && Number.isFinite(r.at) && r.at > now && str(r.title, 100_000) && typeof r.body === 'string')
    .map((r) => ({ at: r.at, title: r.title.slice(0, 200), body: r.body.slice(0, 300) }))
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_REMINDERS);
}

/** Occurrences valides, sans celles finies depuis plus d'un jour. */
export function cleanOccurrences(v: unknown, now: number): ServerOccurrence[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .filter(
      (o) =>
        o && str(o.id, 200) && Number.isFinite(o.start) && Number.isFinite(o.end) && o.end >= o.start && o.end > now - 86_400_000 &&
        str(o.title, 100_000) && Array.isArray(o.reminders) && o.reminders.every((m: unknown) => Number.isInteger(m) && (m as number) >= 0),
    )
    .map((o) => ({ id: o.id, start: o.start, end: o.end, title: o.title.slice(0, 200), reminders: o.reminders.slice(0, 10) }))
    .slice(0, MAX_REMINDERS);
}

const icsDate = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n');

/** Coupe une ligne à 75 octets (règle du format iCalendar), sans couper un caractère accentué. */
function fold(line: string): string {
  const enc = new TextEncoder();
  let out = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > 75) {
      out += '\r\n ';
      bytes = 1;
    }
    out += ch;
    bytes += b;
  }
  return out;
}

/** Calendrier iCalendar (.ics) : l'iPhone s'y abonne et sonne lui-même, même sans internet. */
export function toIcs(list: ServerOccurrence[], now: number): string {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nour Planner//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Nour Planner',
    'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M',
  ];
  for (const o of list) {
    lines.push('BEGIN:VEVENT', `UID:${o.id}@nour-planner`, `DTSTAMP:${icsDate(now)}`, `DTSTART:${icsDate(o.start)}`, `DTEND:${icsDate(o.end)}`, `SUMMARY:${icsText(o.title)}`);
    for (const m of o.reminders) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(o.title)}`, m === 0 ? 'TRIGGER:PT0S' : `TRIGGER:-PT${m}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Rappels à envoyer pour la minute qui se termine à `t` : at dans ]t − 60 s, t]. */
export function due(reminders: ServerReminder[], t: number): ServerReminder[] {
  return reminders.filter((r) => r.at > t - 60_000 && r.at <= t);
}

/**
 * Ajoute, remplace ou retire (sub null) l'appareil `token`, et retire tout ancien doublon du même abonnement push.
 * Liste pleine : un nouvel appareil est refusé (null), pour qu'un inconnu ne puisse pas en chasser un existant.
 */
export function upsert(store: Store, token: string, sub: PushSub | null, reminders: ServerReminder[], now: number): Store | null {
  const next: Store = {};
  for (const [k, d] of Object.entries(store)) if (k !== token && d.sub.endpoint !== sub?.endpoint) next[k] = d;
  if (!sub) return next;
  if (Object.keys(next).length >= MAX_DEVICES) return null;
  next[token] = { sub, reminders, seen: now };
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
  const cal = /^\/api\/cal\/([0-9a-f-]{36})\.ics$/.exec(path);
  if (cal && req.method === 'GET') {
    const list = await env.SUBS.get(`cal:${cal[1]}`);
    if (!list) return new Response('Calendrier introuvable', { status: 404 });
    return new Response(toIcs(JSON.parse(list), Date.now()), {
      headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  const data = /^\/api\/data\/([0-9a-f-]{36})$/.exec(path);
  if (data) return saved(req, env, `data:${data[1]}`);
  if (req.method !== 'POST') return json(404, { error: 'not found' });
  const body = await readJson(req);
  const sub = cleanSub(body?.sub);

  if (path === '/api/test') {
    if (!sub) return json(400, { error: 'abonnement invalide' });
    const status = await sendPush(sub, JSON.stringify({ title: 'Nour Planner', body: 'Test de rappel : tout fonctionne.' }), vapid(env));
    return json(status < 300 ? 200 : 502, { status });
  }
  if (path === '/api/sync') {
    // Un appareil = un jeton aléatoire gardé dans l'app : sert aux notifications (si autorisées) et au calendrier abonné.
    const now = Date.now();
    const token = body?.token;
    const reminders = cleanReminders(body?.reminders, now);
    const occurrences = cleanOccurrences(body?.occurrences, now);
    if (typeof token !== 'string' || !TOKEN.test(token) || !reminders || !occurrences) return json(400, { error: 'données invalides' });
    const store = await load(env);
    const next = upsert(store, token, sub, reminders, now);
    if (!next) return json(429, { error: "trop d'appareils" });
    if (sub || Object.keys(next).length !== Object.keys(store).length) await save(env, next);
    await env.SUBS.put(`cal:${token}`, JSON.stringify(occurrences));
    return json(200, { count: reminders.length });
  }
  return json(404, { error: 'not found' });
}

/**
 * Sauvegarde d'un appareil ou d'un groupe d'appareils liés : la clé aléatoire fait office de mot de passe.
 * Le plus récent gagne (champ `at`) ; l'app vérifie elle-même ce qu'elle relit.
 * shortcut: deux appareils modifiés hors connexion en même temps : le dernier envoyé écrase l'autre ; fusionner par événement si ça gêne.
 */
async function saved(req: Request, env: Env, key: string): Promise<Response> {
  if (req.method === 'GET') {
    const v = await env.SUBS.get(key);
    return v ? new Response(v, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : json(404, { error: 'rien' });
  }
  if (req.method !== 'PUT') return json(404, { error: 'not found' });
  const text = await req.text();
  if (text.length > 1_000_000) return json(413, { error: 'trop gros' });
  let body: any;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: 'illisible' });
  }
  if (!Number.isFinite(body?.at) || !Array.isArray(body.events)) return json(400, { error: 'données invalides' });
  const old = await env.SUBS.get(key);
  const oldAt = old ? JSON.parse(old).at : 0;
  if (oldAt > body.at) return json(409, { at: oldAt });
  await env.SUBS.put(key, text);
  return json(200, { at: body.at });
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
