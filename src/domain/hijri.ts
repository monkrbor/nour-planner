import { addDays, parseISODate } from './dates';
import { occurrenceOn } from './recurrence';
import type { CalendarEvent, ISODate } from './types';

// Calendrier Umm al-Qura du système (Safari, Chrome). null si l'appareil ne le connaît pas.
function make(opts: Intl.DateTimeFormatOptions) {
  try {
    const f = new Intl.DateTimeFormat('fr-FR-u-ca-islamic-umalqura', opts);
    return f.resolvedOptions().calendar === 'islamic-umalqura' ? f : null;
  } catch {
    return null;
  }
}
const num = make({ day: 'numeric', month: 'numeric', year: 'numeric' });


/** Jour, mois (1 … 12 ; 9 = Ramadan) et année hégiriens, ou null. */
export function hijriDay(date: ISODate): { day: number; month: number; year: number } | null {
  const parts = num?.formatToParts(parseISODate(date));
  const n = (type: string) => Number(parts?.find((p) => p.type === type)?.value);
  return parts ? { day: n('day'), month: n('month'), year: n('year') } : null;
}

/** Jours du mois hégirien qui contient `date`, ou d'un mois avant ou après (`offset`). */
export function hijriMonthDays(date: ISODate, offset = 0): ISODate[] {
  let first = addDays(date, 1 - hijriDay(date)!.day);
  for (let i = 0; i < Math.abs(offset); i++) {
    const other = offset > 0 ? addDays(first, 30) : addDays(first, -1);
    first = addDays(other, 1 - hijriDay(other)!.day);
  }
  const days = [first];
  while (hijriDay(addDays(days[days.length - 1], 1))!.day !== 1) days.push(addDays(days[days.length - 1], 1));
  return days;
}

export const hijriMonth = (date: ISODate): number | null => hijriDay(date)?.month ?? null;

// Noms écrits par l'app : le Chrome d'Android calcule bien le calendrier, mais affiche les mois grégoriens (« juillet 1448 av. J.-C. »).
const MONTHS = ['mouharram', 'safar', 'rabia al-awal', 'rabia ath-thani', 'joumada al-oula', 'joumada ath-thania', 'rajab', 'chaabane', 'ramadan', 'chawwal', "dhou al-qi'da", 'dhou al-hijja'];

/** « 12 rajab 1448 », ou null. */
export function hijriLabel(date: ISODate): string | null {
  const h = hijriDay(date);
  return h && `${h.day} ${MONTHS[h.month - 1]} ${h.year}`;
}

/** Jours de Ramadan des `days` prochains jours (calcul Umm al-Qura : peut différer d'un jour de l'annonce locale). */
export function ramadanDates(from: ISODate, days = 5 * 366): ISODate[] {
  const out: ISODate[] = [];
  for (let i = 0; i < days; i++) if (hijriMonth(addDays(from, i)) === 9) out.push(addDays(from, i));
  return out;
}

/** Suhour et iftar d'une liste de jours de jeûne. */
const fastDay = ([suhour, iftar]: [string, string], label: string, dates: ISODate[]): CalendarEvent[] => [
  // Se termine 10 min avant le Fajr ; le rappel sonne 40 min avant.
  { id: suhour, title: `Suhour${label}`, color: 'violet', startDate: dates[0], timing: { type: 'prayer', prayer: 'fajr', position: 'before', offsetMin: 10 }, durationMin: 30, recurrence: { kind: 'dates', dates }, reminders: [0] },
  // Se termine à l'adhan du Maghreb ; le rappel sonne 10 min avant.
  { id: iftar, title: `Iftar${label}`, color: 'orange', startDate: dates[0], timing: { type: 'prayer', prayer: 'maghrib', position: 'before', offsetMin: 0 }, durationMin: 10, recurrence: { kind: 'dates', dates }, reminders: [0] },
];

export const ISLAMIC_IDS = ['suhour', 'iftar', 'jumua'];

