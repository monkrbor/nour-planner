import * as Location from 'expo-location';
import { createElement, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../ui/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fetchMosque, parseMosqueSlug } from '../data/mawaqit';
import { capitalize, formatLongDate } from '../domain/dates';
import { computeTimes, methodForCountry, type MosqueSettings } from '../domain/prayerCalc';
import { PRAYER_LABELS, PRAYER_ORDER, type ISODate } from '../domain/types';
import { needsInstall, openGuide } from '../notifications';
import { fonts, useTheme, type Theme } from '../theme/theme';

type Props = {
  value: MosqueSettings;
  date: ISODate;
  onSave: (m: MosqueSettings) => void;
  onClose: () => void;
};

/** Nom « Ville, Pays » et méthode de calcul d'après le pays du point trouvé. */
async function place(lat: number, lng: number, typed?: string): Promise<MosqueSettings> {
  if (Platform.OS === 'web') {
    // expo-location ne sait pas trouver le nom d'un lieu dans un navigateur : service gratuit sans clé.
    const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=fr`, { signal: AbortSignal.timeout(15_000) })
      .then((x) => x.json())
      .catch(() => null);
    const name = [r?.city || r?.locality || typed, r?.countryName].filter(Boolean).join(', ') || 'Ma position';
    return { name, lat, lng, method: methodForCountry(r?.countryCode) };
  }
  const [p] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
  const name = [p?.city ?? typed, p?.country].filter(Boolean).join(', ') || 'Ma position';
  return { name, lat, lng, method: methodForCountry(p?.isoCountryCode) };
}

export default function MosqueScreen({ value, date, onSave, onClose }: Props) {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const first = !value.configured;
  const [install, setInstall] = useState(() => first && needsInstall());
  // shortcut: Mawaqit chiffre ses horaires depuis décembre 2026 : proposé seulement à qui l'avait déjà ; le remettre pour tous s'ils donnent un accès.
  const mawaqit = !!value.slug;
  const [link, setLink] = useState(value.slug ? `https://mawaqit.net/fr/${value.slug}` : '');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [found, setFound] = useState<MosqueSettings | null>(null);
  /** Plusieurs villes du même nom : l'utilisateur choisit la sienne. */
  const [choices, setChoices] = useState<{ area: string; place: MosqueSettings }[]>([]);

  async function run(waiting: string, find: () => Promise<MosqueSettings | null>) {
    setBusy(true);
    setChoices([]);
    setFound(null);
    setStatus(waiting);
    try {
      setFound(await find());
      setStatus(null);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Une erreur est survenue. Réessaie.');
    } finally {
      setBusy(false);
    }
  }

  const fromMawaqit = () =>
    run('Lecture de la page Mawaqit…', async () => {
      const slug = parseMosqueSlug(link);
      if (!slug) throw new Error('Colle le lien de la page de ta mosquée sur mawaqit.net.');
      const mq = await fetchMosque(slug);
      return { name: mq.name, lat: mq.lat, lng: mq.lng, method: value.method, slug, calendar: mq.calendar, fetchedMonth: date.slice(0, 7) };
    });

  const fromCity = () =>
    run('Recherche de la ville…', async () => {
      const typed = city.trim();
      if (!typed) throw new Error('Écris le nom de ta ville.');
      if (Platform.OS === 'web') {
        // Recherche de ville gratuite et sans clé (Open-Meteo) : expo-location ne la fait pas dans un navigateur.
        const q = encodeURIComponent(typed.split(',')[0].trim());
        const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=fr&name=${q}`, { signal: AbortSignal.timeout(15_000) })
          .then((x) => x.json())
          .catch(() => {
            throw new Error('Recherche impossible. Vérifie ta connexion, puis touche « Chercher » encore une fois.');
          });
        type City = { name: string; country?: string; country_code?: string; admin1?: string; admin2?: string; latitude: number; longitude: number };
        const cities = ((r?.results ?? []) as City[]).map((c) => ({
          area: [c.admin2 ?? c.admin1, c.country].filter(Boolean).join(', '),
          place: { name: [c.name, c.country].filter(Boolean).join(', '), lat: c.latitude, lng: c.longitude, method: methodForCountry(c.country_code) },
        }));
        if (!cities.length) throw new Error("Ville introuvable. Vérifie l'orthographe.");
        if (cities.length === 1) return cities[0].place;
        setChoices(cities);
        return null;
      }
      const results = await Location.geocodeAsync(typed).catch(() => {
        throw new Error('Recherche impossible. Vérifie ta connexion.');
      });
      if (!results[0]) throw new Error("Ville introuvable. Vérifie l'orthographe, ou ajoute le pays (ex. « Lyon, France »).");
      return place(results[0].latitude, results[0].longitude, typed);
    });

  const fromGps = () =>
    run('Recherche de ta position…', async () => {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (!granted) throw new Error('Position refusée. Ce n\'est pas grave : écris ta ville juste au-dessus.');
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => {
        throw new Error('Position introuvable. Écris plutôt ta ville juste au-dessus.');
      });
      return place(coords.latitude, coords.longitude);
    });

  const times = found && computeTimes(found, date);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <View style={[s.root, { paddingTop: insets.top || 12 }]}>
        <View style={s.topBar}>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12} style={s.topBtn}>
            <Text style={s.link}>{first ? 'Plus tard' : 'Fermer'}</Text>
          </Pressable>
          <Text style={s.topTitle} accessibilityRole="header">{first ? 'Bienvenue' : 'Horaires de prière'}</Text>
          <View style={s.topBtn} />
        </View>

        <ScrollView contentContainerStyle={[s.body, { paddingBottom: 40 + insets.bottom }]} keyboardShouldPersistTaps="handled">
          {install ? (
            <>
              <Text style={s.big}>Installe l'app sur ton iPhone</Text>
              <Text style={s.lead}>C'est gratuit, et c'est ce qui permet de recevoir les rappels.</Text>
              {[
                'Touche le bouton Partager, en bas de l\'écran. Tu ne le vois pas ? Touche d\'abord les trois points •••, puis « Partager ».',
                "Fais glisser la liste vers le haut et touche « Sur l'écran d'accueil ».",
                'Touche « Ajouter », en haut à droite.',
                'Ferme Safari. Ouvre Nour Planner avec sa nouvelle icône verte.',
              ].map((t, i) => (
                <View key={t} style={s.step}>
                  <Text style={s.stepNum}>{i + 1}</Text>
                  <Text style={[s.lead, s.flex]}>{t}</Text>
                  {i === 0 && <ShareIcon color={theme.primary} />}
                </View>
              ))}
              <Text style={[s.hint, { marginTop: 20 }]}>Tu ne vois pas « Sur l'écran d'accueil » ? Ouvre ce lien dans Safari.</Text>
              <Button text="Voir le guide en images" onPress={() => openGuide('installer')} disabled={false} primary s={s} />
              <Button text="Continuer sans installer" onPress={() => setInstall(false)} disabled={false} s={s} />
            </>
          ) : (
            <>
              {first ? (
                <>
                  <Text style={s.big}>Ton agenda autour des 5 prières</Text>
                  <Text style={s.lead}>Où es-tu ? On calcule les bons horaires pour toi.</Text>
                </>
              ) : (
                <Text style={s.hint}>
                  Actuellement : {value.name} · {value.calendar ? 'horaires Mawaqit' : 'horaires calculés'}
                </Text>
              )}
              <Button text="Utiliser ma position" onPress={fromGps} disabled={busy} primary s={s} />

              <Text style={s.label}>Ou écris ta ville</Text>
              <TextInput
                value={city}
                onChangeText={setCity}
                placeholder="Ex. Lyon"
                placeholderTextColor={theme.textMuted}
                returnKeyType="search"
                onSubmitEditing={fromCity}
                style={s.input}
                accessibilityLabel="Ta ville"
              />
              {city.trim() !== '' && <Button text="Chercher" onPress={fromCity} disabled={busy} s={s} />}

              {choices.length > 0 && (
                <>
                  <Text style={s.label}>Laquelle est la tienne ?</Text>
                  {choices.map((c) => (
                    <Pressable
                      key={`${c.place.lat},${c.place.lng}`}
                      onPress={() => {
                        setChoices([]);
                        setFound(c.place);
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [s.choice, pressed && { opacity: 0.7 }]}
                    >
                      <Text style={s.choiceName}>{c.place.name.split(',')[0]}</Text>
                      <Text style={s.choiceArea}>{c.area}</Text>
                    </Pressable>
                  ))}
                </>
              )}

              {mawaqit && (
                <>
                  <Text style={s.label}>Ma mosquée sur Mawaqit</Text>
                  <Text style={s.hint}>Ouvre la page de ta mosquée sur mawaqit.net, copie le lien et colle-le ici.</Text>
                  <TextInput
                    value={link}
                    onChangeText={setLink}
                    placeholder="https://mawaqit.net/fr/ma-mosquee"
                    placeholderTextColor={theme.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    returnKeyType="go"
                    onSubmitEditing={fromMawaqit}
                    style={s.input}
                    accessibilityLabel="Lien Mawaqit de ta mosquée"
                  />
                  <Button text="Vérifier" onPress={fromMawaqit} disabled={busy} s={s} />
                </>
              )}
            </>
          )}

          {(busy || status) && (
            <View style={s.statusRow} accessibilityLiveRegion="polite">
              {busy && <ActivityIndicator color={theme.primary} />}
              <Text style={[s.hint, s.flex]}>{status}</Text>
            </View>
          )}

          {found && times && (
            <View style={s.card}>
              <Text style={s.cardTitle}>{found.name}</Text>
              <Text style={s.hint}>
                {found.calendar ? 'Horaires affichés par la mosquée' : 'Horaires calculés pour ce lieu'} ·{' '}
                {capitalize(formatLongDate(date))}
              </Text>
              <Pressable
                onPress={() => onSave({ ...found, configured: true })}
                accessibilityRole="button"
                style={({ pressed }) => [s.primary, pressed && { opacity: 0.8 }]}
              >
                <Text style={s.primaryText}>Utiliser ces horaires</Text>
              </Pressable>
              {PRAYER_ORDER.map((p) => (
                <View key={p} style={[s.row, { backgroundColor: theme.prayer[p].bg, borderLeftColor: theme.prayer[p].edge }]}>
                  <Text style={[s.rowName, { color: theme.prayer[p].text }]}>{PRAYER_LABELS[p]}</Text>
                  <Text style={[s.rowTime, { color: theme.prayer[p].text }]}>{times[p]}</Text>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Le dessin du bouton Partager de l'iPhone (web seulement, comme cet écran d'installation). */
function ShareIcon({ color }: { color: string }) {
  return createElement(
    'svg',
    { width: 34, height: 40, viewBox: '0 0 24 28', fill: 'none', stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style: { marginTop: 6 } },
    createElement('path', { d: 'M8 11H4v14h16V11h-4M12 18V3M7 8l5-5 5 5' }),
  );
}

function Button({ text, onPress, disabled, primary, s }: { primary?: boolean; text: string; onPress: () => void; disabled: boolean; s: ReturnType<typeof makeStyles> }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      aria-disabled={disabled}
      style={({ pressed }) => [primary ? s.primary : s.secondary, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Text style={primary ? s.primaryText : s.secondaryText}>{text}</Text>
    </Pressable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: t.bg },
    flex: { flex: 1 },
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
    body: { padding: 16 },
    big: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.5, color: t.text, marginTop: 12 },
    lead: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 24, color: t.text, marginTop: 6 },
    step: { flexDirection: 'row', gap: 14, marginTop: 18 },
    stepNum: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 34, color: t.primary, width: 18 },
    choice: { minHeight: 56, justifyContent: 'center', marginTop: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface },
    choiceName: { fontFamily: fonts.bold, fontSize: 17, color: t.text },
    choiceArea: { fontFamily: fonts.regular, fontSize: 15, color: t.textMuted },
    label: { fontFamily: fonts.bold, fontSize: 15, color: t.text, marginTop: 22, marginBottom: 4 },
    hint: { fontFamily: fonts.regular, fontSize: 14, color: t.textMuted, marginTop: 4, marginBottom: 6 },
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
    secondary: {
      minHeight: 48,
      marginTop: 10,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: t.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryText: { fontFamily: fonts.bold, fontSize: 16, color: t.primary },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
    card: { marginTop: 20, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: t.accent, backgroundColor: t.surface },
    cardTitle: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: -0.3, color: t.text },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      borderLeftWidth: 4,
      borderRadius: 8,
      paddingHorizontal: 12,
      marginTop: 8,
      minHeight: 48,
    },
    rowName: { flex: 1, fontFamily: fonts.bold, fontSize: 16 },
    rowTime: { fontFamily: fonts.bold, fontSize: 18 },
    primary: {
      minHeight: 52,
      marginTop: 16,
      borderRadius: 12,
      backgroundColor: t.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryText: { fontFamily: fonts.bold, fontSize: 17, color: t.onPrimary },
  });
