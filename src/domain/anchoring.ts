import { hhmmToMin } from './dates';
import { isRecurring, occurrenceOn } from './recurrence';
import { PRAYER_LABELS, PRAYER_ORDER, type CalendarEvent, type EventTiming, type ISODate, type Occurrence, type PrayerTimes } from './types';

/** Durée affichée d'un bloc de prière sur la timeline (réglable par l'utilisateur). */
export const DEFAULT_PRAYER_BLOCK_MIN = 20;

/**
 * Heure de début réelle d'un événement ce jour-là.
 * « après le Maghreb » → fin du bloc Maghreb + décalage.
 * « avant l'Ichaa »    → se termine `offsetMin` minutes avant l'Ichaa.
 */
export function resolveStartMin(
  timing: EventTiming,
  durationMin: number,
  prayers: PrayerTimes,
  prayerBlockMin = DEFAULT_PRAYER_BLOCK_MIN,
): number {
  if (timing.type === 'fixed') return hhmmToMin(timing.time);
  const p = hhmmToMin(prayers[timing.prayer]);
  return timing.position === 'after'
    ? p + prayerBlockMin + timing.offsetMin
    : p - timing.offsetMin - durationMin;
}

/** « Après le Maghreb », « Avant l'Ichaa » ; null pour une heure fixe. */
export function timingLabel(t: EventTiming): string | null {
  if (t.type === 'fixed') return null;
  const p = PRAYER_LABELS[t.prayer];
  const art = /^[AEIOUÉÈ]/i.test(p) ? "l'" : 'le ';
  return `${t.position === 'after' ? 'Après' : 'Avant'} ${art}${p}`;
}

/** Toutes les occurrences d'un jour, triées par heure. */
export function occurrencesForDay(
  events: CalendarEvent[],
  date: ISODate,
  prayers: PrayerTimes,
  prayerBlockMin = DEFAULT_PRAYER_BLOCK_MIN,
): Occurrence[] {
  const out: Occurrence[] = [];
  for (const ev of events) {
    const hit = occurrenceOn(ev, date);
    if (!hit) continue;
    const o = hit.override ?? {};
    const timing = o.timing ?? ev.timing;
    const durationMin = o.durationMin ?? ev.durationMin;
    // Bornée à la journée (ex. « après l'Ichaa » en été) : l'événement reste visible ce jour-là.
    // Un début choisi avant minuit n'est jamais avancé (23:45 reste 23:45, rappel compris) : seule la fin est coupée.
    // shortcut: les événements qui passent minuit seront gérés avec les vues multi-jours.
    const raw = resolveStartMin(timing, durationMin, prayers, prayerBlockMin);
    const startMin = raw >= 1440 ? 1440 - Math.min(durationMin, 1440) : Math.max(0, raw);
    out.push({
      eventId: ev.id,
      date,
      title: o.title ?? ev.title,
      color: ev.color,
      startMin,
      endMin: Math.min(1440, startMin + durationMin),
      timing,
      reminders: o.reminders ?? ev.reminders,
      isRecurring: isRecurring(ev.recurrence),
    });
  }
  return out.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
}

/**
 * Prières et événements d'un jour, placés pour ne jamais se recouvrir : ce qui se chevauche se partage la largeur.
 * `minShown` : durée minimale occupée à l'écran par une carte (un événement de 10 min reste assez haut pour être lu).
 */
export function dayBlocks(events: CalendarEvent[], date: ISODate, prayers: PrayerTimes, minShown: number) {
  return layoutColumns([
    ...PRAYER_ORDER.map((id) => {
      const startMin = hhmmToMin(prayers[id]);
      return { kind: 'prayer' as const, id, startMin, endMin: startMin + DEFAULT_PRAYER_BLOCK_MIN };
    }),
    ...occurrencesForDay(events, date, prayers).map((occ) => ({
      kind: 'event' as const, occ, startMin: occ.startMin, endMin: Math.max(occ.endMin, occ.startMin + minShown),
    })),
  ]);
}

/** Répartition en colonnes des événements qui se chevauchent. */
export function layoutColumns<T extends { startMin: number; endMin: number }>(
  items: T[],
): (T & { column: number; columns: number })[] {
  const result: (T & { column: number; columns: number })[] = [];
  let cluster: (T & { column: number; columns: number })[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const n = Math.max(0, ...cluster.map((c) => c.column)) + 1;
    cluster.forEach((c) => (c.columns = n));
    result.push(...cluster);
    cluster = [];
  };
  for (const it of [...items].sort((a, b) => a.startMin - b.startMin)) {
    if (cluster.length && it.startMin >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => c.endMin > it.startMin).map((c) => c.column));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...it, column: col, columns: 1 });
    clusterEnd = Math.max(clusterEnd, it.endMin);
  }
  if (cluster.length) flush();
  return result;
}
