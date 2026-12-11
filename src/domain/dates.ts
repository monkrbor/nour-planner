import type { HHmm, ISODate } from './types';

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parse YYYY-MM-DD en date locale à midi (évite les pièges du changement d'heure). */
export function parseISODate(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Même jour n mois plus tard, ramené au dernier jour si besoin (31 janv. + 1 → 28 févr.). */
export function addMonths(s: ISODate, n: number): ISODate {
  const d = parseISODate(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return toISODate(d);
}

/** Lundi de la semaine. */
export function startOfWeek(s: ISODate): ISODate {
  return addDays(s, -((parseISODate(s).getDay() + 6) % 7));
}

export function hhmmToMin(t: HHmm): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function minToHHmm(min: number): HHmm {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** « samedi 6 décembre 2026 » */
export function formatLongDate(s: ISODate): string {
  const d = parseISODate(s);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Lecture d'écran : « 14 h 32 » */
export function spokenTime(min: number): string {
  const t = minToHHmm(min);
  const [h, m] = t.split(':');
  return m === '00' ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

/** « 1 h 12 », « 25 min » */
export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${pad(m)}`;
}

/** « lun 7 déc » */
export function formatShortDate(s: ISODate): string {
  const d = parseISODate(s);
  const months = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  return `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${months[d.getMonth()]}`;
}

/** Heure tapée à la main (« 18:30 », « 9h05 », « 18h ») → « HH:mm », ou null si invalide. */
export function normalizeHHmm(input: string): HHmm | null {
  const m = /^\s*(\d{1,2})\s*[:hH.]?\s*(\d{2})?\s*$/.exec(input);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : null;
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
