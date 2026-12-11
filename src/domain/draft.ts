import { normalizeHHmm } from './dates';
import type { CalendarEvent } from './types';

/** Ce que le formulaire produit : un événement sans id ni exceptions. */
export type Draft = Omit<CalendarEvent, 'id' | 'exceptions'>;

/** Message d'erreur à afficher, ou null si le brouillon est valide. */
export function validateDraft(d: Draft): string | null {
  if (!d.title.trim()) return "Donne un titre à l'événement.";
  if (d.timing.type === 'fixed' && !normalizeHHmm(d.timing.time))
    return "L'heure doit ressembler à 18:30 ou 9h05.";
  if (!(d.durationMin > 0)) return 'Choisis une durée.';
  if (d.recurrence.kind === 'weekly' && d.recurrence.weekdays.length === 0)
    return 'Choisis au moins un jour de la semaine.';
  if (d.recurrence.kind === 'dates' && d.recurrence.dates.length === 0) return 'Coche au moins une date.';
  return null;
}
