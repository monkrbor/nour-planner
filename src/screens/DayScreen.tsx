import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, AppState, PanResponder, Platform, Pressable as RNPressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { haptic, Pressable, reduceMotion, spring } from '../ui/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { newId, useDone, useEvents, useMosque, useHiddenTips } from '../data/eventsStore';
import { useSync } from '../data/sync';
import { setFasted, streak, toggleDone } from '../domain/done';
import { hijriLabel } from '../domain/hijri';
import { fetchMosque } from '../data/mawaqit';
import type { Draft } from '../domain/draft';
import { computeTimes } from '../domain/prayerCalc';
import { upcomingOccurrences, upcomingReminders } from '../domain/reminders';
import { enableNotifications, needsInstall, openGuide, scheduleReminders, useInstall, type ScheduleResult } from '../notifications';
import EventForm, { type Scope } from './EventForm';
import MosqueScreen from './MosqueScreen';
import FastScreen from './FastScreen';
import SettingsScreen from './SettingsScreen';
import CalendarViews, { type ViewId } from './CalendarViews';
import { dayBlocks, DEFAULT_PRAYER_BLOCK_MIN, timingLabel } from '../domain/anchoring';
import {
  addDays, addMonths, capitalize, formatDuration, formatLongDate, formatShortDate, hhmmToMin, minToHHmm, MONTHS,
  spokenTime, startOfWeek, toISODate,
} from '../domain/dates';
import { nextPrayer } from '../domain/prayers';
import { deleteOccurrence, editOccurrence, occurrenceOn } from '../domain/recurrence';
import {
  PRAYER_LABELS, type CalendarEvent, type ISODate, type PrayerId,
} from '../domain/types';
import { fonts, useTheme, type Theme } from '../theme/theme';

