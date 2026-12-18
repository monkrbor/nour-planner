import { addDays, parseISODate } from './dates';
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
const long = make({ day: 'numeric', month: 'long', year: 'numeric' });
const num = make({ month: 'numeric' });

/** « 8 rajab 1448 », ou null. */
export const hijriLabel = (date: ISODate) => long?.format(parseISODate(date)).replace(/\s*AH$/, '') ?? null;

/** Mois hégirien (1 … 12 ; 9 = Ramadan), ou null. */
export function hijriMonth(date: ISODate): number | null {
  const m = num?.formatToParts(parseISODate(date)).find((p) => p.type === 'month');
  return m ? Number(m.value) : null;
}

/** Jours de Ramadan des `days` prochains jours (calcul Umm al-Qura : peut différer d'un jour de l'annonce locale). */
export function ramadanDates(from: ISODate, days = 5 * 366): ISODate[] {
  const out: ISODate[] = [];
  for (let i = 0; i < days; i++) if (hijriMonth(addDays(from, i)) === 9) out.push(addDays(from, i));
  return out;
}

export const ISLAMIC_IDS = ['suhour', 'iftar', 'jumua'];

/** Suhour et Iftar pendant le Ramadan, Jumu'a le vendredi : des événements normaux, modifiables et supprimables. */
export function islamicEvents(today: ISODate): CalendarEvent[] {
  const dates = ramadanDates(today);
  const ramadan: CalendarEvent[] = dates.length
    ? [
        // Se termine 10 min avant le Fajr ; le rappel sonne 40 min avant.
        { id: 'suhour', title: 'Suhour', color: 'violet', startDate: dates[0], timing: { type: 'prayer', prayer: 'fajr', position: 'before', offsetMin: 10 }, durationMin: 30, recurrence: { kind: 'dates', dates }, reminders: [0] },
        // Se termine à l'adhan du Maghreb ; le rappel sonne 10 min avant.
        { id: 'iftar', title: 'Iftar', color: 'orange', startDate: dates[0], timing: { type: 'prayer', prayer: 'maghrib', position: 'before', offsetMin: 0 }, durationMin: 10, recurrence: { kind: 'dates', dates }, reminders: [0] },
      ]
    : [];
  return [
    ...ramadan,
    { id: 'jumua', title: "Jumu'a", color: 'vert', startDate: today, timing: { type: 'prayer', prayer: 'dhuhr', position: 'before', offsetMin: 0 }, durationMin: 30, recurrence: { kind: 'weekly', weekdays: [5] }, reminders: [0] },
  ];
}
