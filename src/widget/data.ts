import type { Synced } from '../data/sync';
import { occurrencesForDay } from '../domain/anchoring';
import { addDays, capitalize, formatShortDate, hhmmToMin, minToHHmm, parseISODate, toISODate } from '../domain/dates';
import { streak } from '../domain/done';
import { hijriLabel, hijriMonth, ramadanDates } from '../domain/hijri';
import { computeTimes } from '../domain/prayerCalc';
import { nextPrayer } from '../domain/prayers';
import { occurrenceOn } from '../domain/recurrence';
import { PRAYER_LABELS, PRAYER_ORDER, type ISODate } from '../domain/types';

function dateAt(day: ISODate, min: number): Date {
  const d = parseISODate(day);
  d.setHours(0, min, 0, 0);
  return d;
}

/** Tout ce que les widgets affichent, calculé sur l'iPhone à partir de la sauvegarde de l'app. */
export function widgetData({ events, done, mosque }: Synced, now: Date) {
  const today = toISODate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const times = computeTimes(mosque, today);
  const isDone = (id: string) => !!done[today]?.includes(id);
  const on = (day: ISODate) => occurrencesForDay(events, day, computeTimes(mosque, day));

  const np = nextPrayer(times, nowMin);
  const npDay = np.tomorrow ? addDays(today, 1) : today;
  const npTimes = computeTimes(mosque, npDay);
  const npTime = npTimes[np.id];
  const prayersOn = (day: ISODate, t: typeof times) =>
    PRAYER_ORDER.map((id) => ({
      id, label: PRAYER_LABELS[id], time: t[id], iqama: mosque.iqama?.[id] ?? null,
      past: day === today && hhmmToMin(t[id]) <= nowMin, done: !!done[day]?.includes(`prayer:${id}`),
    }));

  // Prochain événement, au plus dans les 7 jours.
  let nextEvent: { title: string; time: string; day: string | null; at: Date } | null = null;
  for (let i = 0; i < 7 && !nextEvent; i++) {
    const day = addDays(today, i);
    const o = on(day).find((x) => i > 0 || (x.startMin > nowMin && !isDone(x.eventId)));
    if (o) nextEvent = { title: o.title, time: minToHHmm(o.startMin), day: i === 0 ? null : i === 1 ? 'Demain' : capitalize(formatShortDate(day)), at: dateAt(day, o.startMin) };
  }

  const agenda = on(today).map((o) => {
    const ev = events.find((e) => e.id === o.eventId)!;
    return {
      title: o.title,
      time: minToHHmm(o.startMin),
      color: o.color,
      past: o.endMin <= nowMin,
      tracked: !!ev.tracked,
      done: !!ev.tracked && isDone(ev.id),
      streak: ev.tracked ? streak(done, ev.id, today, (d) => !!occurrenceOn(ev, d)) : 0,
    };
  });

  const inRamadan = hijriMonth(today) === 9;
  const start = inRamadan ? null : ramadanDates(today, 385)[0];
  return {
    place: mosque.name,
    sunrise: npTimes.sunrise,
    hijri: hijriLabel(today),
    prayers: prayersOn(today, times),
    /** Jour de la prochaine prière : après l'Ichaa, les horaires de demain. */
    board: prayersOn(npDay, npTimes),
    next: { id: np.id, label: PRAYER_LABELS[np.id], time: npTime, at: dateAt(npDay, hhmmToMin(npTime)) },
    nextEvent,
    agenda,
    ramadan: {
      active: inRamadan,
      fajr: times.fajr,
      maghrib: times.maghrib,
      start: start ? capitalize(formatShortDate(start)) : null,
      // Arrondi : un changement d'heure entre les deux dates ne doit pas décaler le compte.
      daysLeft: start ? Math.round((parseISODate(start).getTime() - parseISODate(today).getTime()) / 86_400_000) : 0,
    },
  };
}

export type WidgetData = ReturnType<typeof widgetData>;
