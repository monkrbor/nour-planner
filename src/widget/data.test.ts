import type { Synced } from '../data/sync';
import type { CalendarEvent } from '../domain/types';
import { widgetData } from './data';

const row = ['06:30', '08:10', '13:00', '15:00', '17:00', '18:50'];
const calendar = Array.from({ length: 12 }, () => Object.fromEntries(Array.from({ length: 31 }, (_, i) => [String(i + 1), row]))) as any;
const ev = (id: string, time: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id, title: id, startDate: '2026-12-01', timing: { type: 'fixed', time }, durationMin: 30, recurrence: { kind: 'daily' }, reminders: [], ...extra,
});
const data: Synced = {
  events: [ev('coran', '12:00', { tracked: true }), ev('sport', '19:30')],
  done: { '2026-12-20': ['coran'], '2026-12-21': ['coran', 'prayer:fajr'] },
  mosque: { name: 'M', lat: 48.8, lng: 2.3, method: 'uoif', configured: true, calendar },
};

test('milieu de journée : prochaine prière, prochain événement, suivi', () => {
  const w = widgetData(data, new Date(2026, 11, 21, 14, 0));
  expect([w.next.label, w.next.time, w.next.at.getHours()]).toEqual(['Asr', '15:00', 15]);
  expect([w.nextEvent?.title, w.nextEvent?.time, w.nextEvent?.day]).toEqual(['sport', '19:30', null]);
  expect(w.agenda.map((a) => [a.title, a.tracked, a.done, a.streak, a.past])).toEqual([['coran', true, true, 2, true], ['sport', false, false, 0, false]]);
  expect(w.prayers.filter((p) => p.done).map((p) => p.id)).toEqual(['fajr']);
  expect([w.place, w.sunrise, w.hijri]).toEqual(['M', '08:10', '12 rajab 1448']);
  expect(widgetData({ ...data, mosque: { ...data.mosque, iqama: { fajr: 10, isha: 5 } } }, new Date(2026, 11, 21, 14, 0)).prayers.map((p) => p.iqama)).toEqual([10, null, null, null, 5]);
  expect([w.ramadan.active, w.ramadan.daysLeft]).toEqual([false, 49]); // 8 février 2027
});

test('après l’Ichaa : Fajr et événement du lendemain', () => {
  const w = widgetData(data, new Date(2026, 11, 21, 23, 0));
  expect([w.next.label, w.next.at.getDate()]).toEqual(['Fajr', 22]);
  expect([w.nextEvent?.title, w.nextEvent?.day]).toEqual(['coran', 'Demain']);
});

test('à chaque minute du jour : la prochaine prière est à venir, et seule elle est mise en avant', () => {
  for (let m = 0; m < 1440; m++) {
    const now = new Date(2026, 11, 21, 0, m, 30);
    const w = widgetData(data, now);
    expect(w.next.at.getTime()).toBeGreaterThan(now.getTime());
    expect(w.board.find((p) => !p.past)).toMatchObject({ id: w.next.id, time: w.next.time });
  }
});

test('un événement déjà coché n’est plus annoncé', () => {
  const w = widgetData({ ...data, done: { '2026-12-21': ['sport'] } }, new Date(2026, 11, 21, 14, 0));
  expect([w.nextEvent?.title, w.nextEvent?.day]).toEqual(['coran', 'Demain']);
});

test('pendant le Ramadan', () => {
  expect(widgetData(data, new Date(2027, 1, 10, 12, 0)).ramadan).toMatchObject({ active: true, fajr: '06:30', maghrib: '17:00' });
});

test('scripts des widgets : le widget choisi est écrit dans le script', () => {
  const { loaderSource } = require('./source');
  expect(loaderSource('https://x', 'k', 'suivi')).toContain('run({ url, key, kind: "suivi" })');
  expect(loaderSource('https://x', 'k')).toContain('run({ url, key })');
});
