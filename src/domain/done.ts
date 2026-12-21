import { addDays } from './dates';
import type { ISODate } from './types';

/** Ce qui a été coché, par jour : id d'événement ou « prayer:fajr ». */
export type Done = Record<ISODate, string[]>;

/** Remplace ce qui est coché le jour `date`, en oubliant ce qui a plus de 400 jours. */
function setDay(done: Done, date: ISODate, change: (ids: string[]) => string[], today: ISODate): Done {
  const limit = addDays(today, -400);
  const next: Done = {};
  for (const [d, ids] of Object.entries(done)) if (d >= limit) next[d] = ids;
  const ids = change(next[date] ?? []);
  if (ids.length) next[date] = ids;
  else delete next[date];
  return next;
}

/** Coche ou décoche `id` le jour `date`. */
export const toggleDone = (done: Done, date: ISODate, id: string, today: ISODate): Done =>
  setDay(done, date, (ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]), today);

/** Jeûne marqué dans le suivi ; un iftar coché (Ramadan ou jeûne choisi) compte aussi. */
const FASTED = 'jeune';
const NOT_FASTED = 'jeune-non';
const isFast = (id: string) => id === FASTED || id === 'iftar' || id.startsWith('iftar-');
export const fasted = (done: Done, date: ISODate) => !!done[date]?.some(isFast);
/** Réponse donnée pour ce jour : true, false, ou null si rien n'est noté. */
export const fastAnswer = (done: Done, date: ISODate): boolean | null =>
  fasted(done, date) ? true : done[date]?.includes(NOT_FASTED) ? false : null;

/** Réponse à « As-tu jeûné ce jour-là ? ». « Non » décoche aussi l'iftar de ce jour. */
export const setFasted = (done: Done, date: ISODate, yes: boolean, today: ISODate): Done =>
  setDay(done, date, (ids) => [...ids.filter((x) => !isFast(x) && x !== NOT_FASTED), yes ? FASTED : NOT_FASTED], today);

/** Fois de suite où `id` a été fait, sur les jours où il a lieu. Pas encore fait aujourd'hui : la série continue. */
export function streak(done: Done, id: string, today: ISODate, occurs: (d: ISODate) => boolean): number {
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const d = addDays(today, -i);
    if (!occurs(d)) continue;
    if (done[d]?.includes(id)) n++;
    else if (i > 0) break;
  }
  return n;
}
