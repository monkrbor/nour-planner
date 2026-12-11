import { parseISODate } from './dates';
import type { CalendarEvent, ISODate, OccurrenceOverride, Recurrence } from './types';

/**
 * La série a-t-elle une occurrence ce jour-là (avant application des exceptions) ?
 * O(1) par appel : pas d'expansion de la série.
 */
export function recurrenceMatches(startDate: ISODate, rec: Recurrence, date: ISODate): boolean {
  if (rec.kind === 'dates') return rec.dates.includes(date);
  // Les dates ISO se comparent correctement en tant que chaînes.
  if (date < startDate) return false;
  if ('until' in rec && rec.until && date > rec.until) return false;

  switch (rec.kind) {
    case 'none':
      return date === startDate;
    case 'daily':
      return true;
    case 'weekly': {
      const weekdays = rec.weekdays.length ? rec.weekdays : [parseISODate(startDate).getDay()];
      return weekdays.includes(parseISODate(date).getDay());
    }
    case 'monthly':
      return parseISODate(date).getDate() === parseISODate(startDate).getDate();
  }
}

/** Occurrence visible ce jour-là, exceptions comprises ? Renvoie l'override éventuel. */
export function occurrenceOn(event: CalendarEvent, date: ISODate) {
  if (!recurrenceMatches(event.startDate, event.recurrence, date)) return null;
  const ex = event.exceptions?.[date];
  if (ex?.deleted) return null;
  return { override: ex && !ex.deleted ? ex.override : undefined };
}

export function isRecurring(rec: Recurrence): boolean {
  return rec.kind !== 'none' && !(rec.kind === 'dates' && rec.dates.length <= 1);
}

/** Supprimer une seule occurrence. */
export function deleteOccurrence(event: CalendarEvent, date: ISODate): CalendarEvent {
  return { ...event, exceptions: { ...event.exceptions, [date]: { deleted: true } } };
}

/** Modifier une seule occurrence. */
export function editOccurrence(event: CalendarEvent, date: ISODate, override: OccurrenceOverride): CalendarEvent {
  const prev = event.exceptions?.[date];
  const merged = prev && !prev.deleted ? { ...prev.override, ...override } : override;
  return { ...event, exceptions: { ...event.exceptions, [date]: { override: merged } } };
}
