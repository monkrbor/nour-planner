export type PrayerId = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export const PRAYER_ORDER: PrayerId[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_LABELS: Record<PrayerId, string> = {
  fajr: 'Fajr',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghreb',
  isha: 'Ichaa',
};

/** Date locale au format YYYY-MM-DD. */
export type ISODate = string;
/** Heure locale au format HH:mm. */
export type HHmm = string;

export type PrayerTimes = Record<PrayerId, HHmm> & { sunrise: HHmm };

export type Recurrence =
  | { kind: 'none' }
  | { kind: 'daily'; until?: ISODate }
  /** 0 = dimanche … 6 = samedi. [1] = « tous les lundis ». */
  | { kind: 'weekly'; weekdays: number[]; until?: ISODate }
  /** Même jour du mois que startDate (les mois sans ce jour sont ignorés). */
  | { kind: 'monthly'; until?: ISODate }
  /** Dates cochées à la main, sans répétition systématique. */
  | { kind: 'dates'; dates: ISODate[] };

export type EventTiming =
  | { type: 'fixed'; time: HHmm }
  | { type: 'prayer'; prayer: PrayerId; position: 'before' | 'after'; offsetMin: number };

export interface OccurrenceOverride {
  title?: string;
  timing?: EventTiming;
  durationMin?: number;
  reminders?: number[];
}

export type OccurrenceException = { deleted: true } | { deleted?: false; override: OccurrenceOverride };

export type EventColor = 'vert' | 'bleu' | 'violet' | 'rose' | 'orange' | 'gris';
export const EVENT_COLORS: EventColor[] = ['vert', 'bleu', 'violet', 'rose', 'orange', 'gris'];

export interface CalendarEvent {
  id: string;
  title: string;
  /** Absent = carte neutre. Commune à toute la série. */
  color?: EventColor;
  /** Suivi activé : l'événement se coche « fait » chaque jour où il a lieu. Commun à toute la série. */
  tracked?: boolean;
  startDate: ISODate;
  timing: EventTiming;
  durationMin: number;
  recurrence: Recurrence;
  /** Minutes avant le début ; 0 = à l'heure exacte. */
  reminders: number[];
  /** Exceptions par date : occurrence supprimée ou modifiée. */
  exceptions?: Record<ISODate, OccurrenceException>;
}

/** Une occurrence concrète, prête à être affichée. */
export interface Occurrence {
  eventId: string;
  date: ISODate;
  title: string;
  color?: EventColor;
  startMin: number; // minutes depuis minuit
  endMin: number;
  timing: EventTiming;
  reminders: number[];
  isRecurring: boolean;
}
