/**
 * Horaires d'une mosquée lus sur sa page publique mawaqit.net (usage personnel).
 * L'API Mawaqit demande une autorisation (401) : on lit seulement ce que la page affiche à tout visiteur.
 * shortcut: dépend de la structure de la page (variable `confData`) ; si Mawaqit la change, on garde les horaires déjà enregistrés.
 */
import { Platform } from 'react-native';

/** Une ligne par jour : [fajr, lever du soleil, dhuhr, asr, maghrib, isha]. */
export type MawaqitCalendar = Record<string, string[]>[];

export interface MawaqitMosque {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  calendar: MawaqitCalendar;
}

const LANGS = new Set(['fr', 'en', 'ar', 'de', 'es', 'it', 'nl', 'tr', 'm', 'w']);

/** « https://mawaqit.net/fr/ma-mosquee?x=1 », « mawaqit.net/ma-mosquee » ou « ma-mosquee » → « ma-mosquee ». */
export function parseMosqueSlug(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (/^[a-z0-9-]+$/i.test(s)) return s.toLowerCase();
  const m = /mawaqit\.net\/([^?#]+)/i.exec(s);
  if (!m) return null;
  const parts = m[1].split('/').filter(Boolean);
  const slug = parts.find((p) => !LANGS.has(p.toLowerCase()));
  return slug && /^[a-z0-9-]+$/i.test(slug) ? slug.toLowerCase() : null;
}

const HHMM = /^\d{2}:\d{2}$/;

/** Extrait nom, position et calendrier annuel du HTML de la page. null si la page n'a pas la forme attendue. */
export function parseMosquePage(html: string, slug: string): MawaqitMosque | null {
  const m = /let confData = (\{.*?\});\s*\n/s.exec(html);
  if (!m) return null;
  let c: { name?: unknown; latitude?: unknown; longitude?: unknown; calendar?: unknown };
  try {
    c = JSON.parse(m[1]);
  } catch {
    return null;
  }
  const cal = c.calendar;
  const valid =
    Array.isArray(cal) &&
    cal.length === 12 &&
    cal.every(
      (month) =>
        month &&
        typeof month === 'object' &&
        Object.values(month).every((row) => Array.isArray(row) && row.length === 6 && row.every((t) => HHMM.test(String(t)))),
    );
  if (!valid || typeof c.name !== 'string') return null;
  return {
    slug,
    name: c.name.trim(),
    lat: Number(c.latitude) || 0,
    lng: Number(c.longitude) || 0,
    calendar: cal as MawaqitCalendar,
  };
}

export async function fetchMosque(slug: string): Promise<MawaqitMosque> {
  let res: Response;
  try {
    // Le navigateur refuse de lire mawaqit.net directement (CORS) : la web-app passe par notre serveur.
    res = await fetch(Platform.OS === 'web' ? `/api/mawaqit/${encodeURIComponent(slug)}` : `https://mawaqit.net/fr/${encodeURIComponent(slug)}`);
  } catch {
    throw new Error('Pas de connexion à Mawaqit. Vérifie ton Internet.');
  }
  if (res.status === 404) throw new Error('Mosquée introuvable sur Mawaqit. Vérifie le lien.');
  if (!res.ok) throw new Error(`Mawaqit ne répond pas (erreur ${res.status}). Réessaie plus tard.`);
  const mosque = parseMosquePage(await res.text(), slug);
  if (!mosque) throw new Error("L'app ne peut plus lire les horaires de Mawaqit. Tes horaires actuels ne changent pas. Sinon, choisis ta ville ou ta position.");
  return mosque;
}
