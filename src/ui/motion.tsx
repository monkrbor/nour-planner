import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable as RNPressable, type PressableProps } from 'react-native';

/** Réglage « Réduire les animations » du téléphone, suivi en direct. */
export let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion = v)).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => (reduceMotion = v));

/**
 * Ressort sans rebond (amortissement critique, réponse ≈ 0,3 s).
 * Part toujours de la valeur affichée : on peut l'interrompre et la relancer à tout moment.
 */
export const spring = (value: Animated.Value, toValue: number) =>
  Animated.spring(value, { toValue, stiffness: 400, damping: 40, mass: 1, useNativeDriver: true });

/** Vibrations réservées aux moments qui comptent : changer de vue, enregistrer, supprimer. */
const safe = (fn: () => Promise<void>) => {
  if (Platform.OS !== 'web') fn().catch(() => {});
};
export const haptic = {
  select: () => safe(() => Haptics.selectionAsync()),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);

/** Pressable de React Native qui s'enfonce légèrement dès qu'on le touche, puis revient en ressort. */
export function Pressable({ style, onPressIn, onPressOut, ...rest }: PressableProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  const to = (v: number) => (reduceMotion ? scale.setValue(1) : spring(scale, v).start());
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        setPressed(true);
        to(0.97);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        to(1);
        onPressOut?.(e);
      }}
      style={[typeof style === 'function' ? style({ pressed }) : style, { transform: [{ scale }] }]}
    />
  );
}