const HOUR_H = 84; // px par heure : un bloc de prière de 20 min fait 28 px
const GUTTER = 60; // colonne des heures
const PX_PER_MIN = HOUR_H / 60;
const MIN_CARD_H = 44; // hauteur minimale d'une carte d'événement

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
  const [form, setForm] = useState<{ event?: CalendarEvent; date: ISODate; prayer?: PrayerId; time?: string } | null>(null);
  const [mosque, updateMosque] = useMosque();
  const [mosqueOpen, setMosqueOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fastsOpen, setFastsOpen] = useState(false);
  const [scheduled, setScheduled] = useState<ScheduleResult>(null);
  const [now, setNow] = useState(nowMinutes);
  const [today, setToday] = useState(() => toISODate(new Date()));
  const [done, updateDone] = useDone();
  const [hiddenTips, updateHiddenTips] = useHiddenTips();
  const install = useInstall();
  const [justSaved, setJustSaved] = useState<string | null>(null);

  // Web : sauvegarde sur le serveur et synchro avec les appareils liés.
  const synced = useMemo(() => (events && done && mosque ? { events, done, mosque } : null), [events, done, mosque]);
  useSync(synced, (d) => {
    updateEvents(() => d.events);
    updateDone(() => d.done);
    updateMosque(() => d.mosque);
  });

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

  const isToday = date === today;

  // App laissée ouverte pendant la nuit : on passe au nouveau jour, sauf si un autre jour est affiché.
  const lastToday = useRef(today);
  useEffect(() => {
    if (date === lastToday.current && !form) setDate(today);
    lastToday.current = today;
  }, [today]); // eslint-disable-line react-hooks/exhaustive-deps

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
    // Web : le serveur garde aussi les occurrences pour le calendrier abonné de l'iPhone (alertes sans internet).
    scheduleReminders(list, web ? upcomingOccurrences(events, new Date(), 30, (d) => computeTimes(mosque, d)) : undefined).then(setScheduled);
  }, [events, mosque, today]);

  // Heure et date relues toutes les 10 s et dès le retour dans l'app (en arrière-plan, le téléphone arrête l'horloge).
  useEffect(() => {
    const tick = () => {
      setNow(nowMinutes());
      setToday(toISODate(new Date()));
    };
    const id = setInterval(tick, 10_000);
    const sub = AppState.addEventListener('change', tick);
    return () => {
      clearInterval(id);
      sub.remove();
    };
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

  const blocks = useMemo(
    () => (prayers ? dayBlocks(events ?? [], date, prayers, Math.ceil((MIN_CARD_H + 2) / PX_PER_MIN)) : []),
    [events, date, prayers],
  );

  // Après « Enregistrer », on montre l'événement : plus bas dans la journée, il semblerait perdu.
  useEffect(() => {
    if (!justSaved) return;
    setJustSaved(null);
    const b = blocks.find((x) => x.kind === 'event' && x.occ.eventId === justSaved);
    if (b) requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, (b.startMin - 60) * PX_PER_MIN), animated: false }));
  }, [justSaved]); // eslint-disable-line react-hooks/exhaustive-deps

  const upcoming = prayers && isToday ? nextPrayer(prayers, now) : null;
  const untilNext = upcoming && (upcoming.tomorrow ? 1440 + hhmmToMin(computeTimes(mosque!, addDays(date, 1)).fajr) : upcoming.atMin) - now;
  const hijri = view === 'jour' ? hijriLabel(date) : null;
  // Rappels coupés : un point sur l'icône Paramètres.
  const needsAttention = scheduled === false || scheduled === 'ask' || scheduled === 'install';
  // Démarrage : une seule chose à faire à la fois, et plus rien une fois tout réglé.
  const tip = needsMosque
    ? { id: 'ville', text: 'Horaires de Paris en attendant ta ville.', label: 'Choisir ma ville', act: () => setMosqueOpen(true) }
    : [
        install && { id: 'application', text: "Installe l'app sur cet appareil. C'est gratuit.", label: 'Installer', act: install },
        scheduled === 'ask' && { id: 'rappels', text: 'Reçois tes rappels sur cet appareil.', label: 'Activer', act: () => enableNotifications().then(setScheduled) },
        scheduled === 'install' && needsInstall() && {
          id: 'installer', text: "Installe l'app pour recevoir tes rappels.", label: 'Voir comment', act: () => openGuide('installer'),
        },
        events?.length === 0 && { id: 'premier', text: 'Touche une heure ou une prière pour ajouter ton premier événement.', label: null, act: null },
      ].find((x) => x && hiddenTips && !hiddenTips.includes(x.id));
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
    const newEventId = newId();
    if (!id) updateEvents((evs) => [...evs, { id: newEventId, ...draft }]);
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
    // Placé un autre jour : on y va, sinon l'événement semble avoir disparu.
    if ((!id || draft.recurrence.kind === 'none') && draft.startDate !== date) go(draft.startDate, view, draft.startDate > date ? 1 : -1);
    setJustSaved(id ?? newEventId);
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
        <View style={s.topRow}>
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
                aria-selected={on}
                style={s.tab}
              >
                <Text style={[s.tabText, on && s.tabTextOn]}>{x.label}</Text>
              </Pressable>
            );
          })}
        </View>
          <Pressable
            onPress={() => setSettingsOpen(true)}
            disabled={!mosque || !events}
            accessibilityRole="button"
            accessibilityLabel={needsAttention ? 'Paramètres, rappels à activer' : 'Paramètres'}
            style={s.gear}
          >
            <Text style={s.gearText}>{'⚙\uFE0E'}</Text>
            {needsAttention && <View style={s.gearDot} />}
          </Pressable>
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

        {upcoming && (
          <Text style={s.nextPrayer} accessibilityLiveRegion="polite">
            {PRAYER_LABELS[upcoming.id]} dans{' '}
            {formatDuration(untilNext!)}
          </Text>
        )}
      </View>

      {tip && (
        <View style={s.tip}>
          <Text style={s.tipText}>{tip.text}</Text>
          {tip.act && (
            <Pressable onPress={tip.act} accessibilityRole="button" style={s.tipBtn}>
              <Text style={s.tipBtnText}>{tip.label}</Text>
            </Pressable>
          )}
          {tip.id !== 'ville' && (
            <Pressable
              onPress={() => updateHiddenTips((l) => [...l, tip.id])}
              accessibilityRole="button"
              accessibilityLabel="Fermer ce conseil"
              style={s.tipClose}
            >
              <Text style={s.tipCloseText}>×</Text>
            </Pressable>
          )}
        </View>
      )}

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
          onToggleDone={toggle}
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

          {/* Toucher une heure vide : nouvel événement à cette demi-heure (le bouton + fait pareil pour les lecteurs d'écran). */}
          <RNPressable
            aria-hidden
            focusable={false}
            disabled={!events}
            onPress={(e) => {
              const n = e.nativeEvent as unknown as { locationY?: number; offsetY?: number };
              const min = Math.floor((n.offsetY ?? n.locationY ?? 0) / PX_PER_MIN / 30) * 30;
              setForm({ date, time: minToHHmm(Math.min(Math.max(min, 0), 23 * 60 + 30)) });
            }}
            style={s.slots}
          />

          {/* Ligne « maintenant », derrière les cartes pour ne pas barrer leur texte */}
          {isToday && (
            <View
              pointerEvents="none"
              importantForAccessibility="no-hide-descendants"
              style={[s.nowLine, { top: now * PX_PER_MIN }]}
            >
              <View style={s.nowDot} />
            </View>
          )}

          {/* Prières et événements : ce qui se chevauche se partage la largeur, rien n'est recouvert. */}
          <View style={s.blocksLayer} pointerEvents="box-none">
          {blocks.map((b) => {
            const narrow = b.columns > 1;
            const place = { top: b.startMin * PX_PER_MIN, left: `${(b.column * 100) / b.columns}%`, width: `${100 / b.columns}%` } as const;

            if (b.kind === 'prayer') {
              const { id } = b;
              const c = theme.prayer[id];
              const n = narrow || !isToday ? 0 : seriesOf(`prayer:${id}`, () => true);
              return (
                <Pressable
                  key={id}
                  onPress={() => setForm({ date, prayer: id })}
                  disabled={!events}
                  accessibilityRole="button"
                  accessibilityLabel={`Prière ${PRAYER_LABELS[id]}, ${spokenTime(b.startMin)}`}
                  accessibilityHint="Ajoute un événement après cette prière"
                  style={({ pressed }) => [s.blockWrap, place, { height: DEFAULT_PRAYER_BLOCK_MIN * PX_PER_MIN }, pressed && { opacity: 0.7 }]}
                >
                  <View style={[s.prayer, narrow && s.narrow, b.columns > 3 && s.tiny, { backgroundColor: c.bg, borderLeftColor: c.edge }]}>
                    <Text style={[s.prayerName, narrow && s.narrowText, b.columns > 2 && { fontSize: b.columns > 3 ? 11 : 13 }, { color: c.text }]} numberOfLines={1}>
                      {PRAYER_LABELS[id]}
                      {n > 1 && <Text style={s.series}>{`  ${n} j de suite`}</Text>}
                    </Text>
                    {b.columns < 3 && <Text style={[s.prayerTime, narrow && s.narrowText, { color: c.text }]}>{prayers![id]}</Text>}
                    {/* Une prière ne se coche pas avant son heure. */}
                    {canCheck && (!isToday || b.startMin <= now || isDone(`prayer:${id}`)) && (
                      <Check on={isDone(`prayer:${id}`)} color={c.edge} label={`${PRAYER_LABELS[id]} faite`} onPress={() => toggle(`prayer:${id}`)} small={b.columns > 3} s={s} />
                    )}
                  </View>
                </Pressable>
              );
            }

            const o = b.occ;
            const height = Math.max(MIN_CARD_H, (o.endMin - o.startMin) * PX_PER_MIN - 2);
            const compact = height < 64;
            const anchor = timingLabel(o.timing);
            const time = `${minToHHmm(o.startMin)} – ${minToHHmm(o.endMin)}`;
            const ev = events?.find((e) => e.id === o.eventId);
            const series = isToday && o.isRecurring && ev?.tracked ? seriesOf(o.eventId, (d) => !!occurrenceOn(ev, d)) : 0;
            const check = canCheck && ev?.tracked && (
              <Check on={isDone(o.eventId)} color={o.color ? theme.event[o.color].edge : theme.primary} label={`${o.title} fait`} onPress={() => toggle(o.eventId)} s={s} />
            );
            // Trois colonnes ou plus : le rond passe sous le texte pour lui laisser la largeur.
            const tight = b.columns > 2;
            const checkBelow = tight && !compact;
            return (
              <Pressable
                key={o.eventId}
                onPress={() => setForm({ event: ev, date: o.date })}
                accessibilityRole="button"
                accessibilityLabel={[
                  o.title,
                  `de ${spokenTime(o.startMin)} à ${spokenTime(o.endMin)}`,
                  anchor,
                  o.isRecurring ? 'récurrent' : null,
                  check ? (isDone(o.eventId) ? 'fait' : 'pas encore fait') : null,
                  o.reminders.length ? `${o.reminders.length} rappel${o.reminders.length > 1 ? 's' : ''}` : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                style={({ pressed }) => [s.blockWrap, place, { height }, pressed && { opacity: 0.7 }]}
              >
                <View style={[s.event, narrow && s.narrow, o.color && { backgroundColor: theme.event[o.color].bg, borderLeftWidth: 5, borderLeftColor: theme.event[o.color].edge }]}>
                  <View style={s.eventHead}>
                    <Text style={[s.eventTitle, narrow && s.narrowText]} numberOfLines={compact || (tight && height < 90) ? 1 : 2}>
                      {o.title}
                      {compact && !narrow && <Text style={s.eventMeta}>{'  '}{minToHHmm(o.startMin)}</Text>}
                    </Text>
                    {!checkBelow && check}
                  </View>
                  {!compact && (
                    <Text style={s.eventMeta} numberOfLines={narrow ? 2 : 1}>
                      {anchor && !narrow ? `${anchor} · ` : ''}
                      {tight ? minToHHmm(o.startMin) : time}
                    </Text>
                  )}
                  {!compact && !narrow && (o.isRecurring || o.reminders.length > 0) && (
                    <Text style={s.eventBadges} numberOfLines={1}>
                      {series > 1 ? `✓ ${series} fois de suite   ` : ''}
                      {o.isRecurring ? '↻ Récurrent' : ''}
                      {o.isRecurring && o.reminders.length ? '   ' : ''}
                      {o.reminders.length
                        ? `◷ ${o.reminders.map((m) => (m === 0 ? "à l'heure" : `${formatDuration(m)} avant`)).join(', ')}`
                        : ''}
                    </Text>
                  )}
                  {checkBelow && check && <View style={s.checkBelow}>{check}</View>}
                </View>
              </Pressable>
            );
          })}
          </View>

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

      {settingsOpen && mosque && events && (
        <SettingsScreen
          mosque={mosque}
          updateMosque={updateMosque}
          onOpenMosque={() => {
            setSettingsOpen(false);
            setMosqueOpen(true);
          }}
          events={events}
          updateEvents={updateEvents}
          scheduled={scheduled}
          setScheduled={setScheduled}
          nextReminder={upcomingReminders(events, new Date(), Platform.OS === 'web' ? 30 : 7, (d) => computeTimes(mosque, d), 1)[0] ?? null}
          onOpenFasts={() => {
            setSettingsOpen(false);
            setFastsOpen(true);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {fastsOpen && done && (
        <FastScreen
          done={done}
          today={today}
          onAnswer={(day, yes) => {
            haptic.select();
            updateDone((d) => setFasted(d, day, yes, today));
          }}
          onReminders={() => {
            setFastsOpen(false);
            setSettingsOpen(true);
          }}
          onClose={() => setFastsOpen(false)}
        />
      )}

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
          time={form.time}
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

function Check({ on, color, label, onPress, small, s }: { small?: boolean; on: boolean; color: string; label: string; onPress: () => void; s: ReturnType<typeof makeStyles> }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={on}
      accessibilityLabel={label}
      onPress={onPress}
      style={[s.checkArea, small && { marginLeft: -9 }]}
    >
      <View style={[s.check, small && s.checkSmall, { borderColor: color }, on && { backgroundColor: color }]}>
        <Text style={s.checkMark}>{on ? '✓' : ''}</Text>
      </View>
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
    topRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 6 },
    gear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
    gearText: { fontSize: 24, lineHeight: 28, color: t.primary },
    gearDot: { position: 'absolute', top: 6, right: 6, width: 9, height: 9, borderRadius: 5, backgroundColor: t.now },
    tabs: { flex: 1, flexDirection: 'row', borderRadius: 12, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, padding: 3 },
    tab: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    pill: { position: 'absolute', top: 3, bottom: 3, left: 3, borderRadius: 9, backgroundColor: t.primary },
    tabText: { fontFamily: fonts.regular, fontSize: 15, color: t.text },
    tabTextOn: { fontFamily: fonts.bold, color: t.onPrimary },
    dateRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    dateCenter: { flex: 1, alignItems: 'center' },
    dateTitle: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 27, letterSpacing: -0.4, color: t.text, textAlign: 'center' },
    weekday: { fontFamily: fonts.regular, fontSize: 15, letterSpacing: 0, color: t.textMuted },
    todayLink: { fontFamily: fonts.regular, fontSize: 14, color: t.primary, textDecorationLine: 'underline', marginTop: 2 },
    nextPrayer: { fontFamily: fonts.bold, fontSize: 15, color: t.primary, textAlign: 'center', marginTop: 4 },

    tip: {
      flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginTop: 10, paddingLeft: 14, paddingRight: 6, paddingVertical: 6,
      minHeight: 56, borderRadius: 12, borderWidth: 1, borderColor: t.accent, backgroundColor: t.surface,
    },
    tipText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, lineHeight: 20, color: t.text },
    tipBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10, backgroundColor: t.primary, justifyContent: 'center' },
    tipBtnText: { fontFamily: fonts.bold, fontSize: 15, color: t.onPrimary },
    tipClose: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
    tipCloseText: { fontSize: 24, lineHeight: 28, color: t.textMuted },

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

    slots: { position: 'absolute', top: 0, bottom: 0, left: GUTTER, right: 0 },
    blocksLayer: { position: 'absolute', top: 0, bottom: 0, left: GUTTER, right: 8 },
    blockWrap: { position: 'absolute', paddingRight: 3 },
    narrow: { paddingHorizontal: 6 },
    narrowText: { fontSize: 14 },
    tiny: { paddingLeft: 3, paddingRight: 2 },
    prayer: { flex: 1, borderLeftWidth: 4, borderRadius: 6, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center' },
    prayerName: { flex: 1, fontFamily: fonts.bold, fontSize: 15 },
    prayerTime: { fontFamily: fonts.bold, fontSize: 15 },

    event: {
      flex: 1,
      overflow: 'hidden',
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
    eventTitle: { fontFamily: fonts.bold, fontSize: 16, color: t.text, flex: 1, minWidth: 0 },
    eventHead: { flexDirection: 'row', alignItems: 'flex-start' },
    // Zone tactile de 44 px autour d'un rond de 22 px (le web ignore hitSlop).
    checkArea: { padding: 11, margin: -11, marginLeft: -5 },
    check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    checkSmall: { width: 16, height: 16 },
    checkBelow: { flexDirection: 'row', marginTop: 6, marginLeft: -6 },
    checkMark: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 16, color: t.onPrimary },
    series: { fontFamily: fonts.regular, fontSize: 13 },
    hijri: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted },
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
