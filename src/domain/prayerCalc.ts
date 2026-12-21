import { CalculationMethod, CalculationParameters, Coordinates, PrayerTimes as AdhanTimes } from 'adhan';
import type { MawaqitCalendar } from '../data/mawaqit';
import { minToHHmm, parseISODate } from './dates';
import type { ISODate, PrayerId, PrayerTimes } from './types';

/** Calcul de secours (ville ou position), méthode choisie d'après le pays : l'utilisateur ne règle jamais de degrés. */
const METHODS = {
  uoif: () => new CalculationParameters('Other', 12, 12),
  mwl: CalculationMethod.MuslimWorldLeague,
  ummalqura: CalculationMethod.UmmAlQura,
};

export type MethodId = keyof typeof METHODS;

export function methodForCountry(isoCode?: string | null): MethodId {
  const c = (isoCode ?? '').toUpperCase();
  if (['FR', 'BE', 'CH', 'LU', 'MC'].includes(c)) return 'uoif';
  if (c === 'SA') return 'ummalqura';
  return 'mwl';
}

export interface MosqueSettings {
  /** « Grande Mosquée de Paris » ou « Lyon, France ». */
  name: string;
  lat: number;
  lng: number;
  method: MethodId;
  /** Présents quand les horaires viennent de Mawaqit. */
  slug?: string;
  calendar?: MawaqitCalendar;
  /** AAAA-MM de la dernière lecture Mawaqit, pour la mise à jour mensuelle. */
  fetchedMonth?: string;
  /** false tant que l'utilisateur n'a rien choisi. */
  configured?: boolean;
  /** Minutes entre l'adhan et l'iqama, réglées à la main : la page Mawaqit ne les donne plus. Perdues au changement de lieu. */
  iqama?: Partial<Record<PrayerId, number>>;
}

export const DEFAULT_MOSQUE: MosqueSettings = { name: 'Paris (par défaut)', lat: 48.8566, lng: 2.3522, method: 'uoif' };

export function computeTimes(m: MosqueSettings, date: ISODate): PrayerTimes {
  const [, month, day] = date.split('-').map(Number);
  // shortcut: le calendrier Mawaqit est celui de l'année en cours ; une date d'une autre année reprend le même jour (écart d'1 h possible autour du changement d'heure).
  const row = m.calendar?.[month - 1]?.[String(day)];
  if (row) return { fajr: row[0], sunrise: row[1], dhuhr: row[2], asr: row[3], maghrib: row[4], isha: row[5] };

  // `?? uoif` : anciens réglages enregistrés avec une méthode retirée.
  const params = (METHODS[m.method] ?? METHODS.uoif)();
  const t = new AdhanTimes(new Coordinates(m.lat, m.lng), parseISODate(date), params);
  const hhmm = (d: Date) => minToHHmm(d.getHours() * 60 + d.getMinutes());
  return {
    fajr: hhmm(t.fajr),
    sunrise: hhmm(t.sunrise),
    dhuhr: hhmm(t.dhuhr),
    asr: hhmm(t.asr),
    maghrib: hhmm(t.maghrib),
    isha: hhmm(t.isha),
  };
}
