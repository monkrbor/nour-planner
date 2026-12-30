import { createElement, useMemo, useState, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../ui/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  addDays, capitalize, formatDuration, formatLongDate, formatShortDate, normalizeHHmm, parseISODate,
} from '../domain/dates';
import { validateDraft, type Draft } from '../domain/draft';
import { isRecurring } from '../domain/recurrence';
import {
  EVENT_COLORS, PRAYER_LABELS, PRAYER_ORDER, type CalendarEvent, type EventColor, type ISODate, type PrayerId,
} from '../domain/types';
import { fonts, useTheme, type Theme } from '../theme/theme';

export type Scope = 'occurrence' | 'series';

type Props = {
  /** Absent = création. */
  event?: CalendarEvent;
  /** Jour touché (modification) ou jour affiché (création). */
  date: ISODate;
  /** Prière touchée sur la timeline : pré-sélectionnée en création. */
  prayer?: PrayerId;
  /** Heure touchée sur la timeline (création). */
  time?: string;
  /** Fait ce jour-là ? Absent si l'événement n'est pas suivi ou si le jour n'est pas encore venu. */
  done?: boolean;
  onToggleDone: () => void;
  onSave: (draft: Draft, scope: Scope) => void;
  onDelete: (scope: Scope) => void;
  onClose: () => void;
};

const DURATIONS = [15, 30, 45, 60, 90, 120];
const OFFSETS = [0, 10, 15, 30];
const REMINDERS = [0, 5, 10, 15, 30, 60];
const before = (m: number) => `${formatDuration(m)} avant`;
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0]; // lundi d'abord
const WEEKDAY_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
// shortcut: dates cochées sur 4 semaines seulement ; passer à un mini-calendrier mensuel avec la vue mois.
const PICKABLE_DAYS = 28;

type When = 'fixed' | 'before' | 'after';
type RepeatKind = Draft['recurrence']['kind'];

const REPEATS: Record<RepeatKind, string> = {
  none: 'Jamais', daily: 'Tous les jours', weekly: 'Certains jours', monthly: 'Tous les mois', dates: 'Dates précises',
};

