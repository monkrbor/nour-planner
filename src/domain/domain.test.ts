import { dayBlocks, layoutColumns, occurrencesForDay, resolveStartMin } from './anchoring';
import { addDays, addMonths, hhmmToMin, minToHHmm, normalizeHHmm, startOfWeek } from './dates';
import { validateDraft, type Draft } from './draft';
import { parseMosquePage, parseMosqueSlug } from '../data/mawaqit';
import { computeTimes, DEFAULT_MOSQUE, methodForCountry } from './prayerCalc';
import { nextPrayer } from './prayers';
import { upcomingOccurrences, upcomingReminders } from './reminders';
import { deleteOccurrence, editOccurrence, recurrenceMatches } from './recurrence';
import type { CalendarEvent, PrayerTimes } from './types';

const times: PrayerTimes = {
  fajr: '06:50', sunrise: '08:40', dhuhr: '12:52', asr: '14:35', maghrib: '16:55', isha: '18:35',
};

// 2026-12-07 est un lundi.
const MON = '2026-12-07';

describe('récurrence', () => {
  test('aucune répétition', () => {
    expect(recurrenceMatches(MON, { kind: 'none' }, MON)).toBe(true);
    expect(recurrenceMatches(MON, { kind: 'none' }, addDays(MON, 1))).toBe(false);
  });

  test('tous les jours, avec fin', () => {
    const r = { kind: 'daily' as const, until: '2026-12-10' };
    expect(recurrenceMatches(MON, r, addDays(MON, -1))).toBe(false);
    expect(recurrenceMatches(MON, r, '2026-12-10')).toBe(true);
    expect(recurrenceMatches(MON, r, '2026-12-11')).toBe(false);
  });

  test('tous les lundis', () => {
    const r = { kind: 'weekly' as const, weekdays: [1] };
    expect(recurrenceMatches(MON, r, '2026-12-14')).toBe(true);
    expect(recurrenceMatches(MON, r, '2026-12-15')).toBe(false);
  });

  test('toutes les semaines sans jour précisé = jour de début', () => {
    const r = { kind: 'weekly' as const, weekdays: [] };
    expect(recurrenceMatches(MON, r, '2026-12-21')).toBe(true);
    expect(recurrenceMatches(MON, r, '2026-12-22')).toBe(false);
  });

  test('tous les mois, le 31 saute les mois courts', () => {
    const r = { kind: 'monthly' as const };
    expect(recurrenceMatches('2027-01-31', r, '2027-03-31')).toBe(true);
    expect(recurrenceMatches('2027-01-31', r, '2027-02-28')).toBe(false);
  });

  test('dates cochées à la main, sans répétition', () => {
    const r = { kind: 'dates' as const, dates: ['2026-12-07', '2026-12-21'] };
    expect(recurrenceMatches(MON, r, '2026-12-21')).toBe(true);
    expect(recurrenceMatches(MON, r, '2026-12-14')).toBe(false);
  });

  test('passage à l’heure d’été sans décalage de jour', () => {
    const r = { kind: 'weekly' as const, weekdays: [0] };
    expect(recurrenceMatches('2027-03-21', r, '2027-03-28')).toBe(true); // dimanche du changement d'heure
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
  });
});

describe('exceptions', () => {
  const ev: CalendarEvent = {
    id: 'e', title: 'Sport', startDate: MON,
    timing: { type: 'fixed', time: '18:00' }, durationMin: 60,
    recurrence: { kind: 'daily' }, reminders: [10, 0],
  };

  test('supprimer une seule occurrence', () => {
    const e2 = deleteOccurrence(ev, '2026-12-08');
    expect(occurrencesForDay([e2], '2026-12-08', times)).toHaveLength(0);
    expect(occurrencesForDay([e2], '2026-12-09', times)).toHaveLength(1);
  });

  test('modifier une seule occurrence', () => {
    const e2 = editOccurrence(ev, '2026-12-08', { title: 'Sport (salle)', timing: { type: 'fixed', time: '19:30' } });
    const [o] = occurrencesForDay([e2], '2026-12-08', times);
    expect(o.title).toBe('Sport (salle)');
    expect(minToHHmm(o.startMin)).toBe('19:30');
    expect(occurrencesForDay([e2], '2026-12-09', times)[0].title).toBe('Sport');
  });
});

