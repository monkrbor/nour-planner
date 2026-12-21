import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, PanResponder, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { haptic, Pressable, reduceMotion, spring } from '../ui/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { newId, useDone, useEvents, useIslamicAsked, useMosque } from '../data/eventsStore';
import { linkUrl, linkWith, useSync } from '../data/sync';
import { widgetLoader } from '../widget/loader';
import { streak, toggleDone } from '../domain/done';
import { hijriLabel, ISLAMIC_IDS, islamicEvents } from '../domain/hijri';
import { parseImport } from '../data/importEvents';
import { fetchMosque } from '../data/mawaqit';
import type { Draft } from '../domain/draft';
import { computeTimes } from '../domain/prayerCalc';
import { upcomingOccurrences, upcomingReminders, type Reminder } from '../domain/reminders';
import {
  addToCalendar, calendarAdded, enableNotifications, scheduleReminders, testReminder, type ScheduleResult,
} from '../notifications';
import EventForm, { type Scope } from './EventForm';
import MosqueScreen from './MosqueScreen';
import CalendarViews, { type ViewId } from './CalendarViews';
import { DEFAULT_PRAYER_BLOCK_MIN, layoutColumns, occurrencesForDay, timingLabel } from '../domain/anchoring';
import {
  addDays, addMonths, capitalize, formatDuration, formatLongDate, formatShortDate, hhmmToMin, minToHHmm, MONTHS,
  spokenTime, startOfWeek, toISODate,
} from '../domain/dates';
import { nextPrayer } from '../domain/prayers';
import { deleteOccurrence, editOccurrence, occurrenceOn } from '../domain/recurrence';
import {
  PRAYER_LABELS, PRAYER_ORDER, type CalendarEvent, type ISODate, type PrayerId,
} from '../domain/types';
import { fonts, useTheme, type Theme } from '../theme/theme';

const HOUR_H = 84; // px par heure : un bloc de prière de 20 min fait 28 px
const GUTTER = 60; // colonne des heures
const PX_PER_MIN = HOUR_H / 60;

const VIEWS: { id: ViewId; label: string; prev: string; next: string }[] = [
  { id: 'jour', label: 'Jour', prev: 'Jour précédent', next: 'Jour suivant' },
  { id: 'semaine', label: 'Semaine', prev: 'Semaine précédente', next: 'Semaine suivante' },
  { id: 'mois', label: 'Mois', prev: 'Mois précédent', next: 'Mois suivant' },
  { id: 'annee', label: 'Année', prev: 'Année précédente', next: 'Année suivante' },
];