/** Suhour et Iftar pendant le Ramadan, Jumu'a le vendredi : des événements normaux, modifiables et supprimables. */
export function islamicEvents(today: ISODate): CalendarEvent[] {
  const dates = ramadanDates(today);
  const ramadan = dates.length ? fastDay(['suhour', 'iftar'], '', dates) : [];
  return [
    ...ramadan,
    { id: 'jumua', title: "Jumu'a", color: 'vert', startDate: today, timing: { type: 'prayer', prayer: 'dhuhr', position: 'before', offsetMin: 0 }, durationMin: 30, recurrence: { kind: 'weekly', weekdays: [5] }, reminders: [0] },
  ];
}

/** Jeûnes surérogatoires, du plus particulier au plus courant : un jour qui compte pour deux n'apparaît que dans le premier choisi. */
export const FASTS: { id: string; label: string; on: (day: number, month: number, weekday: number) => boolean }[] = [
  { id: 'arafat', label: 'Arafat', on: (d, m) => m === 12 && d === 9 },
  { id: 'achoura', label: 'Achoura', on: (d, m) => m === 1 && (d === 9 || d === 10) },
  // Les six jours sont libres dans le mois : on propose les premiers, déplaçables un par un.
  { id: 'chawwal', label: '6 jours de Chawwal', on: (d, m) => m === 10 && d >= 2 && d <= 7 },
  { id: 'blancs', label: 'Jours blancs', on: (d) => d >= 13 && d <= 15 },
  { id: 'lundi-jeudi', label: 'Lundi et jeudi', on: (_d, _m, w) => w === 1 || w === 4 },
];

/** Ramadan (jeûne obligatoire), Aïd al-Fitr, Aïd al-Adha et les trois jours qui suivent (jeûne interdit). */
const notVoluntary = (d: number, m: number) => m === 9 || (m === 10 && d === 1) || (m === 12 && d >= 10 && d <= 13);

const VEILLE = 540; // 9 h avant le suhour : la veille au soir
const fastIds = (id: string): [string, string] => [`suhour-${id}`, `iftar-${id}`];
export const hasFast = (events: CalendarEvent[], id: string) => events.some((e) => fastIds(id).includes(e.id));

/**
 * Ajoute ou retire un jeûne, et recalcule les jours des autres (cinq ans).
 * Les jours passés et les réglages modifiés par l'utilisateur sont gardés.
 */
export function toggleFast(events: CalendarEvent[], id: string, today: ISODate): CalendarEvent[] {
  const adding = !hasFast(events, id);
  const wanted = FASTS.filter((f) => (f.id === id ? adding : hasFast(events, f.id)));
  const dates: Record<string, ISODate[]> = {};
  for (let i = 0; i < 5 * 366; i++) {
    const date = addDays(today, i);
    const h = hijriDay(date);
    if (!h || notVoluntary(h.day, h.month)) continue;
    const f = wanted.find((x) => x.on(h.day, h.month, parseISODate(date).getDay()));
    if (f) (dates[f.id] ??= []).push(date);
  }
  const kept = events.flatMap((e) => {
    const f = FASTS.find((x) => fastIds(x.id).includes(e.id));
    if (!f || e.recurrence.kind !== 'dates') return f && f.id === id ? [] : [e];
    if (f.id === id) return [];
    const all = [...e.recurrence.dates.filter((d) => d < today), ...(dates[f.id] ?? [])];
    return [{ ...e, recurrence: { kind: 'dates' as const, dates: all } }];
  });
  const f = adding && wanted.find((x) => x.id === id);
  if (!f || !dates[id]) return kept;
  const [suhour, iftar] = fastDay(fastIds(id), ` (jeûne : ${f.label})`, dates[id]);
  return [...kept, { ...suhour, reminders: [VEILLE, 0] }, { ...iftar, tracked: true }];
}

/** Prochain jour de jeûne surérogatoire dans l'agenda. */
export function nextFast(events: CalendarEvent[], today: ISODate): ISODate | null {
  const days = events
    .filter((e) => FASTS.some((f) => fastIds(f.id)[1] === e.id))
    .flatMap((e) => (e.recurrence.kind === 'dates' ? (e.recurrence.dates.find((d) => d >= today && occurrenceOn(e, d)) ?? []) : []));
  return days.sort()[0] ?? null;
}