export default function EventForm({ event, date, prayer: presetPrayer, time: presetTime, done, onToggleDone, onSave, onDelete, onClose }: Props) {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  // Valeurs de l'occurrence touchée (exception comprise), sinon valeurs par défaut.
  const ex = event?.exceptions?.[date];
  const init = { ...event, ...(ex && !ex.deleted ? ex.override : {}) };
  const t = init.timing;
  const rec = event?.recurrence ?? { kind: 'none' as const };

  const [scope, setScope] = useState<Scope>('occurrence');
  const [title, setTitle] = useState(init.title ?? '');
  const [when, setWhen] = useState<When>(t ? (t.type === 'fixed' ? 'fixed' : t.position) : presetTime ? 'fixed' : 'after');
  const [time, setTime] = useState(t?.type === 'fixed' ? t.time : (presetTime ?? '18:00'));
  const [prayer, setPrayer] = useState<PrayerId>(t?.type === 'prayer' ? t.prayer : (presetPrayer ?? 'maghrib'));
  const [offset, setOffset] = useState(t?.type === 'prayer' ? t.offsetMin : 0);
  const [duration, setDuration] = useState(init.durationMin ?? 30);
  const [reminders, setReminders] = useState<number[]>(init.reminders ?? [10, 0]);
  const [repeat, setRepeat] = useState<RepeatKind>(rec.kind);
  const [weekdays, setWeekdays] = useState<number[]>(
    rec.kind === 'weekly' ? rec.weekdays : [parseISODate(date).getDay()],
  );
  const [dates, setDates] = useState<ISODate[]>(rec.kind === 'dates' ? rec.dates : [date]);
  const [color, setColor] = useState<EventColor | undefined>(event?.color);
  const [tracked, setTracked] = useState(event ? !!event.tracked : true); // un nouvel événement se coche d'office
  const [open, setOpen] = useState<string | null>(null); // ligne dépliée
  const [error, setError] = useState<string | null>(null);

  const editing = !!event;
  const recurring = editing && isRecurring(event.recurrence);
  const seriesFields = !recurring || scope === 'series';
  const [startDate, setStartDate] = useState(editing ? event.startDate : date);

  function changeDay(d: ISODate) {
    if (!d) return; // champ vidé
    setStartDate(d);
    if (repeat !== 'weekly') setWeekdays([parseISODate(d).getDay()]);
    setDates(repeat === 'dates' ? dates.filter((x) => x >= d) : [d]);
  }

  // Sélecteurs d'heure et de date du téléphone (react-native-web n'en a pas).
  const picker = (type: 'time' | 'date', value: string, onChange: (v: string) => void, label: string) =>
    createElement('input', {
      type,
      value,
      onChange: (e: { target: { value: string } }) => onChange(e.target.value),
      'aria-label': label,
      style: {
        ...StyleSheet.flatten([s.input, s.timeInput]), width: type === 'time' ? 130 : 180, height: 48, boxSizing: 'border-box',
        borderStyle: 'solid', paddingLeft: 12, paddingRight: 12, colorScheme: theme.dark ? 'dark' : 'light',
      },
    });

  function buildDraft(): Draft {
    const recurrence: Draft['recurrence'] =
      repeat === 'weekly'
        ? { kind: 'weekly', weekdays }
        : repeat === 'dates'
          ? { kind: 'dates', dates: [...dates].sort() }
          : { kind: repeat };
    return {
      title: title.trim(),
      color,
      tracked,
      startDate,
      timing:
        when === 'fixed'
          ? { type: 'fixed', time: normalizeHHmm(time) ?? time }
          : { type: 'prayer', prayer, position: when, offsetMin: offset },
      durationMin: duration,
      recurrence: seriesFields ? recurrence : event!.recurrence,
      reminders: [...reminders].sort((a, b) => b - a),
    };
  }

  function submit() {
    const draft = buildDraft();
    const err = validateDraft(draft);
    if (err) return setError(err);
    onSave(draft, recurring ? scope : 'series');
  }

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const line = (title: string) => ({ title, s, open: open === title, onPress: () => setOpen(open === title ? null : title) });
  const art = (p: PrayerId) => (/^[AEIOUÉÈ]/i.test(PRAYER_LABELS[p]) ? "l'" : 'le ');

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <View style={[s.root, { paddingTop: insets.top || 12 }]}>
        <View style={s.topBar}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12} style={s.topBtn}>
            <Text style={s.topBtnText}>Annuler</Text>
          </Pressable>
          <Text style={s.topTitle} accessibilityRole="header">
            {editing ? "Modifier l'événement" : 'Nouvel événement'}
          </Text>
          <Pressable onPress={submit} accessibilityRole="button" hitSlop={12} style={s.topBtn}>
            <Text style={[s.topBtnText, s.bold]}>Enregistrer</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={[s.body, { paddingBottom: 40 + insets.bottom }]} keyboardShouldPersistTaps="handled">
          {done !== undefined && (
            <Section title={capitalize(formatLongDate(date))} s={s}>
              <Chips s={s}>
                <Chip s={s} label={done ? '✓ Fait' : 'Marquer comme fait'} on={done} onPress={onToggleDone} checkbox />
              </Chips>
            </Section>
          )}

          {recurring && (
            <Section title="Modifier" s={s}>
              <Chips s={s}>
                <Chip s={s} label="Ce jour seulement" on={scope === 'occurrence'} onPress={() => setScope('occurrence')} />
                <Chip s={s} label="Toute la série" on={scope === 'series'} onPress={() => setScope('series')} />
              </Chips>
            </Section>
          )}

          <Section title="Titre" s={s}>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Ex. Sport, Coran, Courses…"
              placeholderTextColor={theme.textMuted}
              style={s.input}
              accessibilityLabel="Titre"
              autoFocus={!editing}
              returnKeyType="done"
            />
          </Section>

          <Section title={repeat !== 'none' && seriesFields ? 'Premier jour' : 'Jour'} s={s}>
            <Text style={s.dateLine}>{capitalize(formatLongDate(seriesFields ? startDate : date))}</Text>
            {seriesFields && Platform.OS === 'web' && picker('date', startDate, changeDay, 'Jour')}
          </Section>

          <Section title="Quand" s={s}>
            <Chips s={s}>
              <Chip s={s} label="Après prière" on={when === 'after'} onPress={() => setWhen('after')} />
              <Chip s={s} label="Avant prière" on={when === 'before'} onPress={() => setWhen('before')} />
              <Chip s={s} label="Heure fixe" on={when === 'fixed'} onPress={() => setWhen('fixed')} />
            </Chips>
            {when === 'fixed' && Platform.OS === 'web' ? (
              picker('time', normalizeHHmm(time) ?? '', setTime, 'Heure')
            ) : when === 'fixed' ? (
              <TextInput
                value={time}
                onChangeText={setTime}
                onBlur={() => setTime((v) => normalizeHHmm(v) ?? v)}
                placeholder="18:30"
                placeholderTextColor={theme.textMuted}
                style={[s.input, s.timeInput]}
                accessibilityLabel="Heure, par exemple 18:30"
                keyboardType="numbers-and-punctuation"
                maxLength={5}
              />
            ) : (
              <>
                <Chips s={s}>
                  {PRAYER_ORDER.map((p) => (
                    <Chip key={p} s={s} label={PRAYER_LABELS[p]} on={prayer === p} onPress={() => setPrayer(p)} />
                  ))}
                </Chips>
                <Text style={s.hint}>
                  {when === 'after' ? 'Commence' : 'Se termine'}{' '}
                  {offset === 0 ? (when === 'after' ? 'juste après' : 'juste avant') : `${offset} min ${when === 'after' ? 'après' : 'avant'}`}{' '}
                  {art(prayer)}{PRAYER_LABELS[prayer]}
                </Text>
                <Chips s={s}>
                  {OFFSETS.map((o) => (
                    <Chip key={o} s={s} label={o === 0 ? (when === 'after' ? 'Juste après' : 'Juste avant') : `${o} min`} on={offset === o} onPress={() => setOffset(o)} />
                  ))}
                </Chips>
              </>
            )}
          </Section>

          <View style={s.lines}>
            <Line {...line('Durée')} value={formatDuration(duration)}>
              <Chips s={s}>
                {DURATIONS.map((d) => (
                  <Chip key={d} s={s} label={formatDuration(d)} on={duration === d} onPress={() => setDuration(d)} />
                ))}
              </Chips>
            </Line>

            {seriesFields && (
              <Line
                {...line('Répéter')}
                value={
                  repeat === 'weekly' ? WEEKDAYS.filter((d) => weekdays.includes(d)).map((d) => WEEKDAY_LABELS[d]).join(', ') || 'Choisis un jour'
                  : repeat === 'dates' ? `${dates.length} date${dates.length > 1 ? 's' : ''}`
                  : REPEATS[repeat]
                }
              >
                <Chips s={s}>
                  {(Object.keys(REPEATS) as RepeatKind[]).map((k) => (
                    <Chip key={k} s={s} label={REPEATS[k]} on={repeat === k} onPress={() => setRepeat(k)} />
                  ))}
                </Chips>
                {repeat === 'weekly' && (
                  <Chips s={s}>
                    {WEEKDAYS.map((d) => (
                      <Chip key={d} s={s} label={WEEKDAY_LABELS[d]} on={weekdays.includes(d)} onPress={() => setWeekdays(toggle(weekdays, d))} checkbox />
                    ))}
                  </Chips>
                )}
                {repeat === 'dates' && (
                  <Chips s={s}>
                    {Array.from({ length: PICKABLE_DAYS }, (_, i) => addDays(startDate, i)).map((d) => (
                      <Chip key={d} s={s} label={formatShortDate(d)} on={dates.includes(d)} onPress={() => setDates(toggle(dates, d))} checkbox />
                    ))}
                  </Chips>
                )}
              </Line>
            )}

            <Line
              {...line('Rappel')}
              value={[...reminders].sort((a, b) => b - a).map((m) => (m === 0 ? "à l'heure" : before(m))).join(', ') || 'Aucun'}
            >
              <Chips s={s}>
                {[...new Set([...REMINDERS, ...(init.reminders ?? [])])].map((m) => (
                  <Chip key={m} s={s} label={m === 0 ? "À l'heure" : before(m)} on={reminders.includes(m)} onPress={() => setReminders(toggle(reminders, m))} checkbox />
                ))}
              </Chips>
            </Line>

            {seriesFields && (
              <Line {...line('Couleur')} value={color ? theme.event[color].label : 'Aucune'}>
                <View style={s.chips}>
                  {[undefined, ...EVENT_COLORS].map((c) => {
                    const on = color === c;
                    return (
                      <Pressable
                        key={c ?? 'aucune'}
                        onPress={() => setColor(c)}
                        accessibilityRole="radio"
                        accessibilityLabel={c ? theme.event[c].label : 'Aucune couleur'}
                        aria-checked={on}
                        style={({ pressed }) => [
                          s.swatch,
                          { backgroundColor: c ? theme.event[c].edge : theme.surface },
                          on && s.swatchOn,
                          pressed && { opacity: 0.7 },
                        ]}
                      >
                        <Text style={[s.swatchMark, { color: c ? theme.bg : theme.textMuted }]}>{on ? '✓' : c ? '' : '∅'}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Line>
            )}

            <Pressable onPress={() => setTracked(!tracked)} accessibilityRole="checkbox" aria-checked={!tracked} style={s.lineHead}>
              <Text style={s.lineTitle}>Enlever le rond à cocher</Text>
              <Text style={[s.lineValue, !tracked && { color: theme.primary, fontFamily: fonts.bold }]}>{tracked ? 'Non' : '✓ Oui'}</Text>
            </Pressable>
          </View>

          {error && (
            <Text style={s.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">
              {error}
            </Text>
          )}

          <Pressable onPress={submit} accessibilityRole="button" style={({ pressed }) => [s.primary, pressed && { opacity: 0.85 }]}>
            <Text style={s.primaryText}>Enregistrer</Text>
          </Pressable>

          {editing && (
            <Pressable onPress={() => onDelete(recurring ? 'occurrence' : 'series')} accessibilityRole="button" style={({ pressed }) => [s.danger, pressed && { opacity: 0.7 }]}>
              <Text style={s.dangerText}>{recurring ? 'Supprimer ce jour seulement' : 'Supprimer'}</Text>
            </Pressable>
          )}
          {recurring && (
            <Pressable
              onPress={() => {
                if (Platform.OS !== 'web' || window.confirm(`Supprimer toute la série « ${event.title} » ?`)) onDelete('series');
              }}
              accessibilityRole="button"
              style={({ pressed }) => [s.danger, pressed && { opacity: 0.7 }]}
            >
              <Text style={s.dangerText}>Supprimer toute la série</Text>
            </Pressable>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

type S = ReturnType<typeof makeStyles>;

function Section({ title, children, s }: { title: string; children: ReactNode; s: S }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

/** Réglage sur une ligne : sa valeur, et les choix quand on la touche. */
function Line({ title, value, open, onPress, children, s }: { title: string; value: string; open: boolean; onPress: () => void; children: ReactNode; s: S }) {
  return (
    <View style={s.line}>
      <Pressable onPress={onPress} accessibilityRole="button" aria-expanded={open} style={s.lineHead}>
        <Text style={s.lineTitle}>{title}</Text>
        <Text style={s.lineValue} numberOfLines={1}>{value}</Text>
        <Text style={[s.lineArrow, open && { transform: [{ rotate: '90deg' }] }]}>›</Text>
      </Pressable>
      {open && <View style={s.lineBody}>{children}</View>}
    </View>
  );
}

function Chips({ children, s }: { children: ReactNode; s: S }) {
  return <View style={s.chips}>{children}</View>;
}

function Chip({ label, on, onPress, s, checkbox }: { label: string; on: boolean; onPress: () => void; s: S; checkbox?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={checkbox ? 'checkbox' : 'radio'}
      aria-checked={on}
      style={({ pressed }) => [s.chip, on && s.chipOn, pressed && { opacity: 0.7 }]}
    >
      <Text style={[s.chipText, on && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    bold: { fontFamily: fonts.bold },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingBottom: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.accent,
    },
    topBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
    topBtnText: { fontFamily: fonts.regular, fontSize: 16, color: t.primary },
    topTitle: { fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.2, color: t.text },
    body: { padding: 16, gap: 4 },
    dateLine: { fontFamily: fonts.regular, fontSize: 15, color: t.textMuted, marginBottom: 4 },
    section: { marginBottom: 16 },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 15, color: t.text, marginBottom: 8 },
    input: {
      minHeight: 48,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 10,
      backgroundColor: t.surface,
      paddingHorizontal: 12,
      fontFamily: fonts.regular,
      fontSize: 17,
      color: t.text,
    },
    timeInput: { marginTop: 10, width: 110, textAlign: 'center' },
    hint: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted, marginTop: 10, marginBottom: 6 },
    lines: { marginBottom: 20, borderRadius: 12, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface },
    line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border },
    lineHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingHorizontal: 14 },
    lineTitle: { fontFamily: fonts.bold, fontSize: 16, color: t.text },
    lineValue: { flex: 1, textAlign: 'right', fontFamily: fonts.regular, fontSize: 15, color: t.textMuted },
    lineArrow: { fontSize: 22, lineHeight: 24, color: t.primary, width: 16, textAlign: 'center' },
    lineBody: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
    chip: {
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: t.surface,
      justifyContent: 'center',
    },
    chipOn: { backgroundColor: t.primary, borderColor: t.primary },
    swatch: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchOn: { borderWidth: 3, borderColor: t.text },
    swatchMark: { fontFamily: fonts.bold, fontSize: 18 },
    chipText: { fontFamily: fonts.regular, fontSize: 15, color: t.text },
    chipTextOn: { fontFamily: fonts.bold, color: t.onPrimary },
    error: { fontFamily: fonts.bold, fontSize: 15, color: t.now, marginBottom: 12 },
    primary: { minHeight: 52, borderRadius: 12, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' },
    primaryText: { fontFamily: fonts.bold, fontSize: 17, color: t.onPrimary },
    danger: { minHeight: 48, marginTop: 12, alignItems: 'center', justifyContent: 'center' },
    dangerText: { fontFamily: fonts.bold, fontSize: 16, color: t.now },
  });
