import { hhmmToMin } from './dates';
import { PRAYER_ORDER, type PrayerId, type PrayerTimes } from './types';

/** Prochaine prière après `nowMin` (le Fajr du lendemain si l'Ichaa est passée). */
export function nextPrayer(times: PrayerTimes, nowMin: number): { id: PrayerId; atMin: number; tomorrow: boolean } {
  for (const id of PRAYER_ORDER) {
    const at = hhmmToMin(times[id]);
    if (at > nowMin) return { id, atMin: at, tomorrow: false };
  }
  return { id: 'fajr', atMin: hhmmToMin(times.fajr), tomorrow: true };
}
