import type { MosqueSettings } from '../domain/prayerCalc';
import { EVENT_COLORS, PRAYER_ORDER, type CalendarEvent } from '../domain/types';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const numbers = (v: unknown) => Array.isArray(v) && v.every(Number.isFinite);

function isEvent(e: any): e is CalendarEvent {
  const t = e?.timing;
  const r = e?.recurrence;
  return (
    typeof e?.id === 'string' &&
    typeof e.title === 'string' &&
    DATE.test(e.startDate) &&
    Number.isFinite(e.durationMin) &&
    numbers(e.reminders) &&
    (e.color === undefined || EVENT_COLORS.includes(e.color)) &&
    (e.exceptions === undefined || (typeof e.exceptions === 'object' && e.exceptions !== null)) &&
    ((t?.type === 'fixed' && /^\d{2}:\d{2}$/.test(t.time)) ||
      (t?.type === 'prayer' && PRAYER_ORDER.includes(t.prayer) && ['before', 'after'].includes(t.position) && Number.isFinite(t.offsetMin))) &&
    (['none', 'daily', 'monthly'].includes(r?.kind) ||
      (r?.kind === 'weekly' && numbers(r.weekdays)) ||
      (r?.kind === 'dates' && Array.isArray(r.dates) && r.dates.every((d: unknown) => typeof d === 'string' && DATE.test(d))))
  );
}

/** Lit le texte copié depuis l'ancienne version. Lève une erreur lisible plutôt que d'importer des données abîmées. */
export function parseImport(text: string): { events: CalendarEvent[]; mosque?: MosqueSettings } {
  let data: any;
  try {
    data = JSON.parse(text.trim());
  } catch {
    throw new Error("Le texte copié ne vient pas de Nour Planner. Recopie tes événements, puis réessaie.");
  }
  if (!Array.isArray(data?.events) || !data.events.every(isEvent)) throw new Error('Copie incomplète ou illisible. Recopie tes événements, puis réessaie.');
  const m = data.mosque;
  const mosqueOk = m?.configured && typeof m.name === 'string' && Number.isFinite(m.lat) && Number.isFinite(m.lng);
  return { events: data.events, mosque: mosqueOk ? m : undefined };
}
