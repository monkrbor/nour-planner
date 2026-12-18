import { occurrencesForDay } from './anchoring';
import { addDays, formatDuration, minToHHmm, parseISODate, toISODate } from './dates';
import type { CalendarEvent, ISODate, PrayerTimes } from './types';

export interface Reminder {
  id: string;
  at: Date;
  title: string;
  body: string;
}

/** iOS garde au plus 64 notifications programmées : on reste en dessous. */
export const MAX_SCHEDULED = 60;

/** Rappels à venir sur `days` jours, du plus proche au plus lointain. */
export function upcomingReminders(
  events: CalendarEvent[],
  now: Date,
  days: number,
  timesFor: (date: ISODate) => PrayerTimes,
  max = MAX_SCHEDULED,
): Reminder[] {
  const out: Reminder[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(toISODate(now), i);
    for (const o of occurrencesForDay(events, date, timesFor(date))) {
      for (const m of o.reminders) {
        const at = parseISODate(date);
        at.setHours(0, o.startMin - m, 0, 0);
        if (at <= now) continue;
        out.push({
          id: `${o.eventId}:${date}:${m}`,
          at,
          title: o.title,
          body: m === 0 ? `Maintenant · ${minToHHmm(o.startMin)}` : `Dans ${formatDuration(m)} · ${minToHHmm(o.startMin)}`,
        });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, max);
}

/** Occurrence datée, pour le calendrier abonné de l'iPhone. */
export interface UpcomingOccurrence {
  id: string;
  start: Date;
  end: Date;
  title: string;
  reminders: number[];
}

/** Occurrences des `days` prochains jours (aujourd'hui compris), avec leurs rappels. */
export function upcomingOccurrences(
  events: CalendarEvent[],
  now: Date,
  days: number,
  timesFor: (date: ISODate) => PrayerTimes,
): UpcomingOccurrence[] {
  const out: UpcomingOccurrence[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(toISODate(now), i);
    for (const o of occurrencesForDay(events, date, timesFor(date))) {
      const at = (min: number) => {
        const d = parseISODate(date);
        d.setHours(0, min, 0, 0);
        return d;
      };
      out.push({ id: `${o.eventId}:${date}`, start: at(o.startMin), end: at(o.endMin), title: o.title, reminders: o.reminders });
    }
  }
  return out;
}
