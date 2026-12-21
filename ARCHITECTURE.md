# Nour Planner — Plan d'architecture

> Plan de départ, gardé pour mémoire. L'app réelle est plus simple (web-app, Cloudflare Workers et D1, pas de compte) : voir [README.md](README.md) et [NOTES.md](NOTES.md).

Calendrier personnel gratuit, organisé autour des cinq prières. iOS + Android, interface en français, mode clair et mode sombre.

---

## 1. Stack technique

| Couche | Choix | Pourquoi |
|---|---|---|
| App mobile | **React Native + Expo (TypeScript)** | Une seule base de code pour iOS et Android, builds cloud (EAS) gratuits pour démarrer, mises à jour OTA. |
| Navigation | Expo Router | Routage par fichiers, liens profonds (ouvrir l'événement depuis une notification). |
| Stockage local | **expo-sqlite** + Drizzle ORM | Fonctionne hors ligne. La base locale est la source de vérité de l'app. |
| État UI | Zustand + TanStack Query | Simple et léger. |
| Backend / compte / synchro | **Supabase** (Postgres, Auth, Row Level Security) | Offre gratuite généreuse, auth e-mail, Apple et Google, SQL standard, pas d'enfermement chez un fournisseur. |
| Notifications | expo-notifications + **module natif Android** (canal « alarme ») + Critical Alerts sur iOS si Apple les accorde | Voir §4 : c'est la partie la plus délicate. |
| Horaires de prière | Proxy Mawaqit (Supabase Edge Function) + cache local, et calcul local en secours (lib `adhan`) | Voir §3. |
| Police | **Atkinson Hyperlegible** (une seule famille) | Conçue pour la lisibilité (malvoyance), licence libre. |
| Tests | Jest (moteur de récurrence, ancrage aux prières), Maestro (parcours E2E) | |

Monétisation : aucune. Les coûts restent proches de zéro (offre gratuite de Supabase, EAS gratuit). Un bouton de don facultatif pourra être ajouté plus tard. Aucune publicité.

---

## 2. Modèle de données

### Côté client (SQLite) et serveur (Postgres) : mêmes tables

```
profiles        id (uuid = auth.uid), display_name, mosque_id, sound ('adhan'|'classique'),
                theme ('system'|'light'|'dark'), prayer_block_min (défaut 20), updated_at

mosques_cache   id (slug Mawaqit), name, city, lat, lng, fetched_at

prayer_times    mosque_id, date (YYYY-MM-DD), fajr, sunrise, dhuhr, asr, maghrib, isha (HH:mm),
                source ('mawaqit'|'calcul'), PK (mosque_id, date)

events          id (uuid), user_id, title, notes,
                start_date (YYYY-MM-DD),            -- premier jour de la série
                timing_type ('fixed'|'prayer'),
                time (HH:mm)          -- si fixed
                prayer ('fajr'|'dhuhr'|'asr'|'maghrib'|'isha'), position ('before'|'after'),
                offset_min            -- si prayer
                duration_min,
                recurrence (JSON),    -- voir §5
                reminders (JSON int[]) -- minutes avant ; 0 = à l'heure exacte
                updated_at, deleted_at (soft delete), version

event_exceptions  event_id, date (YYYY-MM-DD), deleted (bool),
                  override (JSON partiel : title, time, duration_min, reminders…),
                  updated_at, PK (event_id, date)
```

Principes :
- **Une série = une ligne** dans `events`. Les occurrences sont calculées à la volée et jamais stockées.
- **Modifier ou supprimer une seule occurrence** crée une ligne dans `event_exceptions`. Pour toute la série, on modifie la ligne `events`.
- **Ancrage aux prières** : « Sport après le Maghreb » est stocké comme `prayer=maghrib, position=after`, pas comme une heure fixe. L'heure réelle est recalculée chaque jour à partir des horaires de la mosquée, donc l'événement suit le décalage du Maghreb au fil des saisons.
- UUID générés côté client : on peut créer hors ligne sans collision.
- Row Level Security Supabase : `user_id = auth.uid()` sur toutes les tables personnelles.

---

## 3. Horaires Mawaqit

**Point d'attention.** Mawaqit ne propose pas d'API publique documentée. Les points d'accès utilisés par leurs propres apps ne sont pas garantis, et leurs conditions d'utilisation encadrent la réutilisation. Avant la mise en production, il faut **contacter Mawaqit** pour obtenir un accord ou une clé (ils sont ouverts aux projets associatifs). En attendant :

1. **Edge Function `mosques`** sur Supabase : recherche de mosquée (nom, ville, géolocalisation) et horaires sur 30 jours. Elle sert de proxy : l'app ne dépend jamais directement du format Mawaqit, et la clé reste côté serveur.
2. **Cache local** : 30 jours d'horaires stockés dans `prayer_times`, rafraîchis en arrière-plan (expo-background-task). L'app fonctionne hors ligne.
3. **Écran de vérification** : après le choix de la mosquée, l'app affiche les horaires du jour et de la semaine. L'utilisateur confirme avant que les prières soient placées dans le calendrier.
4. **Secours** : si Mawaqit est inaccessible, les horaires sont calculés localement (lib `adhan`, méthode UOIF ou MWL au choix) et un bandeau « horaires calculés, non vérifiés » s'affiche.

L'interface `PrayerTimesProvider` (déjà présente dans le code) isole cette source : le calendrier ne sait pas d'où viennent les horaires.

---

## 4. Notifications « fortes »

Objectif : un son et une notification visible, **même en mode silencieux**, avec le choix entre adhan et sonnerie classique.

### Android (faisable entièrement)
- Canal de notification dédié `rappels_forts`, importance MAX, son personnalisé (adhan.mp3 ou classique.mp3 dans `res/raw`), **`AudioAttributes.USAGE_ALARM`**. Le son passe par le volume *alarme*, qui n'est pas coupé par le mode silencieux ou vibreur.
- Planification exacte avec `AlarmManager.setAlarmClock()` (permission `SCHEDULE_EXACT_ALARM` ou `USE_EXACT_ALARM` pour une app calendrier). Les alarmes sont exactes même en mode Doze.
- Écran plein écran optionnel (`USE_FULL_SCREEN_INTENT`) comme un réveil, avec les boutons « Arrêter » et « Rappeler dans 5 min ».
- Ne Pas Déranger : on demande à l'utilisateur l'accès `ACCESS_NOTIFICATION_POLICY`, de façon facultative et expliquée.
- Ces réglages se font dans un petit **module natif Expo** (Expo Modules API), car expo-notifications ne règle pas l'usage audio « alarme ».
- Le canal Android fige le son à sa création. Il faut donc **un canal par son** (`rappels_adhan`, `rappels_classique`).

### iOS (contraint par Apple)
- Passer outre le mode silencieux n'est possible qu'avec les **Critical Alerts**. Ce droit (entitlement) doit être **demandé à Apple** et il est rarement accordé hors santé et sécurité. On en fera la demande, sans garantie de réponse positive.
- Plan B, livré dans tous les cas : notifications **Time Sensitive** (traversent les modes Concentration), son personnalisé de 30 s maximum (limite iOS), message clair dans l'onboarding : « Sur iPhone, laissez le bouton latéral en mode sonnerie pour entendre l'adhan ».
- Sur iOS 26+, si AlarmKit est disponible, l'utiliser : c'est l'API officielle d'alarmes pour les apps tierces et elle sonne en mode silencieux. **À vérifier au moment du développement iOS.**

### Planification
- iOS limite à **64 notifications en attente**. On planifie donc une fenêtre glissante : les N prochains rappels sur ~7 jours, recalculés à chaque ouverture de l'app, à chaque synchro, à chaque changement d'horaires et via la tâche de fond quotidienne.
- Chaque rappel a un identifiant déterministe `eventId:date:minutesAvant`. La replanification est donc idempotente : on annule ce qui a disparu et on ajoute ce qui manque.
- Plusieurs rappels par événement (ex. `[10, 0]` = 10 min avant + à l'heure exacte).

---

## 5. Moteur de récurrence

Format volontairement réduit, qui couvre exactement le besoin et reste facile à tester :

```ts
type Recurrence =
  | { kind: 'none' }
  | { kind: 'daily';   until?: string }
  | { kind: 'weekly';  weekdays: number[]; until?: string } // [1] = tous les lundis ; [1,3] = lun+mer
  | { kind: 'monthly'; until?: string }                      // même jour du mois (31 → mois sans 31 ignorés)
  | { kind: 'dates';   dates: string[] }                     // dates cochées à la main, sans répétition
```

- « Toutes les semaines » = `weekly` avec le jour de `start_date`. « Tous les lundis » = `weekly` avec `[1]`.
- « Plusieurs lundis précis » = `dates` : l'utilisateur coche dans un mini-calendrier, rien d'autre ne se répète.
- L'algorithme `occursOn(event, date)` est **en O(1) par jour** (pas d'expansion de toute la série). Il suffit pour toutes les vues : jour, semaine, mois et année (365 appels par événement).
- Ensuite viennent les exceptions (`deleted` ou `override`), puis l'ancrage aux prières qui calcule l'heure réelle.
- « Modifier toute la série » modifie la ligne `events`. « Seulement cette occurrence » ajoute une exception. Plus tard, on pourra ajouter « cette occurrence et les suivantes » : la série est coupée (`until`) et une nouvelle est créée.
- Export RRULE (RFC 5545) possible plus tard pour l'interopérabilité .ics.

Le code est dans `src/domain/recurrence.ts`.

---

## 6. Synchronisation multi-appareils

Architecture **offline-first** :

1. Toute écriture va d'abord dans SQLite, avec `updated_at` (horloge client) et `dirty = 1`.
2. **Push** : les lignes `dirty` sont envoyées par upsert vers Supabase, en lots.
3. **Pull** : `select * where updated_at > last_pulled_at`, plus Supabase Realtime pour recevoir les changements en direct quand l'app est ouverte.
4. **Conflits** : *last-write-wins* par ligne, avec un `version` incrémenté côté serveur (un trigger Postgres pose `updated_at = now()` pour éviter les horloges déréglées). Les exceptions d'occurrence sont des lignes séparées, donc modifier deux occurrences différentes sur deux appareils ne crée pas de conflit.
5. **Suppressions** : soft delete (`deleted_at`), purgées après 30 jours.
6. Après chaque pull, on **replanifie les notifications locales** (§4). Les rappels ne passent pas par des push serveur : ils restent fiables hors ligne.

Sans compte, l'app fonctionne entièrement en local. La création d'un compte déclenche simplement un premier push.

---

## 7. Design et accessibilité

- Couleurs : fond crème `#FBF7EE`, vert profond `#1F5B45` pour les actions, doré `#B8955A` pour les accents fins uniquement. En mode sombre : fond `#14181A`, vert éclairci `#6FBF9A`.
- Prières : **blocs colorés pleine largeur** sur la timeline, une teinte douce par prière. Le reste (événements) est en cartes blanches aérées.
- Contrastes vérifiés AA (4,5:1 minimum pour le texte), cibles tactiles ≥ 44 pt, `allowFontScaling` respecté, `accessibilityLabel` en français sur chaque bloc (« Asr, 14 h 32 »), navigation au lecteur d'écran dans l'ordre chronologique.

---

## 8. Arborescence (cible)

```
app/                     écrans (Expo Router)
src/
  domain/                logique pure, testée : types, recurrence, anchoring, prayers
  data/                  SQLite, repositories, sync Supabase
  notifications/         planificateur + module natif Android
  theme/                 couleurs, typo, ThemeProvider
  components/            DayTimeline, PrayerBlock, EventCard…
  screens/               DayScreen, WeekScreen, MonthScreen, YearScreen, MosquePicker
supabase/                migrations SQL, edge functions
```

## 9. Étapes proposées

1. **Vue jour** (livrée ici, données de démo) → validation du design.
2. Création et modification d'événement (récurrence, ancrage aux prières, rappels).
3. SQLite + choix de la mosquée + écran de vérification des horaires.
4. Notifications (module Android, puis iOS).
5. Vues semaine, mois et année.
6. Compte + synchronisation Supabase.
7. Tests sur appareils réels, accessibilité (VoiceOver et TalkBack), publication sur les stores.