function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export default function DayScreen() {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  const [date, setDate] = useState(() => toISODate(new Date()));
  const [view, setView] = useState<ViewId>('jour');
  const [events, updateEvents] = useEvents();
  const [form, setForm] = useState<{ event?: CalendarEvent; date: ISODate; prayer?: PrayerId } | null>(null);
  const [mosque, updateMosque] = useMosque();
  const [mosqueOpen, setMosqueOpen] = useState(false);
  const [scheduled, setScheduled] = useState<ScheduleResult>(null);
  const [nextReminder, setNextReminder] = useState<Reminder | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [inCalendar, setInCalendar] = useState(calendarAdded);
  const [now, setNow] = useState(nowMinutes);
  const [done, updateDone] = useDone();
  const [islamicAsked, setIslamicAsked] = useIslamicAsked();
  const [linkMsg, setLinkMsg] = useState<string | null>(null);
  const [widgetMsg, setWidgetMsg] = useState<string | null>(null);

  // Web : sauvegarde sur le serveur et synchro avec les appareils liés.
  const synced = useMemo(() => (events && done && mosque ? { events, done, mosque } : null), [events, done, mosque]);
  useSync(synced, (d) => {
    updateEvents(() => d.events);
    updateDone(() => d.done);
    updateMosque(() => d.mosque);
  });

  async function shareLink() {
    const url = linkUrl();
    try {
      if (navigator.share) await navigator.share({ title: 'Nour Planner', text: 'Lien de mes appareils (ne le partage avec personne)', url });
      else {
        await navigator.clipboard.writeText(url);
        setLinkMsg("Lien copié. Sur l'autre appareil, touche « Coller un lien ».");
      }
    } catch {
      // Partage annulé.
    }
  }

  async function copyWidget() {
    try {
      await navigator.clipboard.writeText(widgetLoader());
      setWidgetMsg('Script copié. Dans Scriptable : touche +, colle, puis OK.');
    } catch {
      setWidgetMsg('Copie impossible. Réessaie.');
    }
  }

  async function pasteLink() {
    const text = await navigator.clipboard.readText().catch(() => window.prompt("Colle ici le lien de l'autre appareil :") ?? '');
    if (!linkWith(text)) return setLinkMsg("Ce n'est pas un lien Nour Planner. Recopie-le, puis réessaie.");
    window.location.reload();
  }
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  // Le contenu arrive du côté où l'on va (‹ depuis la gauche, › depuis la droite), en fondu sinon.
  const enter = useRef(new Animated.Value(1)).current;
  const dir = useRef(0);
  useEffect(() => {
    enter.setValue(0);
    spring(enter, 1).start();
  }, [view, date, enter]);

  // Pastille des onglets qui glisse jusqu'à l'onglet choisi.
  const pill = useRef(new Animated.Value(0)).current;
  const [tabW, setTabW] = useState(0);
  const viewIndex = VIEWS.findIndex((x) => x.id === view);
  useEffect(() => {
    if (reduceMotion) pill.setValue(viewIndex * tabW);
    else spring(pill, viewIndex * tabW).start();
  }, [viewIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  function go(nextDate: ISODate, nextView: ViewId, direction = 0) {
    dir.current = reduceMotion ? 0 : direction;
    if (nextView !== view) haptic.select();
    setView(nextView);
    setDate(nextDate);
  }

  // Web : reprend les événements copiés depuis l'ancienne version (Expo Go).
  async function importCopied() {
    try {
      const text = await navigator.clipboard.readText().catch(() => window.prompt('Colle ici tes événements copiés :') ?? '');
      const data = parseImport(text);
      updateEvents((prev) => [...prev, ...data.events.filter((e) => !prev.some((p) => p.id === e.id))]);
      if (data.mosque) updateMosque((m) => (m.configured ? m : data.mosque!));
      haptic.success();
      setImportMsg(`${data.events.length} événement(s) récupéré(s)`);
    } catch (e) {
      setImportMsg(e instanceof Error ? e.message : 'Import impossible. Réessaie.');
    }
  }

  const today = toISODate(new Date());
  const isToday = date === today;

  // Horaires de la mosquée pour le jour affiché.
  const prayers = useMemo(() => (mosque ? computeTimes(mosque, date) : null), [mosque, date]);

  // 1re ouverture : choisir sa mosquée ou sa ville.
  const needsMosque = !!mosque && !mosque.configured;
  useEffect(() => {
    if (needsMosque) setMosqueOpen(true);
  }, [needsMosque]);

  // Mawaqit : relit le calendrier une fois par mois ; en cas d'échec on garde l'ancien.
  useEffect(() => {
    const month = today.slice(0, 7);
    if (!mosque?.slug || mosque.fetchedMonth === month) return;
    const slug = mosque.slug;
    fetchMosque(slug)
      .then(({ calendar }) => updateMosque((m) => (m.slug === slug ? { ...m, calendar, fetchedMonth: month } : m)))
      .catch((e) => console.warn('Mise à jour Mawaqit impossible', e));
  }, [mosque?.slug, mosque?.fetchedMonth, today]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reprogramme les rappels à chaque changement : 7 jours sur téléphone (iOS en garde 64), 30 jours sur le web (le serveur n'a pas de limite).
  // shortcut: fenêtre recalculée seulement quand l'app est ouverte ; il faut l'ouvrir au moins une fois par fenêtre.
  useEffect(() => {
    if (!events || !mosque) return;
    const web = Platform.OS === 'web';
    const list = upcomingReminders(events, new Date(), web ? 30 : 7, (d) => computeTimes(mosque, d), web ? 1000 : undefined);
    setNextReminder(list[0] ?? null);
    setTestMsg(null);
    // Web : le serveur garde aussi les occurrences pour le calendrier abonné de l'iPhone (alertes sans internet).
    scheduleReminders(list, web ? upcomingOccurrences(events, new Date(), 30, (d) => computeTimes(mosque, d)) : undefined).then(setScheduled);
  }, [events, mosque]);

  // Ligne « maintenant » rafraîchie chaque minute.
  useEffect(() => {
    const id = setInterval(() => setNow(nowMinutes()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Défilement initial : 1 h avant maintenant (aujourd'hui) ou un peu avant le Fajr.
  useEffect(() => {
    if (!prayers) return;
    const target = isToday ? now - 60 : hhmmToMin(prayers.fajr) - 30;
    requestAnimationFrame(() =>
      scrollRef.current?.scrollTo({ y: Math.max(0, target * PX_PER_MIN), animated: false }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prayers, date, view]);

  const v = VIEWS.find((x) => x.id === view)!;
  const move = (n: number) =>
    go(
      view === 'jour' ? addDays(date, n) : view === 'semaine' ? addDays(date, 7 * n) : addMonths(date, view === 'mois' ? n : 12 * n),
      view,
      n,
    );
  const periodTitle =
    view === 'semaine'
      ? `${formatShortDate(startOfWeek(date))} – ${formatShortDate(addDays(startOfWeek(date), 6))}`
      : view === 'mois'
        ? capitalize(`${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`)
        : date.slice(0, 4);

  const occurrences = useMemo(
    () => (prayers && events ? layoutColumns(occurrencesForDay(events, date, prayers)) : []),
    [events, date, prayers],
  );

  const upcoming = prayers && isToday ? nextPrayer(prayers, now) : null;
  const hijri = view === 'jour' ? hijriLabel(date) : null;
  const canCheck = date <= today && !!done;
  const isDone = (id: string, d = date) => !!done?.[d]?.includes(id);
  const toggle = (id: string, day = date) => {
    haptic.select();
    updateDone((d) => toggleDone(d, day, id, today));
  };
  const seriesOf = (id: string, occurs: (d: ISODate) => boolean) => (done ? streak(done, id, today, occurs) : 0);

  // Glisser à gauche ou à droite : période suivante ou précédente.
  const moveRef = useRef((_n: number) => {});
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) > 60) moveRef.current(g.dx < 0 ? 1 : -1);
        },
      }),
    [],
  );
  moveRef.current = move;

  function save(draft: Draft, scope: Scope) {
    const id = form?.event?.id;
    const occDate = form!.date;
    if (!id) updateEvents((evs) => [...evs, { id: newId(), ...draft }]);
    else if (scope === 'occurrence') {
      const { title, timing, durationMin, reminders, tracked } = draft;
      const pick = (e: Omit<CalendarEvent, 'id'>) => JSON.stringify([e.title, e.timing, e.durationMin, e.reminders]);
      updateEvents((evs) =>
        evs.map((e) => {
          if (e.id !== id) return e;
          // Seul le suivi (commun à la série) a changé : pas d'exception pour ce jour.
          const same = pick({ ...e, ...occurrenceOn(e, occDate)?.override }) === pick(draft);
          return { ...(same ? e : editOccurrence(e, occDate, { title, timing, durationMin, reminders })), tracked };
        }),
      );
    } else updateEvents((evs) => evs.map((e) => (e.id === id ? { ...e, ...draft } : e)));
    haptic.success();
    setForm(null);
  }

  function remove(scope: Scope) {
    const id = form?.event?.id;
    const occDate = form!.date;
    updateEvents((evs) =>
      scope === 'occurrence'
        ? evs.map((e) => (e.id === id ? deleteOccurrence(e, occDate) : e))
        : evs.filter((e) => e.id !== id),
    );
    haptic.warning();
    setForm(null);
  }

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      {/* En-tête */}
      <View style={s.header}>
        <View
          style={s.tabs}
          accessibilityRole="tablist"
          onLayout={(e) => {
            const w = (e.nativeEvent.layout.width - 8) / VIEWS.length; // 8 = marges + bordures
            setTabW(w);
            pill.setValue(viewIndex * w);
          }}
        >
          {tabW > 0 && (
            <Animated.View pointerEvents="none" style={[s.pill, { width: tabW, transform: [{ translateX: pill }] }]} />
          )}
          {VIEWS.map((x) => {
            const on = x.id === view;
            return (
              <Pressable
                key={x.id}
                onPress={() => go(date, x.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={s.tab}
              >
                <Text style={[s.tabText, on && s.tabTextOn]}>{x.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={s.dateRow}>
          <NavButton label="‹" a11y={v.prev} onPress={() => move(-1)} theme={theme} />
          <View style={s.dateCenter}>
            {view === 'jour' ? (
              <Text style={s.dateTitle} accessibilityRole="header" accessibilityLabel={formatLongDate(date)}>
                <Text style={s.weekday}>{capitalize(formatLongDate(date).split(' ')[0])}{'\n'}</Text>
                {formatLongDate(date).split(' ').slice(1).join(' ')}
                {hijri && <Text style={s.hijri}>{'\n'}{hijri}</Text>}
              </Text>
            ) : (
              <Text style={s.dateTitle} accessibilityRole="header">{periodTitle}</Text>
            )}
            {!isToday && (
              <Pressable onPress={() => go(today, view, today > date ? 1 : -1)} accessibilityRole="button" hitSlop={10}>
                <Text style={s.todayLink}>Revenir à aujourd'hui</Text>
              </Pressable>
            )}
          </View>
          <NavButton label="›" a11y={v.next} onPress={() => move(1)} theme={theme} />
        </View>

        <View style={s.mosqueRow}>
          <Pressable
            onPress={() => setMosqueOpen(true)}
            disabled={!mosque}
            accessibilityRole="button"
            accessibilityLabel={`Horaires : ${mosque?.name ?? ''}. ${mosque?.configured ? 'Modifier' : 'Choisir ma mosquée'}`}
            hitSlop={10}
            style={s.mosqueBtn}
          >
            <Text style={s.mosqueText} numberOfLines={1}>
              {mosque?.name} <Text style={s.mosqueEdit}>· {mosque?.configured ? 'Modifier' : 'Choisir ma mosquée'}</Text>
            </Text>
          </Pressable>
          {upcoming && (
            <Text style={s.nextPrayer} accessibilityLiveRegion="polite">
              {PRAYER_LABELS[upcoming.id]} dans{' '}
              {formatDuration(upcoming.tomorrow ? upcoming.atMin + 1440 - now : upcoming.atMin - now)}
            </Text>
          )}
        </View>
        {Platform.OS === 'web' && (events?.length === 0 || importMsg) && (
          <View style={s.reminderRow}>
            <Text style={s.mosqueText} accessibilityLiveRegion="polite">{importMsg ?? "Événements copiés depuis l'ancienne version ?"}</Text>
            {events?.length === 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="Coller mes événements" hitSlop={10} onPress={importCopied}>
                <Text style={s.mosqueEdit}>Coller</Text>
              </Pressable>
            )}
          </View>
        )}
        {Platform.OS === 'web' && events && (
          <View style={s.reminderRow}>
            <Text style={s.mosqueText} accessibilityLiveRegion="polite">{linkMsg ?? 'Sauvegarde automatique · Autre appareil :'}</Text>
            <View style={s.actions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Partager le lien de mes appareils" hitSlop={10} onPress={shareLink}>
                <Text style={s.mosqueEdit}>Partager</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Coller le lien d'un autre appareil" hitSlop={10} onPress={pasteLink}>
                <Text style={s.mosqueEdit}>Coller un lien</Text>
              </Pressable>
            </View>
          </View>
        )}
        {Platform.OS === 'web' && events && (
          <View style={s.reminderRow}>
            <Text style={s.mosqueText} accessibilityLiveRegion="polite">{widgetMsg ?? 'Widgets iPhone (app Scriptable)'}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Copier le script des widgets iPhone" hitSlop={10} onPress={copyWidget}>
              <Text style={s.mosqueEdit}>Copier</Text>
            </Pressable>
          </View>
        )}
        {islamicAsked === false && events && !events.some((e) => ISLAMIC_IDS.includes(e.id)) && (
          <View style={s.reminderRow}>
            <Text style={s.mosqueText}>Rappels Ramadan (suhour, iftar) et Jumu'a</Text>
            <View style={s.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ajouter les rappels Ramadan et Jumu'a"
                hitSlop={10}
                onPress={() => {
                  updateEvents((evs) => [...evs, ...islamicEvents(today).filter((e) => !evs.some((x) => x.id === e.id))]);
                  setIslamicAsked(() => true);
                  haptic.success();
                }}
              >
                <Text style={s.mosqueEdit}>Ajouter</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Ne pas ajouter" hitSlop={10} onPress={() => setIslamicAsked(() => true)}>
                <Text style={s.mosqueEdit}>Non</Text>
              </Pressable>
            </View>
          </View>
        )}
        {!inCalendar && (
          <View style={s.reminderRow}>
            <Text style={s.mosqueText}>Rappels sans internet : Calendrier de l'iPhone</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ajouter mes événements au Calendrier de l'iPhone"
              hitSlop={10}
              onPress={() => {
                addToCalendar();
                setInCalendar(true);
              }}
            >
              <Text style={s.mosqueEdit}>Ajouter</Text>
            </Pressable>
          </View>
        )}
        {scheduled === false && (
          <Text style={s.notifOff} accessibilityRole="alert">
            {Platform.OS === 'web'
              ? 'Notifications refusées : autorise-les dans Réglages → Notifications → Nour Planner.'
              : 'Notifications désactivées : active-les dans Réglages → Expo Go pour recevoir tes rappels.'}
          </Text>
        )}
        {scheduled === 'install' && (
          <Text style={s.notifOff}>
            Pour recevoir tes rappels sur iPhone : touche Partager → « Sur l'écran d'accueil », puis ouvre Nour Planner depuis son icône.
          </Text>
        )}
        {scheduled === 'ask' && (
          <View style={s.reminderRow}>
            <Text style={s.mosqueText}>Rappels désactivés sur cet appareil</Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => enableNotifications().then(setScheduled)}
            >
              <Text style={s.mosqueEdit}>Activer</Text>
            </Pressable>
          </View>
        )}
        {typeof scheduled === 'number' && (
          <View style={s.reminderRow}>
            <Text style={s.mosqueText}>
              {testMsg ??
                (nextReminder
                  ? `Prochain rappel : ${nextReminder.title}, ${
                      toISODate(nextReminder.at) === today ? '' : `${formatShortDate(toISODate(nextReminder.at))} `
                    }à ${minToHHmm(nextReminder.at.getHours() * 60 + nextReminder.at.getMinutes())}`
                  : 'Aucun rappel à venir')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tester un rappel dans 10 secondes"
              hitSlop={10}
              onPress={() =>
                testReminder().then((ok) =>
                  setTestMsg(
                    ok
                      ? Platform.OS === 'web'
                        ? 'Test envoyé : notification dans quelques secondes'
                        : 'Test envoyé : notification dans 10 s (sonnerie activée)'
                      : 'Test impossible : vérifie ta connexion et les notifications',
                  ),
                )
              }
            >
              <Text style={s.mosqueEdit}>Tester</Text>
            </Pressable>
          </View>
        )}
      </View>

      <Animated.View
        {...swipe.panHandlers}
        style={{
          flex: 1,
          opacity: enter.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }),
          transform: [{ translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [dir.current * 32, 0] }) }],
        }}
      >
      {view !== 'jour' && events && mosque && (
        <CalendarViews
          view={view}
          date={date}
          today={today}
          events={events}
          isDone={isDone}
          timesFor={(d) => computeTimes(mosque, d)}
          onOpenDay={(d) => go(d, 'jour')}
          onOpenMonth={(d) => go(d, 'mois')}
          onEditEvent={(id, d) => setForm({ event: events.find((e) => e.id === id), date: d })}
          bottomPad={120 + insets.bottom}
        />
      )}

      {/* Timeline */}
      {view === 'jour' && (
      <ScrollView ref={scrollRef} contentContainerStyle={{ paddingBottom: 120 + insets.bottom }}>
        <View style={{ height: 24 * HOUR_H }}>
          {Array.from({ length: 24 }, (_, h) => (
            <View key={h} style={[s.hourRow, { top: h * HOUR_H }]} importantForAccessibility="no-hide-descendants">
              <Text style={s.hourLabel}>{h === 0 ? '' : `${String(h).padStart(2, '0')}:00`}</Text>
              <View style={s.hourLine} />
            </View>
          ))}

          {/* Prières : repères fixes, blocs colorés pleine largeur */}
          {prayers &&
            PRAYER_ORDER.map((id) => {
              const at = hhmmToMin(prayers[id]);
              const c = theme.prayer[id];
              return (
                <Pressable
                  key={id}
                  onPress={() => setForm({ date, prayer: id })}
                  disabled={!events}
                  hitSlop={{ top: 8, bottom: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Prière ${PRAYER_LABELS[id]}, ${spokenTime(at)}`}
                  accessibilityHint="Ajoute un événement après cette prière"
                  style={({ pressed }) => [
                    s.prayer,
                    pressed && { opacity: 0.7 },
                    {
                      top: at * PX_PER_MIN,
                      height: DEFAULT_PRAYER_BLOCK_MIN * PX_PER_MIN,
                      backgroundColor: c.bg,
                      borderLeftColor: c.edge,
                    },
                  ]}
                >
                  <Text style={[s.prayerName, { color: c.text }]} numberOfLines={1}>
                    {PRAYER_LABELS[id]}
                    {(() => {
                      const n = seriesOf(`prayer:${id}`, () => true);
                      return n > 1 ? <Text style={s.series}>{`  ${n} j de suite`}</Text> : null;
                    })()}
                  </Text>
                  <View style={s.actions}>
                    <Text style={[s.prayerTime, { color: c.text }]}>{prayers[id]}</Text>
                    {canCheck && (
                      <Check on={isDone(`prayer:${id}`)} color={c.edge} label={`${PRAYER_LABELS[id]} faite`} onPress={() => toggle(`prayer:${id}`)} s={s} />
                    )}
                  </View>
                </Pressable>
              );
            })}

          {/* Événements : cartes blanches */}
          <View style={s.eventsLayer} pointerEvents="box-none">
          {occurrences.map((o) => {
            const top = o.startMin * PX_PER_MIN;
            const height = Math.max(44, (o.endMin - o.startMin) * PX_PER_MIN - 2);
            const compact = height < 64;
            const anchor = timingLabel(o.timing);
            const time = `${minToHHmm(o.startMin)} – ${minToHHmm(o.endMin)}`;
            const widthPct = 100 / o.columns;
            const ev = events?.find((e) => e.id === o.eventId);
            const series = o.isRecurring && ev?.tracked ? seriesOf(o.eventId, (d) => !!occurrenceOn(ev, d)) : 0;
            return (
              <Pressable
                key={`${o.eventId}-${o.date}`}
                onPress={() => setForm({ event: events?.find((e) => e.id === o.eventId), date: o.date })}
                accessibilityRole="button"
                accessibilityLabel={[
                  o.title,
                  `de ${spokenTime(o.startMin)} à ${spokenTime(o.endMin)}`,
                  anchor,
                  o.isRecurring ? 'récurrent' : null,
                  ev?.tracked && canCheck ? (isDone(o.eventId) ? 'fait' : 'pas encore fait') : null,
                  o.reminders.length ? `${o.reminders.length} rappel${o.reminders.length > 1 ? 's' : ''}` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                style={({ pressed }) => [
                  s.eventWrap,
                  { top, height, left: `${o.column * widthPct}%`, width: `${widthPct}%` },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <View style={[s.event, o.color && { backgroundColor: theme.event[o.color].bg, borderLeftWidth: 5, borderLeftColor: theme.event[o.color].edge }]}>
                  <Text style={s.eventTitle} numberOfLines={compact ? 1 : 2}>
                    {o.title}
                    {compact && <Text style={s.eventMeta}>{'  '}{minToHHmm(o.startMin)}</Text>}
                  </Text>
                  {!compact && (
                    <Text style={s.eventMeta} numberOfLines={1}>
                      {anchor ? `${anchor} · ` : ''}
                      {time}
                    </Text>
                  )}
                  {!compact && (o.isRecurring || o.reminders.length > 0) && (
                    <Text style={s.eventBadges} numberOfLines={1}>
                      {series > 1 ? `✓ ${series} fois de suite   ` : ''}
                      {o.isRecurring ? '↻ Récurrent' : ''}
                      {o.isRecurring && o.reminders.length ? '   ' : ''}
                      {o.reminders.length
                        ? `◷ ${o.reminders.map((m) => (m === 0 ? "à l'heure" : `${m} min avant`)).join(', ')}`
                        : ''}
                    </Text>
                  )}
                  {canCheck && ev?.tracked && (
                    <View style={s.eventCheck}>
                      <Check on={isDone(o.eventId)} color={o.color ? theme.event[o.color].edge : theme.primary} label={`${o.title} fait`} onPress={() => toggle(o.eventId)} s={s} />
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })}
          </View>

          {/* Ligne « maintenant » */}
          {isToday && (
            <View
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              style={[s.nowLine, { top: now * PX_PER_MIN }]}
            >
              <View style={s.nowDot} />
            </View>
          )}
        </View>
      </ScrollView>
      )}
      </Animated.View>

      {/* Ajouter un événement */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ajouter un événement"
        disabled={!events}
        onPress={() => setForm({ date })}
        style={({ pressed }) => [s.fab, { bottom: 24 + insets.bottom }, pressed && { opacity: 0.85 }]}
      >
        <Text style={s.fabText}>+</Text>
      </Pressable>

      {mosqueOpen && mosque && (
        <MosqueScreen
          value={mosque}
          date={date}
          onSave={(m) => {
            updateMosque(() => m);
            haptic.success();
            setMosqueOpen(false);
          }}
          onClose={() => setMosqueOpen(false)}
        />
      )}

      {form && (
        <EventForm
          event={form.event}
          date={form.date}
          prayer={form.prayer}
          done={form.event?.tracked && form.date <= today ? isDone(form.event.id, form.date) : undefined}
          onToggleDone={() => toggle(form.event!.id, form.date)}
          onSave={save}
          onDelete={remove}
          onClose={() => setForm(null)}
        />
      )}
    </View>
  );
}

function Check({ on, color, label, onPress, s }: { on: boolean; color: string; label: string; onPress: () => void; s: ReturnType<typeof makeStyles> }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={on}
      accessibilityLabel={label}
      hitSlop={10}
      onPress={onPress}
      style={[s.check, { borderColor: color }, on && { backgroundColor: color }]}
    >
      <Text style={s.checkMark}>{on ? '✓' : ''}</Text>
    </Pressable>
  );
}

function NavButton({ label, a11y, onPress, theme }: { label: string; a11y: string; onPress: () => void; theme: Theme }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.border : 'transparent',
      })}
    >
      <Text style={{ fontSize: 30, lineHeight: 34, color: theme.primary, fontFamily: fonts.regular }}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    header: {
      paddingHorizontal: 16,
      paddingBottom: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.accent,
      backgroundColor: t.bg,
    },
    tabs: { flexDirection: 'row', marginTop: 8, borderRadius: 12, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 3 },
    tab: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    pill: { position: 'absolute', top: 3, bottom: 3, left: 3, borderRadius: 9, backgroundColor: t.primary },
    tabText: { fontFamily: fonts.regular, fontSize: 15, color: t.text },
    tabTextOn: { fontFamily: fonts.bold, color: t.onPrimary },
    dateRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    dateCenter: { flex: 1, alignItems: 'center' },
    dateTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 27, letterSpacing: -0.4, color: t.text, textAlign: 'center' },
    weekday: { fontFamily: fonts.regular, fontSize: 15, letterSpacing: 0, color: t.textMuted },
    todayLink: { fontFamily: fonts.regular, fontSize: 14, color: t.primary, textDecorationLine: 'underline', marginTop: 2 },
    mosqueRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, gap: 8 },
    mosqueBtn: { flex: 1, minHeight: 32, justifyContent: 'center' },
    mosqueText: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted },
    mosqueEdit: { fontFamily: fonts.bold, color: t.primary },
    notifOff: { fontFamily: fonts.regular, fontSize: 14, color: t.now, marginTop: 6 },
    reminderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, gap: 8 },
    nextPrayer: { fontFamily: fonts.bold, fontSize: 14, color: t.primary },

    hourRow: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start' },
    hourLabel: {
      width: GUTTER,
      paddingRight: 8,
      textAlign: 'right',
      fontFamily: fonts.regular,
      fontSize: 13,
      color: t.textMuted,
      marginTop: -9,
    },
    hourLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: t.hourLine },

    prayer: {
      position: 'absolute',
      left: GUTTER,
      right: 8,
      borderLeftWidth: 4,
      borderRadius: 6,
      paddingHorizontal: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    prayerName: { fontFamily: fonts.bold, fontSize: 15 },
    prayerTime: { fontFamily: fonts.bold, fontSize: 15 },

    eventsLayer: { position: 'absolute', top: 0, bottom: 0, left: GUTTER + 12, right: 8 },
    eventWrap: { position: 'absolute', paddingRight: 3 },
    event: {
      flex: 1,
      backgroundColor: t.surface,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 12,
      paddingVertical: 6,
      shadowColor: '#000',
      shadowOpacity: t.dark ? 0 : 0.05,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
      elevation: t.dark ? 0 : 1,
    },
    eventTitle: { fontFamily: fonts.bold, fontSize: 16, color: t.text, paddingRight: 26 },
    eventCheck: { position: 'absolute', top: 8, right: 8 },
    check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
    checkMark: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 16, color: t.onPrimary },
    series: { fontFamily: fonts.regular, fontSize: 13 },
    hijri: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    eventMeta: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted, marginTop: 2 },
    eventBadges: { fontFamily: fonts.regular, fontSize: 13, color: t.textMuted, marginTop: 4 },

    nowLine: { position: 'absolute', left: GUTTER - 4, right: 0, height: 2, backgroundColor: t.now },
    nowDot: { position: 'absolute', left: -4, top: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: t.now },

    fab: {
      position: 'absolute',
      right: 20,
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: t.primary,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOpacity: 0.2,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 3 },
      elevation: 4,
    },
    fabText: { fontSize: 32, lineHeight: 36, color: t.onPrimary, fontFamily: fonts.regular },
  });
