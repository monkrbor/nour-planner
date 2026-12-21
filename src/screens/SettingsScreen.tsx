import { useMemo, useState, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { parseImport } from '../data/importEvents';
import { linkUrl, linkWith } from '../data/sync';
import { formatShortDate, minToHHmm, toISODate } from '../domain/dates';
import { ISLAMIC_IDS, islamicEvents } from '../domain/hijri';
import type { MosqueSettings } from '../domain/prayerCalc';
import type { Reminder } from '../domain/reminders';
import type { CalendarEvent } from '../domain/types';
import { addToCalendar, enableNotifications, testReminder, type ScheduleResult } from '../notifications';
import { fonts, useTheme, type Theme } from '../theme/theme';
import { haptic, Pressable } from '../ui/motion';
import { widgetLoader } from '../widget/loader';

type Props = {
  mosque: MosqueSettings;
  onOpenMosque: () => void;
  events: CalendarEvent[];
  updateEvents: (fn: (evs: CalendarEvent[]) => CalendarEvent[]) => void;
  updateMosque: (fn: (m: MosqueSettings) => MosqueSettings) => void;
  scheduled: ScheduleResult;
  setScheduled: (r: ScheduleResult) => void;
  nextReminder: Reminder | null;
  onClose: () => void;
};

const web = Platform.OS === 'web';

export default function SettingsScreen(p: Props) {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  /** Retour affiché sous la ligne touchée. */
  const [msg, setMsg] = useState<Record<string, string>>({});
  const say = (id: string, text: string) => setMsg((m) => ({ ...m, [id]: text }));
  const today = toISODate(new Date());

  async function shareLink() {
    const url = linkUrl();
    try {
      if (navigator.share) await navigator.share({ title: 'Nour Planner', text: 'Lien de mes appareils (ne le partage avec personne)', url });
      else {
        await navigator.clipboard.writeText(url);
        say('sync', "Lien copié. Sur l'autre appareil, touche « Coller un lien ».");
      }
    } catch {
      // Partage annulé.
    }
  }

  async function pasteLink() {
    const text = await navigator.clipboard.readText().catch(() => window.prompt("Colle ici le lien de l'autre appareil :") ?? '');
    if (!linkWith(text)) return say('sync', "Ce n'est pas un lien Nour Planner. Recopie-le, puis réessaie.");
    window.location.reload();
  }

  async function copyWidget() {
    try {
      await navigator.clipboard.writeText(widgetLoader());
      say('widget', 'Script copié. Dans Scriptable : touche +, colle, puis OK.');
    } catch {
      say('widget', 'Copie impossible. Réessaie.');
    }
  }

  // Reprend les événements copiés depuis l'ancienne version (Expo Go).
  async function importCopied() {
    try {
      const text = await navigator.clipboard.readText().catch(() => window.prompt('Colle ici tes événements copiés :') ?? '');
      const data = parseImport(text);
      p.updateEvents((prev) => [...prev, ...data.events.filter((e) => !prev.some((x) => x.id === e.id))]);
      if (data.mosque) p.updateMosque((m) => (m.configured ? m : data.mosque!));
      haptic.success();
      say('import', `${data.events.length} événement(s) récupéré(s)`);
    } catch (e) {
      say('import', e instanceof Error ? e.message : 'Import impossible. Réessaie.');
    }
  }

  async function test() {
    const ok = await testReminder();
    say(
      'reminders',
      ok
        ? web ? 'Test envoyé : notification dans quelques secondes' : 'Test envoyé : notification dans 10 s (sonnerie activée)'
        : 'Test impossible : vérifie ta connexion et les notifications',
    );
  }

  const r = p.nextReminder;
  const reminderText =
    p.scheduled === false
      ? web
        ? 'Notifications refusées : autorise-les dans Réglages → Notifications → Nour Planner.'
        : 'Notifications désactivées : active-les dans Réglages → Expo Go.'
      : p.scheduled === 'install'
        ? "Sur iPhone : touche Partager → « Sur l'écran d'accueil », puis ouvre Nour Planner depuis son icône."
        : p.scheduled === 'ask'
          ? 'Désactivés sur cet appareil.'
          : p.scheduled === null
            ? 'État inconnu : vérifie ta connexion.'
            : r
              ? `Prochain : ${r.title}, ${toISODate(r.at) === today ? '' : `${formatShortDate(toISODate(r.at))} `}à ${minToHHmm(r.at.getHours() * 60 + r.at.getMinutes())}`
              : 'Aucun rappel à venir.';

  return (
    <Modal visible animationType="slide" onRequestClose={p.onClose} presentationStyle="pageSheet">
      <View style={[s.root, { paddingTop: insets.top || 12 }]}>
        <View style={s.topBar}>
          <Pressable onPress={p.onClose} accessibilityRole="button" hitSlop={12} style={s.topBtn}>
            <Text style={s.link}>Fermer</Text>
          </Pressable>
          <Text style={s.topTitle} accessibilityRole="header">Paramètres</Text>
          <View style={s.topBtn} />
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom }}>
          <Row s={s} title="Ma mosquée" text={p.mosque.name}>
            <Action s={s} label={p.mosque.configured ? 'Modifier' : 'Choisir'} onPress={p.onOpenMosque} />
          </Row>

          <Row s={s} title="Rappels" text={msg.reminders ?? reminderText} alert={p.scheduled === false}>
            {p.scheduled === 'ask' && <Action s={s} label="Activer" onPress={() => enableNotifications().then(p.setScheduled)} />}
            {typeof p.scheduled === 'number' && <Action s={s} label="Tester" onPress={test} />}
          </Row>

          <Row s={s} title="Ramadan et Jumu'a" text="Suhour, iftar et prière du vendredi, avec leurs rappels.">
            {p.events.some((e) => ISLAMIC_IDS.includes(e.id)) ? (
              <Text style={s.text}>✓ Ajoutés</Text>
            ) : (
              <Action
                s={s}
                label="Ajouter"
                onPress={() => {
                  p.updateEvents((evs) => [...evs, ...islamicEvents(today)]);
                  haptic.success();
                }}
              />
            )}
          </Row>

          {web && (
            <>
              <Row s={s} title="Calendrier de l'iPhone" text="Tes événements et leurs alertes, même sans internet. À ajouter une seule fois.">
                <Action s={s} label="Ajouter" onPress={addToCalendar} />
              </Row>
              <Row s={s} title="Widgets iPhone" text={msg.widget ?? "Avec l'app gratuite Scriptable. Ne partage pas ce script."}>
                <Action s={s} label="Copier le script" onPress={copyWidget} />
              </Row>
              <Row s={s} title="Sauvegarde et appareils" text={msg.sync ?? 'Sauvegarde automatique. Partage ton lien pour retrouver tes événements sur un autre appareil.'}>
                <Action s={s} label="Partager mon lien" onPress={shareLink} />
                <Action s={s} label="Coller un lien" onPress={pasteLink} />
              </Row>
              {(p.events.length === 0 || msg.import) && (
                <Row s={s} title="Ancienne version" text={msg.import ?? 'Reprendre les événements copiés depuis Expo Go.'}>
                  <Action s={s} label="Coller mes événements" onPress={importCopied} />
                </Row>
              )}
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

type S = ReturnType<typeof makeStyles>;

function Row({ title, text, alert, children, s }: { title: string; text: string; alert?: boolean; children?: ReactNode; s: S }) {
  return (
    <View style={s.row}>
      <Text style={s.title} accessibilityRole="header">{title}</Text>
      <Text style={[s.text, alert && s.alert]} accessibilityLiveRegion="polite">{text}</Text>
      <View style={s.actions}>{children}</View>
    </View>
  );
}

function Action({ label, onPress, s }: { label: string; onPress: () => void; s: S }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.action, pressed && { opacity: 0.7 }]}>
      <Text style={s.actionText}>{label}</Text>
    </Pressable>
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
    row: { paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border },
    title: { fontFamily: fonts.bold, fontSize: 17, color: t.text },
    text: { fontFamily: fonts.regular, fontSize: 15, color: t.textMuted, marginTop: 4 },
    alert: { color: t.now },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    action: { minHeight: 44, marginTop: 10, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1.5, borderColor: t.primary, justifyContent: 'center' },
    actionText: { fontFamily: fonts.bold, fontSize: 15, color: t.primary },
  });