describe('ancrage aux prières', () => {
  test('après le Maghreb = fin du bloc + décalage', () => {
    const t = { type: 'prayer' as const, prayer: 'maghrib' as const, position: 'after' as const, offsetMin: 10 };
    expect(minToHHmm(resolveStartMin(t, 60, times, 20))).toBe('17:25');
  });

  test('avant l’Asr = se termine avant la prière', () => {
    const t = { type: 'prayer' as const, prayer: 'asr' as const, position: 'before' as const, offsetMin: 15 };
    expect(minToHHmm(resolveStartMin(t, 45, times, 20))).toBe('13:35');
  });

  test('l’événement suit l’heure de la prière d’un jour à l’autre', () => {
    const ev: CalendarEvent = {
      id: 'c', title: 'Coran', startDate: MON,
      timing: { type: 'prayer', prayer: 'isha', position: 'after', offsetMin: 0 },
      durationMin: 30, recurrence: { kind: 'daily' }, reminders: [],
    };
    const summer = { ...times, isha: '23:40' };
    expect(occurrencesForDay([ev], MON, times)[0].startMin).toBe(hhmmToMin('18:55'));
    // Ichaa tardive : borné pour rester dans la journée (23:30 – 00:00).
    const [o] = occurrencesForDay([ev], MON, summer);
    expect([minToHHmm(o.startMin), o.endMin]).toEqual(['23:30', 1440]);
    // Heure fixe tard le soir : le début ne bouge pas (le rappel part à 23:45), la fin est coupée à minuit.
    const late = occurrencesForDay([{ ...ev, timing: { type: 'fixed', time: '23:45' } }], MON, times)[0];
    expect([minToHHmm(late.startMin), late.endMin]).toEqual(['23:45', 1440]);
  });
});

describe('mise en page', () => {
  test('les chevauchements passent en colonnes', () => {
    const r = layoutColumns([
      { startMin: 60, endMin: 120 },
      { startMin: 90, endMin: 150 },
      { startMin: 200, endMin: 230 },
    ]);
    expect(r.map((x) => [x.column, x.columns])).toEqual([[0, 2], [1, 2], [0, 1]]);
  });

  test('prières et événements ne se recouvrent jamais', () => {
    const at = (id: string, time: string, durationMin: number): CalendarEvent => ({
      id, title: id, startDate: MON, timing: { type: 'fixed', time }, durationMin, recurrence: { kind: 'none' }, reminders: [],
    });
    const day = { ...times, asr: '15:00' };
    // 14 h – 16 h passe sur l'Asr : moitié-moitié.
    const two = dayBlocks([at('a', '14:00', 120)], MON, day, 33).filter((b) => b.columns > 1);
    expect(two.map((b) => [b.kind, b.column, b.columns])).toEqual([['event', 0, 2], ['prayer', 1, 2]]);
    // Trois événements et l'Asr en même temps, dont un très court.
    const all = dayBlocks([at('a', '14:00', 120), at('b', '14:30', 60), at('c', '15:05', 5)], MON, day, 33);
    expect(all.filter((b) => b.startMin >= 840 && b.startMin < 960).every((b) => b.columns === 4)).toBe(true);
    for (const x of all) for (const y of all) {
      if (x !== y && x.startMin < y.endMin && y.startMin < x.endMin) expect(x.column).not.toBe(y.column);
    }
  });
});

test('heure tapée à la main', () => {
  expect(['18:30', '9h05', '18h', '7', ' 23.59 '].map(normalizeHHmm)).toEqual(['18:30', '09:05', '18:00', '07:00', '23:59']);
  expect(['24:00', '12:60', 'midi', ''].map(normalizeHHmm)).toEqual([null, null, null, null]);
});

