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
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0]; // lundi d'abord
const WEEKDAY_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
// shortcut: dates cochées sur 4 semaines seulement ; passer à un mini-calendrier mensuel avec la vue mois.
const PICKABLE_DAYS = 28;

type When = 'fixed' | 'before' | 'after';
type RepeatKind = Draft['recurrence']['kind'];

export default function EventForm({ event, date, prayer: presetPrayer, done, onToggleDone, onSave, onDelete, onClose }: Props) {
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
  const [when, setWhen] = useState<When>(t ? (t.type === 'fixed' ? 'fixed' : t.position) : 'after');
  const [time, setTime] = useState(t?.type === 'fixed' ? t.time : '18:00');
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
  const [tracked, setTracked] = useState(!!event?.tracked);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const editing = !!event;
  const recurring = editing && isRecurring(event.recurrence);
  const seriesFields = !recurring || scope === 'series';
  const startDate = editing && seriesFields ? event.startDate : date;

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
            <Section title="Appliquer à" s={s}>
              <Chips s={s}>
                <Chip s={s} label="Cet événement seulement" on={scope === 'occurrence'} onPress={() => setScope('occurrence')} />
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

          <Text style={s.dateLine}>{capitalize(formatLongDate(editing && seriesFields ? event.startDate : date))}</Text>

          <Section title="Quand" s={s}>
            <Chips s={s}>
              <Chip s={s} label="Après une prière" on={when === 'after'} onPress={() => setWhen('after')} />
              <Chip s={s} label="Avant une prière" on={when === 'before'} onPress={() => setWhen('before')} />
              <Chip s={s} label="Heure fixe" on={when === 'fixed'} onPress={() => setWhen('fixed')} />
            </Chips>
            {when === 'fixed' && Platform.OS === 'web' ? (
              // Sélecteur d'heure du téléphone (react-native-web n'en a pas).
              createElement('input', {
                type: 'time',
                value: normalizeHHmm(time) ?? '',
                onChange: (e: { target: { value: string } }) => setTime(e.target.value),
                'aria-label': 'Heure',
                style: {
                  ...StyleSheet.flatten([s.input, s.timeInput]), width: 130, height: 48, boxSizing: 'border-box',
                  borderStyle: 'solid', paddingLeft: 12, paddingRight: 12, colorScheme: theme.dark ? 'dark' : 'light',
                },
              })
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

          <Section title="Durée" s={s}>
            <Chips s={s}>
              {DURATIONS.map((d) => (
                <Chip key={d} s={s} label={formatDuration(d)} on={duration === d} onPress={() => setDuration(d)} />
              ))}
            </Chips>
          </Section>

          {seriesFields && (
            <Section title="Répétition" s={s}>
              <Chips s={s}>
                <Chip s={s} label="Aucune" on={repeat === 'none'} onPress={() => setRepeat('none')} />
                <Chip s={s} label="Tous les jours" on={repeat === 'daily'} onPress={() => setRepeat('daily')} />
                <Chip s={s} label="Certains jours" on={repeat === 'weekly'} onPress={() => setRepeat('weekly')} />
                <Chip s={s} label="Tous les mois" on={repeat === 'monthly'} onPress={() => setRepeat('monthly')} />
                <Chip s={s} label="Dates précises" on={repeat === 'dates'} onPress={() => setRepeat('dates')} />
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
            </Section>
          )}

          {more ? (
            <>
              <Section title="Rappels" s={s}>
                <Chips s={s}>
                  {REMINDERS.map((m) => (
                    <Chip key={m} s={s} label={m === 0 ? "À l'heure" : `${m} min avant`} on={reminders.includes(m)} onPress={() => setReminders(toggle(reminders, m))} checkbox />
                  ))}
                </Chips>
              </Section>

              <Section title="Suivi" s={s}>
                <Chips s={s}>
                  <Chip s={s} label={tracked ? '✓ Suivi activé' : 'Activer le suivi'} on={tracked} onPress={() => setTracked(!tracked)} checkbox />
                </Chips>
                <Text style={s.hint}>
                  Tu pourras cocher si c'est fait et le voir dans ton calendrier.{recurring ? ' Vaut pour toute la série.' : ''}
                </Text>
              </Section>

              {seriesFields && (
                <Section title="Couleur" s={s}>
                  <View style={s.chips}>
                    {[undefined, ...EVENT_COLORS].map((c) => {
                      const on = color === c;
                      return (
                        <Pressable
                          key={c ?? 'aucune'}
                          onPress={() => setColor(c)}
                          accessibilityRole="radio"
                          accessibilityLabel={c ? theme.event[c].label : 'Aucune couleur'}
                          accessibilityState={{ selected: on }}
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
                </Section>
              )}
            </>
          ) : (
            <Pressable onPress={() => setMore(true)} accessibilityRole="button" style={s.more}>
              <Text style={s.moreText}>Rappels, suivi, couleur</Text>
              <Text style={s.moreHint}>
                {[
                  reminders.length ? [...reminders].sort((a, b) => b - a).map((m) => (m === 0 ? "à l'heure" : `${m} min avant`)).join(', ') : 'aucun rappel',
                  tracked && 'suivi activé',
                ].filter(Boolean).join(' · ')}
              </Text>
            </Pressable>
          )}

          {error && (
            <Text style={s.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">
              {error}
            </Text>
          )}

          <Pressable onPress={submit} accessibilityRole="button" style={({ pressed }) => [s.primary, pressed && { opacity: 0.85 }]}>
            <Text style={s.primaryText}>Enregistrer</Text>
          </Pressable>

          {editing && (
            <Pressable
              onPress={() => onDelete(recurring ? scope : 'series')}
              accessibilityRole="button"
              style={({ pressed }) => [s.danger, pressed && { opacity: 0.7 }]}
            >
              <Text style={s.dangerText}>
                {recurring ? (scope === 'series' ? 'Supprimer toute la série' : 'Supprimer cet événement seulement') : 'Supprimer'}
              </Text>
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

function Chips({ children, s }: { children: ReactNode; s: S }) {
  return <View style={s.chips}>{children}</View>;
}

function Chip({ label, on, onPress, s, checkbox }: { label: string; on: boolean; onPress: () => void; s: S; checkbox?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={checkbox ? 'checkbox' : 'radio'}
      accessibilityState={checkbox ? { checked: on } : { selected: on }}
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
    more: { minHeight: 56, marginBottom: 16, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: t.border, justifyContent: 'center' },
    moreText: { fontFamily: fonts.bold, fontSize: 15, color: t.primary },
    moreHint: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted, marginTop: 2 },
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
