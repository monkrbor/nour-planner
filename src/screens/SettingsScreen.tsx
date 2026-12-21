import { useMemo, useState, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { eraseSave, linkUrl, linkWith } from '../data/sync';
import { formatShortDate, minToHHmm, toISODate } from '../domain/dates';
import { FASTS, hasFast, hijriLabel, ISLAMIC_IDS, islamicEvents, nextFast, toggleFast } from '../domain/hijri';
import type { MosqueSettings } from '../domain/prayerCalc';
import type { Reminder } from '../domain/reminders';
import { PRAYER_LABELS, PRAYER_ORDER, type CalendarEvent } from '../domain/types';
import { addToCalendar, device, enableNotifications, forgetDevice, openGuide, testReminder, type ScheduleResult } from '../notifications';
import { fonts, useTheme, type Theme } from '../theme/theme';
import { haptic, Pressable } from '../ui/motion';
import { widgetLoader } from '../widget/loader';

type Props = {
  mosque: MosqueSettings;
  updateMosque: (fn: (m: MosqueSettings) => MosqueSettings) => void;
  onOpenMosque: () => void;
  onOpenFasts: () => void;
  events: CalendarEvent[];
  updateEvents: (fn: (evs: CalendarEvent[]) => CalendarEvent[]) => void;
  scheduled: ScheduleResult;
  setScheduled: (r: ScheduleResult) => void;
  nextReminder: Reminder | null;
  onClose: () => void;
};

const web = Platform.OS === 'web';
const apple = web && typeof navigator !== 'undefined' && /iPhone|iPad|Mac/.test(navigator.userAgent);

export default function SettingsScreen(p: Props) {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  /** Retour affiché sous la ligne touchée. */
  const [msg, setMsg] = useState<Record<string, string>>({});
  const say = (id: string, text: string) => setMsg((m) => ({ ...m, [id]: text }));
  const [more, setMore] = useState(false);
  const today = toISODate(new Date());

  async function share(id: string, url: string, copied: string) {
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        say(id, copied);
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
      say('widget', 'Script copié. Dans Scriptable : touche +, colle, « Done », puis touche le script une fois.');
    } catch {
      say('widget', 'Copie impossible. Réessaie.');
    }
  }

  async function erase() {
    if (!window.confirm("Effacer tout ton agenda de cet appareil et du serveur ? C'est définitif.")) return;
    try {
      await eraseSave();
      await forgetDevice();
    } catch {
      return say('privacy', 'Effacement incomplet : vérifie ta connexion, puis réessaie.');
    }
    localStorage.clear();
    window.location.reload();
  }

  async function test() {
    const ok = await testReminder();
    say(
      'reminders',
      ok
        ? web ? 'Test envoyé : notification dans quelques secondes' : 'Test envoyé : notification dans 10 s (sonnerie activée)'
        : 'Test impossible. Vérifie ta connexion, puis réessaie.',
    );
  }

  const fast = nextFast(p.events, today);
  const r = p.nextReminder;
  const reminderText =
    p.scheduled === false
      ? web
        ? 'Notifications bloquées sur cet appareil. Le guide te montre comment les autoriser.'
        : 'Notifications désactivées : active-les dans Réglages → Expo Go.'
      : p.scheduled === 'install'
        ? "Installe d'abord l'app sur ton téléphone. Le guide te montre comment."
        : p.scheduled === 'ask'
          ? 'Désactivés sur cet appareil.'
          : p.scheduled === null
            ? 'Pas de réponse du serveur. Vérifie ta connexion, puis réessaie.'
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
          {web && (
            <Row s={s} title="Besoin d'aide ?" text="Tout est expliqué en images, étape par étape.">
              <Action s={s} label="Ouvrir le guide" onPress={() => openGuide()} />
            </Row>
          )}

          <Row s={s} title="Horaires de prière" text={p.mosque.name}>
            <Action s={s} label={p.mosque.configured ? 'Modifier' : 'Choisir'} onPress={p.onOpenMosque} />
          </Row>

          <Row s={s} title="Iqama" text="Minutes entre l'adhan et l'iqama à ta mosquée, affichées dans le widget. Touche une prière : +5 à chaque fois, jusqu'à +30, puis plus rien.">
            {PRAYER_ORDER.map((id) => {
              const n = p.mosque.iqama?.[id];
              return (
                <Action
                  key={id}
                  s={s}
                  label={`${PRAYER_LABELS[id]} ${n == null ? '–' : `+${n}`}`}
                  onPress={() => {
                    const next = n == null ? 5 : n >= 30 ? null : n + 5;
                    p.updateMosque((m) => ({ ...m, iqama: { ...m.iqama, [id]: next ?? undefined } }));
                    haptic.select();
                  }}
                />
              );
            })}
          </Row>

          <Row s={s} title="Rappels" text={msg.reminders ?? reminderText} alert={p.scheduled === false}>
            {p.scheduled === 'ask' && <Action s={s} label="Activer" onPress={() => enableNotifications().then(p.setScheduled)} />}
            {web && p.scheduled === null && <Action s={s} label="Réessayer" onPress={() => enableNotifications().then(p.setScheduled)} />}
            {web && (p.scheduled === false || p.scheduled === 'install') && (
              <Action s={s} label="Voir comment" onPress={() => openGuide(p.scheduled === false ? 'bloquees' : 'installer')} />
            )}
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

          {hijriLabel(today) && (
            <Row
              s={s}
              title="Jeûne"
              text={`Note les jours où tu as jeûné. Plus bas, choisis tes jeûnes surérogatoires : le suhour et l'iftar s'ajoutent à ton agenda, avec un rappel la veille.${fast ? `\nProchain jeûne : ${fast === today ? "aujourd'hui" : formatShortDate(fast)}` : ''}`}
            >
              <Action s={s} label="Suivi du jeûne" onPress={p.onOpenFasts} />
              <View style={s.break} />
              {FASTS.map((f) => (
                <Action
                  key={f.id}
                  s={s}
                  label={f.label}
                  on={hasFast(p.events, f.id)}
                  onPress={() => {
                    p.updateEvents((evs) => toggleFast(evs, f.id, today));
                    haptic.success();
                  }}
                />
              ))}
            </Row>
          )}

          {web && (
            <>
              <Row s={s} title="Partager l'app" text={msg.share ?? "Fais découvrir Nour Planner. Ton agenda n'est pas partagé."}>
                <Action s={s} label="Partager" onPress={() => share('share', location.origin, "Adresse de l'app copiée.")} />
              </Row>
              {!more && (
                <Pressable onPress={() => setMore(true)} accessibilityRole="button" style={s.more}>
                  <Text style={s.title}>Plus d'options</Text>
                  <Text style={s.text}>{apple ? device === 'iphone' ? 'Widgets, calendrier, autres appareils, confidentialité' : 'Calendrier, autres appareils, confidentialité' : 'Autres appareils, confidentialité'}</Text>
                </Pressable>
              )}
              {more && apple && (
                <>
                  <Row s={s} title={device === 'iphone' ? "Calendrier de l'iPhone" : 'Calendrier du Mac'} text="Tes événements et leurs alertes, même sans internet. À ajouter une seule fois.">
                    <Action s={s} label="Ajouter" onPress={addToCalendar} />
                  </Row>
                  {device === 'iphone' && (
                    <Row s={s} title="Widgets iPhone" text={msg.widget ?? "Avec l'app gratuite Scriptable. Ne partage pas ce script."}>
                      <Action s={s} label="Copier le script" onPress={copyWidget} />
                      <Action s={s} label="Voir comment" onPress={() => openGuide('widgets')} />
                    </Row>
                  )}
                </>
              )}
              {more && (
              <>
              <Row s={s} title="Mes appareils" text={msg.sync ?? 'Ton agenda est sauvegardé automatiquement. Ce lien le retrouve sur un autre appareil. Garde-le pour toi : il ouvre tout ton agenda.'}>
                <Action s={s} label="Mon lien privé" onPress={() => share('sync', linkUrl(), "Lien copié. Sur l'autre appareil, touche « Coller un lien ».")} />
                <Action s={s} label="Coller un lien" onPress={pasteLink} />
              </Row>
              <Row
                s={s}
                title="Confidentialité"
                text={
                  msg.privacy ??
                  "Pas de compte, pas de pub, pas de suivi. Ton agenda, tes prières cochées et ta ville sont gardés sur le serveur de l'app (Cloudflare), seulement pour la sauvegarde et les rappels. Le créateur de l'app pourrait techniquement les lire, alors n'y écris rien de secret. La recherche de ville passe par Open-Meteo et BigDataCloud, les horaires de mosquée par Mawaqit."
                }
              >
                <Action s={s} label="Effacer mes données" onPress={erase} />
              </Row>
              </>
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

/** `on` : bouton qui s'allume et s'éteint, plutôt qu'une action. */
function Action({ label, onPress, on, s }: { label: string; onPress: () => void; on?: boolean; s: S }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={on === undefined ? 'button' : 'checkbox'}
      aria-checked={on}
      style={({ pressed }) => [s.action, on && s.actionOn, pressed && { opacity: 0.7 }]}
    >
      <Text style={[s.actionText, on && s.actionTextOn]}>{on ? `✓ ${label}` : label}</Text>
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
    more: { minHeight: 56, paddingVertical: 16 },
    title: { fontFamily: fonts.bold, fontSize: 17, color: t.text },
    text: { fontFamily: fonts.regular, fontSize: 15, color: t.textMuted, marginTop: 4 },
    alert: { color: t.now },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    action: { minHeight: 44, marginTop: 10, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1.5, borderColor: t.primary, justifyContent: 'center' },
    break: { width: '100%' },
    actionOn: { backgroundColor: t.primary },
    actionTextOn: { color: t.onPrimary },
    actionText: { fontFamily: fonts.bold, fontSize: 15, color: t.primary },
  });
