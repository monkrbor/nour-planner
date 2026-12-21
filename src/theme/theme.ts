import { useColorScheme } from 'react-native';
import { darkTheme, lightTheme, type Theme } from './colors';

export { darkTheme, lightTheme, type Theme };

/** Une seule police : Atkinson Hyperlegible (conçue pour la lisibilité). */
export const fonts = {
  regular: 'AtkinsonHyperlegible_400Regular',
  bold: 'AtkinsonHyperlegible_700Bold',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}
