import { useColorScheme } from 'react-native';
import type { EventColor, PrayerId } from '../domain/types';

export interface Theme {
  dark: boolean;
  bg: string; // fond crème
  surface: string; // cartes d'événement
  text: string;
  textMuted: string;
  border: string;
  hourLine: string;
  primary: string; // vert profond : actions principales
  onPrimary: string;
  accent: string; // doré discret : liserés uniquement
  now: string; // ligne « maintenant »
  prayer: Record<PrayerId, { bg: string; text: string; edge: string }>;
  /** Couleurs d'événement : fond teinté (le texte reste `text`, contraste ≥ 4,5:1) et liseré/pastille (≥ 3:1). */
  event: Record<EventColor, { bg: string; edge: string; label: string }>;
}

const EVENT_LABELS: Record<EventColor, string> = {
  vert: 'Vert', bleu: 'Bleu', violet: 'Violet', rose: 'Rose', orange: 'Orange', gris: 'Gris',
};

// Tous les couples texte/fond ci-dessous respectent un contraste ≥ 4,5:1 (WCAG AA).
export const lightTheme: Theme = {
  dark: false,
  bg: '#FBF7EE',
  surface: '#FFFFFF',
  text: '#1E2A24',
  textMuted: '#55605A',
  border: '#E6DFCF',
  hourLine: '#ECE5D6',
  primary: '#1F5B45',
  onPrimary: '#FFFFFF',
  accent: '#B8955A',
  now: '#B4472F',
  prayer: {
    fajr: { bg: '#DCE8F2', text: '#1E3446', edge: '#7C9DB8' },
    dhuhr: { bg: '#F4EBD2', text: '#4A3A12', edge: '#C4A458' },
    asr: { bg: '#F6E0C8', text: '#4E2F12', edge: '#C98A4B' },
    maghrib: { bg: '#F3D9D3', text: '#4D2219', edge: '#C47A68' },
    isha: { bg: '#DDDCEF', text: '#262451', edge: '#8582BC' },
  },
  event: {
    vert: { bg: '#E2F0E8', edge: '#2E7D5B', label: EVENT_LABELS.vert },
    bleu: { bg: '#E1ECF7', edge: '#2F6DA8', label: EVENT_LABELS.bleu },
    violet: { bg: '#ECE5F5', edge: '#7350A8', label: EVENT_LABELS.violet },
    rose: { bg: '#F8E3EA', edge: '#B23C66', label: EVENT_LABELS.rose },
    orange: { bg: '#FBE9D9', edge: '#B4621A', label: EVENT_LABELS.orange },
    gris: { bg: '#ECEBE8', edge: '#6B6F6C', label: EVENT_LABELS.gris },
  },
};

export const darkTheme: Theme = {
  dark: true,
  bg: '#14181A',
  surface: '#1E2427',
  text: '#ECE8DF',
  textMuted: '#A9B0AC',
  border: '#2E3639',
  hourLine: '#252C2F',
  primary: '#6FBF9A',
  onPrimary: '#0E1F17',
  accent: '#C9A86E',
  now: '#E88A72',
  prayer: {
    fajr: { bg: '#22344A', text: '#DCE8F2', edge: '#7C9DB8' },
    dhuhr: { bg: '#3A3220', text: '#F4EBD2', edge: '#C4A458' },
    asr: { bg: '#40301F', text: '#F6E0C8', edge: '#C98A4B' },
    maghrib: { bg: '#43282A', text: '#F3D9D3', edge: '#C47A68' },
    isha: { bg: '#2A2946', text: '#DDDCEF', edge: '#8582BC' },
  },
  event: {
    vert: { bg: '#1D3329', edge: '#5FC195', label: EVENT_LABELS.vert },
    bleu: { bg: '#1C2C3D', edge: '#6FA8E0', label: EVENT_LABELS.bleu },
    violet: { bg: '#2B2440', edge: '#AE91E0', label: EVENT_LABELS.violet },
    rose: { bg: '#3A2029', edge: '#E883A6', label: EVENT_LABELS.rose },
    orange: { bg: '#3A2A1B', edge: '#E8A060', label: EVENT_LABELS.orange },
    gris: { bg: '#2A2E30', edge: '#A3A9A6', label: EVENT_LABELS.gris },
  },
};

/** Une seule police : Atkinson Hyperlegible (conçue pour la lisibilité). */
export const fonts = {
  regular: 'AtkinsonHyperlegible_400Regular',
  bold: 'AtkinsonHyperlegible_700Bold',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}
