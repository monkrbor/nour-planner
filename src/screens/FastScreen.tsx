import { useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fastAnswer, fasted, type Done } from '../domain/done';
import { formatLongDate, parseISODate } from '../domain/dates';
import { hijriDay, hijriLabel, hijriMonthDays } from '../domain/hijri';
import type { ISODate } from '../domain/types';
import { fonts, useTheme, type Theme } from '../theme/theme';
import { Pressable } from '../ui/motion';

type Props = {
  done: Done;
  today: ISODate;
  onAnswer: (date: ISODate, yes: boolean) => void;
  onReminders: () => void;
  onClose: () => void;
};

const WEEK = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

/** Suivi du jeûne : un mois hégirien, chaque jour passé se marque « jeûné » ou non, avec le total de l'année. */
export default function FastScreen(p: Props) {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const [month, setMonth] = useState(0); // 0 = mois en cours, -1 = le précédent…
  const [day, setDay] = useState(p.today);

  const days = useMemo(() => hijriMonthDays(p.today, month), [p.today, month]);
  const name = hijriLabel(days[0])!.replace(/^\d+\s+/, '');
  const year = hijriDay(p.today)!.year;
  const count = Object.keys(p.done).filter((d) => d <= p.today && fasted(p.done, d) && hijriDay(d)?.year === year).length;
  const blanks = (parseISODate(days[0]).getDay() + 6) % 7;
  const answer = fastAnswer(p.done, day);
  const go = (n: number) => {
    const next = month + n;
    setMonth(next);
    const list = hijriMonthDays(p.today, next);
    setDay(next === 0 ? p.today : list[0] <= p.today ? list[0] : day);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={p.onClose} presentationStyle="pageSheet">
      <View style={[s.root, { paddingTop: insets.top || 12 }]}>
        <View style={s.topBar}>
          <Pressable onPress={p.onClose} accessibilityRole="button" hitSlop={12} style={s.topBtn}>
            <Text style={s.link}>Fermer</Text>
          </Pressable>
          <Text style={s.topTitle} accessibilityRole="header">Suivi du jeûne</Text>
          <View style={s.topBtn} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom }}>
          <Text style={s.count} accessibilityLiveRegion="polite">
            <Text style={s.countNumber}>{count}</Text> {count > 1 ? 'jours jeûnés' : 'jour jeûné'} en {year}
          </Text>

          <View style={s.monthBar}>
            <Pressable onPress={() => go(-1)} accessibilityRole="button" accessibilityLabel="Mois précédent" hitSlop={8} style={s.arrow}>
              <Text style={s.arrowText}>‹</Text>
            </Pressable>
            <Text style={s.monthName} accessibilityRole="header">{name}</Text>
            <Pressable
              onPress={() => go(1)}
              disabled={month >= 0}
              aria-disabled={month >= 0}
              accessibilityRole="button"
              accessibilityLabel="Mois suivant"
              hitSlop={8}
              style={[s.arrow, month >= 0 && { opacity: 0.3 }]}
            >
              <Text style={s.arrowText}>›</Text>
            </Pressable>
          </View>
          {month < 0 && (
            <Pressable onPress={() => go(-month)} accessibilityRole="button" style={s.back}>
              <Text style={s.link}>Revenir à aujourd'hui</Text>
            </Pressable>
          )}

          <View style={s.grid}>
            {WEEK.map((w) => (
              <Text key={w} style={s.weekday} aria-hidden>{w}</Text>
            ))}
            {Array.from({ length: blanks }, (_, i) => <View key={`v${i}`} style={s.cell} />)}
            {days.map((d, i) => {
              const future = d > p.today;
              const yes = fasted(p.done, d);
              const selected = d === day;
              return (
                <View key={d} style={s.cell}>
                  <Pressable
                    onPress={() => setDay(d)}
                    disabled={future}
                    aria-disabled={future}
                    aria-selected={selected}
                    accessibilityRole="button"
                    accessibilityLabel={`${i + 1} ${name}, ${formatLongDate(d)}${future ? '' : yes ? ', jeûné' : ''}`}
                    style={[s.day, yes && s.dayYes, selected && s.daySelected, future && { opacity: 0.35 }]}
                  >
                    <Text style={[s.dayText, yes && s.dayTextYes, selected && s.dayTextSelected]}>{i + 1}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>

          <View style={s.card}>
            <Text style={s.question} accessibilityRole="header">
              {hijriLabel(day)?.replace(/\s+\d+$/, '')}
              {'\n'}
              {day === p.today ? "As-tu jeûné aujourd'hui ?" : 'As-tu jeûné ce jour-là ?'}
            </Text>
            {[true, false].map((v) => (
              <Pressable
                key={String(v)}
                onPress={() => p.onAnswer(day, v)}
                accessibilityRole="radio"
                aria-checked={answer === v}
                style={({ pressed }) => [s.option, pressed && { opacity: 0.7 }]}
              >
                <View style={[s.radio, answer === v && (v ? s.radioYes : s.radioNo)]}>
                  <Text style={s.radioMark}>{answer === v ? (v ? '✓' : '✕') : ''}</Text>
                </View>
                <Text style={s.optionText}>{v ? 'Oui' : 'Non'}</Text>
              </Pressable>
            ))}
          </View>

          <Pressable onPress={p.onReminders} accessibilityRole="button" style={s.row}>
            <Text style={s.optionText}>Jeûnes et rappels</Text>
            <Text style={s.rowText}>Lundi et jeudi, jours blancs, Arafat…</Text>
          </Pressable>
          <Text style={s.note}>Un iftar coché dans ton agenda compte aussi. Les dates hégiriennes sont calculées : elles peuvent avoir un jour d'écart avec l'annonce de ton pays.</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingBottom: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.accent,
    },
    topBtn: { minHeight: 44, minWidth: 60, justifyContent: 'center', paddingHorizontal: 4 },
    link: { fontFamily: fonts.regular, fontSize: 16, color: t.primary },
    topTitle: { fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.2, color: t.text },
    count: { fontFamily: fonts.regular, fontSize: 17, color: t.textMuted, textAlign: 'center', marginBottom: 12 },
    countNumber: { fontFamily: fonts.bold, fontSize: 32, color: t.primary },
    monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    arrow: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    arrowText: { fontFamily: fonts.bold, fontSize: 28, color: t.primary },
    monthName: { fontFamily: fonts.bold, fontSize: 20, color: t.text },
    back: { alignSelf: 'center', minHeight: 44, justifyContent: 'center' },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
    weekday: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: fonts.regular, fontSize: 13, color: t.textMuted, paddingVertical: 6 },
    cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
    day: { flex: 1, borderRadius: 12, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' },
    dayYes: { backgroundColor: t.primary, borderColor: t.primary },
    daySelected: { borderWidth: 3, borderColor: t.accent },
    dayText: { fontFamily: fonts.regular, fontSize: 17, color: t.text },
    dayTextYes: { fontFamily: fonts.bold, color: t.onPrimary },
    dayTextSelected: { fontFamily: fonts.bold },
    card: { marginTop: 16, borderRadius: 16, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, paddingHorizontal: 16, paddingTop: 16 },
    question: { fontFamily: fonts.bold, fontSize: 19, color: t.text, textAlign: 'center', marginBottom: 8 },
    option: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
    radio: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: t.textMuted, alignItems: 'center', justifyContent: 'center' },
    radioYes: { backgroundColor: t.primary, borderColor: t.primary },
    radioNo: { backgroundColor: t.textMuted, borderColor: t.textMuted },
    radioMark: { fontFamily: fonts.bold, fontSize: 15, color: t.onPrimary },
    optionText: { fontFamily: fonts.regular, fontSize: 18, color: t.text },
    row: { marginTop: 16, minHeight: 56, justifyContent: 'center', borderRadius: 16, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 16 },
    rowText: { fontFamily: fonts.regular, fontSize: 15, color: t.textMuted, marginTop: 2 },
    note: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted, marginTop: 16 },
  });
