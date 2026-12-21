/**
 * Serveur gratuit Cloudflare : sert la web-app (dist/), garde les rappels de chaque appareil
 * et envoie chaque minute ceux qui tombent maintenant (Web Push). Lit aussi les pages Mawaqit pour la web-app (CORS).
 * Données dans D1 (offre gratuite : 100 000 lignes écrites par jour), tables dans server/migrations/.
 */
import { sendPush, type PushSub, type Vapid } from './webpush';

interface Statement {
  bind(...v: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

interface Env {
  DB: { prepare(sql: string): Statement; batch(list: Statement[]): Promise<unknown> };
  LIMIT: { limit(o: { key: string }): Promise<{ success: boolean }> };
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

export interface DueRow {
  token: string;
  sub: string;
  reminders: string;
  next_at: number;
}

// Offre gratuite : 50 requêtes sortantes par exécution.
// shortcut: 45 rappels par minute, le reste part la minute suivante ; passer à Queues ou à l'offre payante si le retard se voit.
const MAX_PUSH = 45;
const LATE_MS = 15 * 60_000; // un rappel plus en retard que ça n'est plus utile
const KEEP_MS = 90 * 86_400_000; // appareil jamais rouvert : ses rappels (30 jours) sont finis depuis longtemps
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

/** Rappels à envoyer maintenant, appareil par appareil, sans dépasser la limite d'envois. `next` : prochain rappel, ou null. */
export function planPushes(rows: DueRow[], t: number, max = MAX_PUSH) {
  const out: { token: string; sub: PushSub; send: ServerReminder[]; next: number | null }[] = [];
  let count = 0;
  for (const row of rows) {
    const list: ServerReminder[] = JSON.parse(row.reminders);
    const send = list.filter((r) => r.at >= row.next_at && r.at <= t && r.at > t - LATE_MS).slice(0, max);
    if (count + send.length > max) break;
    count += send.length;
    out.push({ token: row.token, sub: JSON.parse(row.sub), send, next: list.find((r) => r.at > t)?.at ?? null });
  }
  return out;
}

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
    const row = await env.DB.prepare('SELECT occurrences FROM devices WHERE token = ?').bind(cal[1]).first<{ occurrences: string }>();
    if (!row) return new Response('Calendrier introuvable', { status: 404 });
    return new Response(toIcs(JSON.parse(row.occurrences), Date.now()), {
      headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  const device = /^\/api\/device\/([0-9a-f-]{36})$/.exec(path);
  if (device && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM devices WHERE token = ?').bind(device[1]).run();
    return json(200, {});
  }
  const data = /^\/api\/data\/([0-9a-f-]{36})$/.exec(path);
  if (data) return saved(req, env, data[1]);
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
    await env.DB.batch([
      // Même abonnement push sous un ancien jeton : il ne doit pas recevoir les rappels en double.
      env.DB.prepare('UPDATE devices SET sub = NULL, endpoint = NULL, next_at = NULL WHERE endpoint = ? AND token <> ?').bind(sub?.endpoint ?? null, token),
      env.DB.prepare('INSERT OR REPLACE INTO devices (token, sub, endpoint, reminders, next_at, occurrences, seen) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(
        token, sub && JSON.stringify(sub), sub?.endpoint ?? null, JSON.stringify(sub ? reminders : []), (sub && reminders[0]?.at) ?? null, JSON.stringify(occurrences), now,
      ),
    ]);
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
    const v = await env.DB.prepare('SELECT body FROM saves WHERE key = ?').bind(key).first<{ body: string }>();
    return v ? new Response(v.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : json(404, { error: 'rien' });
  }
  if (req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM saves WHERE key = ?').bind(key).run();
    return json(200, {});
  }
  if (req.method !== 'PUT') return json(404, { error: 'not found' });
  const text = await req.text();
  if (text.length > 500_000) return json(413, { error: 'trop gros' });
  let body: any;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: 'illisible' });
  }
  if (!Number.isFinite(body?.at) || !Array.isArray(body.events)) return json(400, { error: 'données invalides' });
  const written = await env.DB.prepare(
    'INSERT INTO saves (key, body, at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET body = excluded.body, at = excluded.at WHERE excluded.at >= saves.at RETURNING at',
  ).bind(key, text, body.at).first();
  if (!written) return json(409, { error: 'version plus récente sur le serveur' });
  return json(200, { at: body.at });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/api/')) {
      const { success } = await env.LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? '' });
      return success ? api(req, env, path) : json(429, { error: 'trop de demandes' });
    }
    return env.ASSETS.fetch(req);
  },

  async scheduled(event: { scheduledTime: number }, env: Env): Promise<void> {
    const t = event.scheduledTime;
    // Cloudflare réveille le serveur à n'importe quelle seconde de la minute : on prend aussi les rappels de la minute qui suit et on attend leur heure.
    const end = t + 60_000;
    if (t % 86_400_000 < 60_000) await env.DB.prepare('DELETE FROM devices WHERE seen < ?').bind(t - KEEP_MS).run();
    const { results } = await env.DB.prepare(
      'SELECT token, sub, reminders, next_at FROM devices WHERE next_at <= ? AND sub IS NOT NULL ORDER BY next_at LIMIT ?',
    ).bind(end, MAX_PUSH).all<DueRow>();
    const plan = planPushes(results, end);
    if (!plan.length) return;
    // Noté avant l'envoi, en une requête : si l'exécution est coupée, personne ne reçoit le même rappel en boucle.
    await env.DB.prepare(
      "UPDATE devices SET next_at = j.value ->> 'next' FROM json_each(?) AS j WHERE devices.token = j.value ->> 'token'",
    ).bind(JSON.stringify(plan.map(({ token, next }) => ({ token, next })))).run();
    const v = vapid(env);
    const gone = new Set<string>();
    await Promise.all(
      plan.flatMap((d) =>
        d.send.map(async (r) => {
          await new Promise((ok) => setTimeout(ok, r.at - Date.now()));
          // `tag` : si l'app renvoie ses rappels pendant l'attente, le second envoi remplace le premier au lieu de s'ajouter.
          const status = await sendPush(d.sub, JSON.stringify({ title: r.title, body: r.body, tag: `${r.at} ${r.title}` }), v).catch(() => 0);
          if (status === 404 || status === 410) gone.add(d.token); // l'appareil s'est désabonné
        }),
      ),
    );
    if (gone.size)
      await env.DB.prepare('UPDATE devices SET sub = NULL, endpoint = NULL, next_at = NULL WHERE token IN (SELECT value FROM json_each(?))').bind(JSON.stringify([...gone])).run();
  },
};