test('validation du formulaire', () => {
  const ok: Draft = {
    title: 'Sport', startDate: MON, timing: { type: 'fixed', time: '18h' },
    durationMin: 60, recurrence: { kind: 'none' }, reminders: [],
  };
  expect(validateDraft(ok)).toBeNull();
  expect(validateDraft({ ...ok, title: '  ' })).toMatch(/titre/);
  expect(validateDraft({ ...ok, timing: { type: 'fixed', time: '25:00' } })).toMatch(/heure/);
  expect(validateDraft({ ...ok, recurrence: { kind: 'weekly', weekdays: [] } })).toMatch(/jour/);
  expect(validateDraft({ ...ok, recurrence: { kind: 'dates', dates: [] } })).toMatch(/date/);
});

describe('horaires calculés', () => {
  test('calcul : ordre logique, méthode d\'après le pays', () => {
    const t = computeTimes(DEFAULT_MOSQUE, '2026-06-21');
    const order = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha].map(hhmmToMin);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect([methodForCountry('fr'), methodForCountry('SA'), methodForCountry('MA'), methodForCountry(null)])
      .toEqual(['uoif', 'ummalqura', 'mwl', 'mwl']);
    // ancien réglage enregistré avec une méthode retirée
    expect(computeTimes({ ...DEFAULT_MOSQUE, method: 'france15' as never }, '2026-06-21')).toEqual(t);
  });

  const month = (row: string[]) => ({ '7': row });
  const cal = Array.from({ length: 12 }, () => month(['06:50', '08:30', '12:47', '14:36', '16:57', '18:24']));

  test('Mawaqit : le calendrier passe avant le calcul', () => {
    const m = { ...DEFAULT_MOSQUE, calendar: cal };
    expect(computeTimes(m, '2026-12-07')).toEqual({
      fajr: '06:50', sunrise: '08:30', dhuhr: '12:47', asr: '14:36', maghrib: '16:57', isha: '18:24',
    });
    expect(computeTimes(m, '2026-12-08')).toEqual(computeTimes(DEFAULT_MOSQUE, '2026-12-08')); // jour absent → calcul
  });

  test('Mawaqit : lien et page', () => {
    expect(parseMosqueSlug('https://mawaqit.net/fr/Grande-Mosquee-De-Paris?view=1')).toBe('grande-mosquee-de-paris');
    expect(parseMosqueSlug('mawaqit.net/fr/m/ma-mosquee')).toBe('ma-mosquee');
    expect(parseMosqueSlug(' ma-mosquee ')).toBe('ma-mosquee');
    expect(parseMosqueSlug('https://google.com/x')).toBeNull();
    expect(parseMosqueSlug('')).toBeNull();

    const page = (conf: object) => `<script>\n    let confData = ${JSON.stringify(conf)};\n    let x = 1;\n</script>`;
    const ok = parseMosquePage(page({ name: ' Ma mosquée ', latitude: 48.8, longitude: 2.3, calendar: cal }), 's');
    expect(ok).toMatchObject({ slug: 's', name: 'Ma mosquée', lat: 48.8, lng: 2.3 });
    expect(ok?.calendar[11]['7'][4]).toBe('16:57');
    expect(parseMosquePage(page({ name: 'X', calendar: cal.slice(1) }), 's')).toBeNull(); // 11 mois
    expect(parseMosquePage(page({ name: 'X', calendar: [month(['6h50']), ...cal.slice(1)] }), 's')).toBeNull();
    expect(parseMosquePage('<html>rien</html>', 's')).toBeNull();
  });
});

