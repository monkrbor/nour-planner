import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { DEFAULT_MOSQUE, type MosqueSettings } from '../domain/prayerCalc';
import type { Done } from '../domain/done';
import type { CalendarEvent } from '../domain/types';

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/**
 * Valeur gardée sur l'appareil (localStorage sur le web). null tant qu'elle n'est pas chargée.
 * shortcut: une clé JSON par donnée ; passer à SQLite avec la synchro multi-appareils.
 */
function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((raw) => {
        try {
          setValue(raw ? JSON.parse(raw) : initial);
        } catch {
          // Données illisibles : on les met de côté au lieu de les écraser.
          AsyncStorage.setItem(`${key}.illisible.${Date.now()}`, raw ?? '');
          setValue(initial);
        }
      })
      .catch(() => setValue(initial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function update(fn: (prev: T) => T) {
    setValue((prev) => {
      if (prev === null) return prev; // pas encore chargé : ne jamais écraser la sauvegarde
      const next = fn(prev);
      AsyncStorage.setItem(key, JSON.stringify(next)).catch((e) => console.warn('Sauvegarde impossible', e));
      return next;
    });
  }

  return [value, update] as const;
}

export const useEvents = () => useStored<CalendarEvent[]>('nour.events.v1', []);
export const useMosque = () => useStored<MosqueSettings>('nour.mosque.v1', DEFAULT_MOSQUE);
export const useDone = () => useStored<Done>('nour.done.v1', {});
/** Proposition Ramadan et Jumu'a déjà acceptée ou refusée. */
export const useIslamicAsked = () => useStored<boolean>('nour.islamic.v1', false);
