import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../ui/motion';

import { occurrencesForDay, timingLabel } from '../domain/anchoring';
import { addDays, capitalize, formatLongDate, formatShortDate, minToHHmm, MONTHS, parseISODate, startOfWeek } from '../domain/dates';
import { occurrenceOn } from '../domain/recurrence';
import { PRAYER_LABELS, PRAYER_ORDER, type CalendarEvent, type ISODate, type PrayerTimes } from '../domain/types';
import { fonts, useTheme, type Theme } from '../theme/theme';

export type ViewId = 'jour' | 'semaine' | 'mois' | 'annee';

type Props = {
  view: Exclude<ViewId, 'jour'>;
  date: ISODate;
  today: ISODate;
  events: CalendarEvent[];
  isDone: (eventId: string, d: ISODate) => boolean;
  onToggleDone: (eventId: string, d: ISODate) => void;
  timesFor: (d: ISODate) => PrayerTimes;
  onOpenDay: (d: ISODate) => void;
  onOpenMonth: (d: ISODate) => void;
  onEditEvent: (eventId: string, d: ISODate) => void;
  bottomPad: number;
};

const WEEK_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const pad = (n: number) => String(n).padStart(2, '0');

const eventsOn = (events: CalendarEvent[], d: ISODate) => events.filter((ev) => occurrenceOn(ev, d));

/** Jours affichés pour un mois : semaines complètes, du lundi au dimanche. */
function monthGrid(date: ISODate): ISODate[] {
  const [y, m] = date.split('-').map(Number);
  const first = `${y}-${pad(m)}-01`;
  const start = startOfWeek(first);
  const daysInMonth = new Date(y, m, 0).getDate();
  const lead = (parseISODate(first).getDay() + 6) % 7;
  return Array.from({ length: Math.ceil((lead + daysInMonth) / 7) * 7 }, (_, i) => addDays(start, i));
}

export default function CalendarViews(p: Props) {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: p.bottomPad }}>
      {p.view === 'semaine' && <Week {...p} s={s} theme={theme} />}
      {p.view === 'mois' && <Month {...p} s={s} theme={theme} />}
      {p.view === 'annee' && <Year {...p} s={s} theme={theme} />}
    </ScrollView>
  );
}

type Inner = Props & { s: S; theme: Theme };