describe('rappels à programmer', () => {
  const ev: CalendarEvent = {
    id: 'r', title: 'Réunion', startDate: MON,
    timing: { type: 'fixed', time: '10:00' }, durationMin: 30,
    recurrence: { kind: 'daily' }, reminders: [10, 0],
  };

  test('10 min avant et à l’heure, en sautant ce qui est passé', () => {
    const now = new Date(2026, 11, 7, 9, 55); // lundi 9:55 : le rappel de 9:50 est passé
    const r = upcomingReminders([ev], now, 2, () => times);
    expect(r.map((x) => [x.id, x.at.getHours(), x.at.getMinutes()])).toEqual([
      ['r:2026-12-07:0', 10, 0],
      ['r:2026-12-08:10', 9, 50],
      ['r:2026-12-08:0', 10, 0],
    ]);
    expect(r[1].body).toBe('Dans 10 min · 10:00');
  });

  test('occurrences datées pour le calendrier de l’iPhone', () => {
    const o = upcomingOccurrences([ev], new Date(2026, 11, 7, 23, 0), 2, () => times);
    expect(o.map((x) => [x.id, x.start.getHours(), x.end.getMinutes(), x.reminders])).toEqual([
      ['r:2026-12-07', 10, 30, [10, 0]],
      ['r:2026-12-08', 10, 30, [10, 0]],
    ]);
  });

  test('jamais plus de 60 rappels (limite iOS)', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...ev, id: `e${i}` }));
    expect(upcomingReminders(many, new Date(2026, 11, 7, 0, 0), 7, () => times)).toHaveLength(60);
  });
});

test('prochaine prière', () => {
  expect(nextPrayer(times, hhmmToMin('13:00')).id).toBe('asr');
  expect(nextPrayer(times, hhmmToMin('20:00'))).toEqual({ id: 'fajr', atMin: hhmmToMin('06:50'), tomorrow: true });
});

test('vues : mois, semaine, couleur', () => {
  expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
  expect(addMonths('2026-12-07', 1)).toBe('2027-01-07');
  expect(addMonths('2026-12-07', -12)).toBe('2025-12-07');
  expect(startOfWeek('2026-12-07')).toBe('2026-12-07'); // lundi
  expect(startOfWeek('2026-12-13')).toBe('2026-12-07'); // dimanche
  const ev: CalendarEvent = {
    id: 'c', title: 'Sport', color: 'bleu', startDate: '2026-12-07', timing: { type: 'fixed', time: '10:00' },
    durationMin: 30, recurrence: { kind: 'none' }, reminders: [],
  };
  expect(occurrencesForDay([ev], '2026-12-07', times)[0].color).toBe('bleu');
});

describe('fait et régularité', () => {
  const { toggleDone, streak } = require('./done');
  test('coche, décoche et compte les jours de suite', () => {
    let d = toggleDone({ '2020-01-01': ['x'] }, '2026-12-16', 'm', '2026-12-18'); // vieux jour oublié
    d = toggleDone(d, '2026-12-17', 'm', '2026-12-18');
    expect(Object.keys(d)).toEqual(['2026-12-16', '2026-12-17']);
    expect(streak(d, 'm', '2026-12-18', () => true)).toBe(2); // pas encore fait aujourd'hui : la série tient
    d = toggleDone(d, '2026-12-18', 'm', '2026-12-18');
    expect(streak(d, 'm', '2026-12-18', () => true)).toBe(3);
    expect(streak(toggleDone(d, '2026-12-17', 'm', '2026-12-18'), 'm', '2026-12-18', () => true)).toBe(1); // trou : série cassée
    // Événement du mercredi seulement : les autres jours ne cassent pas la série.
    const wed = (x: string) => new Date(x + 'T12:00').getDay() === 3;
    expect(streak({ '2026-12-09': ['w'], '2026-12-16': ['w'] }, 'w', '2026-12-18', wed)).toBe(2);
  });
});

describe('calendrier hégirien', () => {
  const { hijriMonth, ramadanDates, islamicEvents } = require('./hijri');
  test('Ramadan 1448 et Jumu’a', () => {
    expect(hijriMonth('2027-02-08')).toBe(9);
    const r = ramadanDates('2026-12-18', 120);
    expect([r[0], r[r.length - 1], r.length]).toEqual(['2027-02-08', '2027-03-08', 29]);
    expect(islamicEvents('2026-12-18').map((e: { id: string }) => e.id)).toEqual(['suhour', 'iftar', 'jumua']);
  });

  test('mois hégirien et suivi du jeûne', () => {
    const { hijriDay, hijriMonthDays } = require('./hijri');
    const { fasted, setFasted, toggleDone } = require('./done');
    expect(hijriDay('2026-12-21')).toEqual({ day: 12, month: 7, year: 1448 });
    const rajab = hijriMonthDays('2026-12-21');
    expect([rajab[0], rajab[rajab.length - 1]]).toEqual(['2026-12-10', '2027-01-08']);
    expect(hijriMonthDays('2026-12-21', 2)[0]).toBe('2027-02-08'); // 1er Ramadan
    expect(hijriMonthDays('2026-12-21', -1)[0]).toBe('2026-11-11');
    let d = setFasted({}, '2026-12-21', true, '2026-12-21');
    expect(fasted(d, '2026-12-21')).toBe(true);
    d = toggleDone(setFasted(d, '2026-12-21', false, '2026-12-21'), '2026-12-22', 'iftar-blancs', '2026-12-22');
    expect([fasted(d, '2026-12-21'), fasted(d, '2026-12-22')]).toEqual([false, true]); // un iftar coché compte
    expect(fasted(setFasted(d, '2026-12-22', false, '2026-12-22'), '2026-12-22')).toBe(false); // « Non » le décoche
    const { fastAnswer } = require('./done');
    expect([fastAnswer({}, '2026-12-23'), fastAnswer(setFasted({}, '2026-12-23', false, '2026-12-23'), '2026-12-23')]).toEqual([null, false]);
    const { hijriLabel } = require('./hijri');
    expect([hijriLabel('2026-12-21'), hijriLabel('2027-02-08'), hijriLabel('2027-05-15')]).toEqual(['12 rajab 1448', '1 ramadan 1448', '9 dhou al-hijja 1448']);
  });

  test('jeûnes surérogatoires', () => {
    const { FASTS, hasFast, nextFast, toggleFast } = require('./hijri');
    const datesOf = (evs: CalendarEvent[], id: string) => (evs.find((e) => e.id === id)?.recurrence as { dates: string[] }).dates;
    const all: CalendarEvent[] = FASTS.reduce((evs: CalendarEvent[], f: { id: string }) => toggleFast(evs, f.id, '2026-12-21'), []);
    expect(all).toHaveLength(10);
    const every = all.filter((e) => e.id.startsWith('iftar-')).flatMap((e) => datesOf(all, e.id));
    expect(new Set(every).size).toBe(every.length); // un jour qui compte pour deux n'est pas doublé
    // Ramadan 1448, Aïd al-Fitr (9 mars), Aïd al-Adha et les trois jours suivants (16 au 19 mai).
    const banned = (d: string) => (d >= '2027-02-08' && d <= '2027-03-09') || (d >= '2027-05-16' && d <= '2027-05-19');
    expect(every.filter(banned)).toEqual([]);
    expect(datesOf(all, 'iftar-arafat')[0]).toBe('2027-05-15');
    expect(datesOf(all, 'iftar-achoura').slice(0, 2)).toEqual(['2027-06-14', '2027-06-15']);
    expect(datesOf(all, 'iftar-chawwal').slice(0, 6)).toEqual(['2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15']);

    // Retirer un jeûne laisse les autres, leurs jours passés et les réglages de l'utilisateur.
    const mine = all.map((e) => (e.id === 'suhour-lundi-jeudi' ? { ...e, title: 'Mon suhour' } : e));
    const later: CalendarEvent[] = toggleFast(mine, 'blancs', '2027-01-15');
    expect(hasFast(later, 'blancs')).toBe(false);
    expect(later.find((e) => e.id === 'suhour-lundi-jeudi')?.title).toBe('Mon suhour');
    expect(datesOf(later, 'iftar-lundi-jeudi')[0]).toBe(datesOf(all, 'iftar-lundi-jeudi')[0]);
    expect(nextFast(later, '2027-01-15')).toBe('2027-01-18');
    expect(nextFast([], '2027-01-15')).toBeNull();
  });
});