function Week({ date, today, events, isDone, onToggleDone, timesFor, onOpenDay, onEditEvent, s, theme }: Inner) {
  const ws = startOfWeek(date);
  return (
    <>
      {Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((d) => {
        const times = timesFor(d);
        const occ = occurrencesForDay(events, d, times);
        const isToday = d === today;
        return (
          <View key={d} style={[s.weekDay, isToday && s.weekToday]}>
            <Pressable
              onPress={() => onOpenDay(d)}
              accessibilityRole="button"
              accessibilityLabel={`${formatLongDate(d)}${isToday ? ", aujourd'hui" : ''}, ${occ.length} événement${occ.length > 1 ? 's' : ''}. Ouvrir la journée`}
              style={({ pressed }) => [s.weekHead, pressed && { opacity: 0.6 }]}
            >
              <Text style={[s.weekTitle, isToday && { color: theme.primary }]}>
                {capitalize(formatShortDate(d))}
                {isToday ? " · aujourd'hui" : ''}
              </Text>
              <Text style={s.open}>Ouvrir ›</Text>
            </Pressable>
            <Text style={s.prayerLine}>
              {PRAYER_ORDER.map((id) => `${PRAYER_LABELS[id]} ${times[id]}`).join('  ·  ')}
            </Text>
            {occ.length === 0 && <Text style={s.empty}>Rien de prévu</Text>}
            {occ.map((o) => {
              const anchor = timingLabel(o.timing);
              const c = o.color && theme.event[o.color];
              const status = !events.find((e) => e.id === o.eventId)?.tracked
                ? null
                : isDone(o.eventId, d) ? '✓ Fait' : d < today ? '○ Pas fait' : '○ À faire';
              return (
                <Pressable
                  key={o.eventId}
                  onPress={() => onEditEvent(o.eventId, d)}
                  accessibilityRole="button"
                  accessibilityLabel={[o.title, `à ${minToHHmm(o.startMin)}`, anchor, status?.slice(2)].filter(Boolean).join(', ')}
                  style={({ pressed }) => [
                    s.item,
                    c && { backgroundColor: c.bg, borderLeftColor: c.edge },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Text style={s.itemTime}>{minToHHmm(o.startMin)}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={s.itemTitle} numberOfLines={2}>{o.title}</Text>
                    {anchor && <Text style={s.itemMeta}>{anchor}</Text>}
                  </View>
                  {status && (
                    <Pressable
                      onPress={() => onToggleDone(o.eventId, d)}
                      disabled={d > today}
                      accessibilityRole="checkbox"
                      aria-checked={status[0] === '✓'}
                      accessibilityLabel={`${o.title} fait`}
                      style={s.itemCheck}
                    >
                      <Text style={[s.itemStatus, status[0] === '✓' && { color: theme.primary }]}>{status}</Text>
                    </Pressable>
                  )}
                </Pressable>
              );
            })}
          </View>
        );
      })}
    </>
  );
}

function Month({ date, today, events, isDone, onOpenDay, s, theme }: Inner) {
  const month = date.slice(0, 7);
  const cells = useMemo(() => monthGrid(date).map((d) => ({ d, evs: eventsOn(events, d) })), [month, events]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <View style={s.row} importantForAccessibility="no-hide-descendants">
        {WEEK_LETTERS.map((l, i) => (
          <Text key={i} style={s.headCell}>{l}</Text>
        ))}
      </View>
      <View style={s.row}>
        {cells.map(({ d, evs }) => {
          const inMonth = d.startsWith(month);
          const isToday = d === today;
          const n = evs.length;
          const tracked = evs.filter((e) => e.tracked);
          const nDone = tracked.filter((e) => isDone(e.id, d)).length;
          return (
            <Pressable
              key={d}
              onPress={() => onOpenDay(d)}
              accessibilityRole="button"
              accessibilityLabel={`${formatLongDate(d)}${n ? `, ${n} événement${n > 1 ? 's' : ''}` : ''}${tracked.length ? `, suivi : ${nDone} fait sur ${tracked.length}` : ''}`}
              style={({ pressed }) => [s.cell, pressed && { opacity: 0.6 }]}
            >
              <View style={[s.dayNum, isToday && { backgroundColor: theme.primary }]}>
                <Text style={[s.dayText, !inMonth && { color: theme.textMuted }, isToday && { color: theme.onPrimary, fontFamily: fonts.bold }]}>
                  {Number(d.slice(8))}
                </Text>
              </View>
              <View style={s.dots}>
                {evs.slice(0, 3).map((e) => {
                  const c = e.color ? theme.event[e.color].edge : theme.textMuted;
                  // Suivi : ✓ si fait, cercle vide sinon. Sans suivi : point plein.
                  if (e.tracked && isDone(e.id, d)) return <Text key={e.id} style={[s.tick, { color: c }]}>✓</Text>;
                  return <View key={e.id} style={[s.dot, e.tracked ? { borderWidth: 1.5, borderColor: c } : { backgroundColor: c }]} />;
                })}
                {n > 3 && <Text style={s.more}>+{n - 3}</Text>}
              </View>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

function Year({ date, today, events, onOpenMonth, s, theme }: Inner) {
  const y = Number(date.slice(0, 4));
  const months = useMemo(
    () =>
      MONTHS.map((name, m) => {
        const first = `${y}-${pad(m + 1)}-01`;
        const busy = new Set(monthGrid(first).filter((d) => d.startsWith(first.slice(0, 7)) && eventsOn(events, d).length));
        return { name, first, cells: monthGrid(first), busy };
      }),
    [y, events],
  );
  return (
    <View style={s.yearGrid}>
      {months.map(({ name, first, cells, busy }) => (
        <Pressable
          key={first}
          onPress={() => onOpenMonth(first)}
          accessibilityRole="button"
          accessibilityLabel={`${capitalize(name)} ${y}, ${busy.size} jour${busy.size > 1 ? 's' : ''} avec des événements. Ouvrir le mois`}
          style={({ pressed }) => [s.mini, pressed && { opacity: 0.6 }]}
        >
          <Text style={[s.miniTitle, today.startsWith(first.slice(0, 7)) && { color: theme.primary }]}>{capitalize(name)}</Text>
          <View style={s.row} importantForAccessibility="no-hide-descendants">
            {cells.map((d) => {
              const inMonth = d.startsWith(first.slice(0, 7));
              const isToday = d === today;
              return (
                <View key={d} style={[s.miniCell, isToday && inMonth && { backgroundColor: theme.primary }]}>
                  <Text
                    style={[
                      s.miniText,
                      !inMonth && { opacity: 0 },
                      busy.has(d) && { fontFamily: fonts.bold, color: theme.primary, textDecorationLine: 'underline' },
                      isToday && inMonth && { color: theme.onPrimary },
                    ]}
                  >
                    {Number(d.slice(8))}
                  </Text>
                </View>
              );
            })}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

type S = ReturnType<typeof makeStyles>;

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    weekDay: { marginBottom: 14, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border },
    weekToday: { borderLeftWidth: 3, borderLeftColor: t.accent, paddingLeft: 8 },
    weekHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
    weekTitle: { fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.2, color: t.text },
    open: { fontFamily: fonts.regular, fontSize: 14, color: t.primary },
    prayerLine: { fontFamily: fonts.regular, fontSize: 13, color: t.textMuted, marginBottom: 6 },
    empty: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted, fontStyle: 'italic' },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 48,
      marginTop: 6,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: t.border,
      borderLeftWidth: 5,
      borderLeftColor: t.border,
      backgroundColor: t.surface,
    },
    itemTime: { fontFamily: fonts.bold, fontSize: 15, color: t.text, width: 48 },
    itemTitle: { fontFamily: fonts.bold, fontSize: 16, color: t.text },
    itemMeta: { fontFamily: fonts.regular, fontSize: 13, color: t.textMuted },

    itemStatus: { fontFamily: fonts.bold, fontSize: 14, color: t.textMuted },
    itemCheck: { minHeight: 44, justifyContent: 'center', paddingLeft: 12 },
    tick: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 12 },

    row: { flexDirection: 'row', flexWrap: 'wrap' },
    headCell: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: fonts.bold, fontSize: 13, color: t.textMuted, paddingVertical: 6 },
    cell: { width: `${100 / 7}%`, minHeight: 64, alignItems: 'center', paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
    dayNum: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    dayText: { fontFamily: fonts.regular, fontSize: 16, color: t.text },
    dots: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, minHeight: 10 },
    dot: { width: 7, height: 7, borderRadius: 4 },
    more: { fontFamily: fonts.regular, fontSize: 10, color: t.textMuted },

    yearGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
    mini: { width: '48%', marginBottom: 16, padding: 6, borderRadius: 10 },
    miniTitle: { fontFamily: fonts.bold, fontSize: 15, color: t.text, marginBottom: 4 },
    miniCell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
    miniText: { fontFamily: fonts.regular, fontSize: 11, color: t.text },
  });
