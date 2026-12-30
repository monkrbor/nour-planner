
## But
Calendrier personnel pour musulmans, gratuit et accessible. Organiser la journée autour des cinq prières, ne rater aucun rappel.

## Fonctionnalités
- Vues jour, semaine, mois, année. Les cinq prières en repères fixes.
- Événements placés avant ou après une prière (ex. "Sport après le Maghreb").
- Horaires Mawaqit : choix de la mosquée, horaires affichés et utilisés.
- Événements : titre, date, heure, durée, répétition (tous les jours, semaines, mois, un jour précis comme tous les lundis, ou des dates choisies).
- Rappels : un ou plusieurs par événement (ex. 10 min avant, à l'heure exacte).
- Notifications fortes : sonnerie même en silencieux. Son adhan ou sonnerie classique.
- Compte utilisateur, synchro entre appareils.

## Contraintes
- Gratuit, sans pub intrusive.
- Accessible : texte lisible, contrastes suffisants.
- Design : fond crème, vert profond pour les actions, doré discret, mode sombre.
- Interface en français.

## Stack
- Expo SDK 58 (React Native 0.88), TypeScript, iOS et Android. Testé avec Expo Go sur iPhone et en version web.
- Police unique : Atkinson Hyperlegible.
- Stockage local : AsyncStorage (une clé JSON pour les événements, une pour la mosquée).
- Horaires : calendrier annuel lu sur la page Mawaqit de la mosquée ; sinon calculés sur le téléphone avec la bibliothèque `adhan`. Ville et position : `expo-location`.
- Vibrations : `expo-haptics`. Animations : `Animated` de React Native (ressorts sans rebond), composant commun `src/ui/motion.tsx`.
- Notifications : `expo-notifications` (notifications locales programmées).
- Tests : Jest (`npm test`), vérification des types (`npm run typecheck`).
- Lancer : `npx expo start --lan`, puis scanner le QR code avec Expo Go (même compte Expo sur le PC et l'iPhone).

## État
_Mis à jour le 21 décembre 2026._

- Fait :
  - Vue jour : prières en blocs colorés, ligne « maintenant », compte à rebours jusqu'à la prochaine prière, navigation jour par jour, mode sombre.
  - Onglets Jour / Semaine / Mois / Année. Semaine : liste des 7 jours avec les horaires de prière et les événements. Mois : grille avec une pastille de couleur par événement. Année : 12 mini-calendriers, jours occupés soulignés. Toucher un jour ouvre la journée, toucher un mois ouvre le mois. Les flèches avancent d'un jour, d'une semaine, d'un mois ou d'un an.
  - Toucher façon Apple : chaque bouton s'enfonce légèrement en ressort dès qu'on le touche ; la pastille des onglets glisse ; le contenu arrive du côté où l'on navigue (‹ gauche, › droite) ; titres resserrés. Vibrations légères (changer de vue, enregistrer, supprimer). Tout respecte le réglage « Réduire les animations » de l'iPhone.
  - Couleur par événement (vert, bleu, violet, rose, orange, gris ou aucune), commune à toute la série.
  - Formulaire « + » : créer, modifier, supprimer un événement ; heure fixe ou avant/après une prière avec décalage ; durée ; répétitions (aucune, tous les jours, certains jours de la semaine, tous les mois, dates cochées sur 4 semaines) ; plusieurs rappels.
  - Modifier ou supprimer une seule occurrence ou toute la série.
  - Toucher une prière ouvre le formulaire réglé sur « Après cette prière ».
  - Sauvegarde sur l'appareil (gardé après fermeture de l'app).
  - Écran « Horaires de prière » (s'ouvre tout seul au 1er lancement) : coller le lien Mawaqit de sa mosquée → l'app affiche le nom et les horaires du jour → « Utiliser ces horaires ». Calendrier de l'année gardé sur le téléphone, relu une fois par mois (l'ancien est gardé si ça échoue).
  - Sans Mawaqit : saisir sa ville (l'app affiche « Ville, Pays » pour valider) ou utiliser sa position. Horaires calculés, méthode choisie d'après le pays (France/Belgique/Suisse : 12°, Arabie saoudite : Umm al-Qura, ailleurs : Ligue islamique mondiale). Plus de degrés ni d'ajustement à la minute.
  - Rappels programmés en notifications locales sur 7 jours glissants (60 au maximum, limite iOS).
  - En haut de l'écran : « Prochain rappel : Titre à HH:MM » + bouton « Tester » (notification d'essai dans 10 s).
  - Rappels par défaut d'un nouvel événement : 10 min avant + à l'heure exacte.
  - 22 tests automatiques (navigation semaine/mois, couleurs, récurrence, ancrage aux prières, rappels, horaires Mawaqit et calculés, lecture du lien et de la page Mawaqit, validation).
- Publication sans PC (11 déc.) : EAS Update gratuit, projet @tiopm/nour-planner, branche `main`, runtimeVersion `exposdk:58.0.0` (policy sdkVersion, obligatoire pour Expo Go). S'ouvre dans Expo Go connecté au même compte Expo. Republier après chaque changement : `npx eas-cli update --branch main --platform ios --environment production --message "..."`.
- Code (11 déc.) : dans Documents\NourPlanner, dépôt git sur la branche `main`. Dépôt GitHub privé : https://github.com/monkrbor/nour-planner (envoyer avec `git push`).
- Web-app (11 déc.), solution principale, sans Expo Go : https://nour-planner.nour-planner.workers.dev (Cloudflare Workers, offre gratuite, compte Cloudflare de l'utilisateur).
  - Installable sur l'écran d'accueil (`public/manifest.json`, icônes) ; marche hors connexion (`public/sw.js` : page en réseau d'abord mais copie gardée après 3 s ou sans réseau, script de la page gardé avec elle ; autres fichiers depuis la copie gardée).
  - Rappels : l'app envoie au serveur la liste des rappels des 30 prochains jours (`src/notifications.web.ts` → `/api/sync`), le serveur (`server/worker.ts`) vérifie chaque minute et envoie les notifications Web Push (`server/webpush.ts`, chiffrement + VAPID sans dépendance, testés dans `server/server.test.ts`). Bouton « Activer » (l'iPhone n'autorise qu'après un appui), « Tester » = push immédiat.
  - Sur iPhone, les notifications ne marchent que si l'app est ouverte depuis l'icône de l'écran d'accueil (iOS 16.4+), avec internet au moment du rappel.
  - Stockage serveur : base D1 `nour-planner` (voir « Ouverture au public »). Clé VAPID publique dans `wrangler.toml` et `src/notifications.web.ts` ; clé privée = secret Cloudflare `VAPID_PRIVATE_JWK` (copie locale dans `.dev.vars`, ignoré par git). Si la clé privée change, chaque appareil doit réactiver les notifications.
  - Calendrier de l'iPhone (18 déc.) : chaque appareil a un jeton aléatoire (`nour.device.token`). À chaque changement, l'app envoie au serveur les occurrences des 30 prochains jours ; le serveur les garde dans la table D1 `devices` et les sert en .ics sur `/api/cal/<jeton>.ics`, avec les alertes. Bouton « Ajouter » (web) = abonnement `webcal://` : l'iPhone relit le calendrier régulièrement et sonne lui-même, même sans internet. Qui connaît l'adresse voit les événements. Il faut ouvrir l'app au moins une fois par mois. Vérifié le 18 déc. sur l'iPhone : abonnement accepté, événements visibles dans Calendrier ; alerte en mode avion pas encore testée.
  - Appareils (18 déc.) : clé = jeton, plus l'adresse push. Liste pleine (20) : un nouvel appareil est refusé au lieu d'en chasser un. Titres trop longs coupés, plus rejetés.
  - Sauvegarde et synchro (18 déc., web) : `src/data/sync.ts`. Clé aléatoire `nour.sync.key` (différente du jeton push/calendrier) ; événements + cochés + mosquée envoyés 1,5 s après chaque modification sur `PUT /api/data/<clé>` (table D1 `saves`), relus à l'ouverture et au retour dans l'app. Le plus récent gagne (`at`) ; deux appareils modifiés hors connexion : le dernier envoyé écrase l'autre. Lier : « Partager » le lien `/#lien=<clé>`, puis « Coller un lien » dans l'autre appareil (sur iPhone, l'app de l'écran d'accueil a son propre stockage, séparé de Safari) ; ses événements sont ajoutés à ceux du groupe.
  - Cocher « fait » (18 déc.) : prières et événements, jusqu'à aujourd'hui. `src/domain/done.ts`, clé `nour.done.v1`, gardé 400 jours. Série = fois de suite sur les jours où l'événement a lieu.
  - Suivi (21 déc.) : `tracked` sur l'événement, activé dans le formulaire (« Activer le suivi », vaut pour toute la série). Seuls les événements suivis se cochent, sur la carte ou dans le formulaire. Aperçu : « Fait / Pas fait / À faire » en semaine, ✓ ou cercle vide en mois. Les prières restent toujours cochables.
  - Widgets iPhone (21 déc.) : app gratuite Scriptable. Bouton « Copier » (web) = petit script (`src/widget/loader.ts`) avec la clé de synchro ; il télécharge `/widget.js` et le garde. `src/widget/scriptable.js` dessine, `src/widget/data.ts` calcule sur l'iPhone avec le code du domaine, depuis `/api/data/<clé>` (dernière copie gardée hors connexion). Paramètre du widget : priere, journee, suivi, ramadan ; écran verrouillé = prochaine prière. Après « Coller un lien », la clé change : recopier le script. Toucher le widget ouvre `webapp://…` (non documenté par Apple, à confirmer sur l'iPhone).
  - **Mise en ligne : `npm run deploy`** (export web + widget.js + wrangler). `expo export` seul efface `dist/widget.js`.
  - Vue jour (21 déc.) : `dayBlocks` (`src/domain/anchoring.ts`) place prières et événements ensemble ; ce qui se chevauche se partage la largeur à parts égales, rien n'est recouvert.
  - Paramètres (21 déc.) : `src/screens/SettingsScreen.tsx`, bouton ⚙ en haut à droite (point rouge = rappels à activer). Mosquée, rappels, Ramadan et Jumu'a, calendrier iPhone, widgets, sauvegarde et appareils. L'en-tête ne garde que la date et la prochaine prière.
  - Écran vide après mise en ligne (21 déc., corrigé) : une ancienne page demandait un script supprimé et recevait index.html. Maintenant vraie 404 (`not_found_handling = "none"`), rechargement automatique (`public/index.html`), nouveau cache `nour-planner-2` rempli avant de supprimer l'ancien.
  - Ouverture au public (21 déc.) : stockage passé de KV à D1 (`server/migrations/`, tables `devices` et `saves`). Offre gratuite : 100 000 écritures et 100 000 requêtes par jour, 500 Mo, environ 45 rappels par minute (le reste part la minute suivante, abandon après 15 min). Limite de 100 demandes par minute et par adresse IP. Appareil jamais rouvert pendant 90 jours : effacé ; les sauvegardes ne sont jamais effacées automatiquement. L'ancien espace KV a été supprimé le 21 déc., après vérification sur l'iPhone. Pas de contact public affiché (choix du 21 déc.).
  - Démarrage simplifié (21 déc.) : sur iPhone dans Safari, étapes d'installation d'abord ; puis position ou ville ; Mawaqit en second. Un seul conseil à la fois sous l'en-tête (`tip` dans DayScreen). Formulaire : rappels, suivi et couleur repliés. Paramètres : partager l'app (sans l'agenda), lien privé, confidentialité, effacer mes données (`DELETE /api/data/<clé>` et `/api/device/<jeton>`).
  - Simplification (21 déc.) : toucher une heure vide de la journée crée un événement à cette demi-heure ; formulaire = titre, moment, puis une ligne par réglage qui se déplie (`Line`) ; événement répété = deux boutons de suppression (ce jour, toute la série avec confirmation) ; Paramètres : le secondaire sous « Plus d'options ». Widget « suivi » : plus de nombre de prières faites (demande de l'utilisateur).
  - Rond à cocher d'office (30 déc.) : `tracked` vaut true pour un nouvel événement créé dans le formulaire ; la ligne « Enlever le rond à cocher » le retire. Les événements déjà enregistrés ne changent pas.
  - Nom très long (30 déc.) : signalé « impossible à cocher », non reproduit sur PC (1 à 4 à la même heure, jour et semaine) ; essai ajouté dans `essai.mjs`. À confirmer sur iPhone. Les essais de notification échouent parfois (service de notifications du navigateur) : relancer.
  - Logique revue (22 déc.) : widgets sans compte à rebours (celui de Scriptable repart vers le haut après zéro), horaires de demain après l'Ichaa (`board`), rien de déjà coché dans « À prévoir », relecture demandée au prochain changement (1 h au plus, pour ménager le quota de l'iPhone). App : heure relue au retour dans l'app, une prière ne se coche pas avant son heure, « de suite » seulement aujourd'hui, « Prochain rappel » jamais passé, « 9 h avant » au lieu de « 540 min avant ».
  - Événements tard le soir (21 déc.) : un début à heure fixe après 23:30 était avancé pour finir avant minuit, et son rappel partait trop tôt. Le début reste, la fin est coupée à minuit (`anchoring.ts`). Seul un début calculé après minuit (après l'Ichaa en été) est ramené dans la journée.
  - Iqama (21 déc.) : écarts adhan → iqama réglés à la main dans ⚙ → Iqama (`mosque.iqama`, +5 par toucher jusqu'à +30, puis rien), affichés sous chaque prière dans le widget priere. Mawaqit ne les donne plus (pages chiffrées) ; perdus au changement de lieu.
  - Scripts des widgets (21 déc.) : le script collé, lancé une fois dans Scriptable, écrit « Nour Prière », « Nour Journée », « Nour Suivi », « Nour Ramadan » dans le dossier des scripts (iCloud ou iPhone, trouvé par `Script.name()`). Plus besoin de « Parameter » (il garde la priorité s'il est rempli). Non essayé sur un vrai iPhone.
  - Widget priere (21 déc.) : grand widget vert (lieu, compte à rebours, lever du soleil, date hégirienne, 5 prières ; en grand : « À prévoir »). Image `public/aide/widgets.png` refaite, cache sw `nour-planner-6`.
  - Android (21 déc.) : le Chrome d'Android affichait les mois hégiriens en grégorien (« juillet 1448 av. J.-C. ») ; noms écrits par l'app dans `hijriLabel`. « Non » n'est plus coché d'office (marqueur `jeune-non`). Essai APK sur Android 13, 14 et 15 (Actions → Essai APK). Les échecs sur Android 13 venaient du robot (28 déc.) : il démarrait pendant que les services Google du téléphone neuf se mettaient à jour, et la notification se perdait. `essai.py` attend maintenant qu'ils soient stables 60 s et garde des traces (journal, notifications, push) dans les artefacts.
  - Doc à jour (21 déc.) : jeûne et APK dans le README, le guide (partie 8 « Le jeûne »), la description du site, la page GitHub et la note de l'APK. Image `public/aide/jeune.png`.
  - Suivi du jeûne (21 déc.) : `src/screens/FastScreen.tsx`, ouvert par ⚙ → Suivi du jeûne. Mois hégirien, Oui/Non par jour passé (`setFasted`, id `jeune` dans `done`), compteur de l'année hégirienne. Un iftar coché compte aussi. APK publié dans la release « apk » ; clé dans `.signature/` (hors git) et secrets APK_KEY/APK_PASS.
  - Jeûnes surérogatoires (21 déc.) : Paramètres, `toggleFast` dans `src/domain/hijri.ts`. Lundi et jeudi, jours blancs, Chawwal, Arafat, Achoura, sur 5 ans, sans Ramadan ni jours interdits, sans doublon. Suhour (rappel la veille et 40 min avant le Fajr) et iftar à cocher.
  - Doc développeur (21 déc.) : suivie depuis un dépôt cloné à neuf, avec des clés neuves (48 essais réussis). Ajout de « Ajouter une fonctionnalité » dans docs/DEVELOPPEMENT.md. Licence : MIT, au nom de monkrbor.
  - Révision complète (21 déc.) : `npm run essai` (`scripts/essai.mjs`) teste toutes les fonctions dans un vrai navigateur, avec deux appareils liés et de vraies notifications. Guide séparé par appareil (`/aide?iphone`, `?android`, `?ordinateur`), avec un tuto par panne et la liste des messages. Corrigé : l'app restait sur la veille si elle était laissée ouverte, calendrier non envoyé quand le navigateur bloque les notifications (Brave), notifications fermées sans réponse comptées comme refusées, états non annoncés aux lecteurs d'écran, rappels en retard jusqu'à 59 s (le serveur prend maintenant la minute qui suit et attend l'heure exacte).
  - Documentation (21 déc.) : `README.md` pour tout le monde, `docs/DEVELOPPEMENT.md` pour la technique, et guide en images dans l'app (`public/aide.html`, adresse `/aide`, images dans `public/aide/`). Captures à refaire si un écran change ; changer aussi le nom du cache dans `public/sw.js`.
  - Simplification pour débutants (21 déc.) : vraie icône (croissant et cinq points), choix entre les villes du même nom, choix du jour dans le formulaire, l'app montre l'événement enregistré, bouton « Installer » sur Android et ordinateur, étapes d'installation à jour pour iOS 26. Mawaqit caché pour les nouveaux utilisateurs (horaires chiffrés).
  - Hégire (18 déc.) : `src/domain/hijri.ts`, calendrier Umm al-Qura du navigateur (peut différer d'un jour de l'annonce en France). Bouton « Ramadan et Jumu'a » des Paramètres : crée Suhour, Iftar (dates du Ramadan sur 5 ans) et Jumu'a (vendredi, 30 min avant le Dhuhr), modifiables.
  - Glisser gauche/droite : période suivante/précédente (PanResponder sur le contenu).
  - Ville sur le web : Open-Meteo (recherche) et BigDataCloud (nom du lieu GPS), gratuits sans clé.
  - Mettre en ligne après un changement : `npx expo export -p web` puis `npx wrangler deploy`. Tester en local : `npx wrangler dev --test-scheduled`.
- En cours : tester sur l'iPhone les animations, les vibrations, les vues et les couleurs (vérifiées seulement dans le navigateur), le lien Mawaqit de sa mosquée, la recherche de ville et la position (impossible à tester en version web) ; vérifier qu'un vrai rappel d'événement sonne (le bouton « Tester » fonctionne, vérifié le 7 déc.).
  - 7 déc. : rappel de 10 h non reçu → l'iPhone tournait sur une ancienne version cassée, sans le code des rappels.
  - 7 déc. : rappel de 10 h 50 non reçu → cause probable : l'événement n'avait que « 10 min avant » (10 h 40), déjà passé au moment de la création. Corrigé par les rappels par défaut + l'affichage du prochain rappel. Les anciens événements gardent leurs rappels d'avant.
- À faire :
  - Glisser le doigt à gauche/droite pour changer de jour (aujourd'hui : flèches ‹ ›).
  - Créer un événement directement depuis une case du mois (aujourd'hui : ouvrir le jour puis « + »).
  - Compte et synchro entre appareils.
  - Sonnerie adhan / sonnerie en mode silencieux (impossible gratuitement sur iPhone, voir Décisions).
  - Choisir une date lointaine directement dans le formulaire (aujourd'hui : naviguer jusqu'au jour avant « + ») ; dates cochées au-delà de 4 semaines ; date de fin d'une répétition.
  - Reprogrammer les rappels en arrière-plan (aujourd'hui : seulement quand l'app est ouverte).
- Décisions :
  - Expo, design crème et vert.
  - 100 % gratuit : on développe avec Expo Go, puis on publie une web-app (pas de compte Apple Developer à 99 $/an pour l'instant).
  - Horaires Mawaqit : leur API refuse l'accès (erreur 401), donc pas de recherche de mosquée par nom. L'app lit la page publique de la mosquée (lien collé par l'utilisateur), qui contient le calendrier de l'année. Usage personnel uniquement : si Mawaqit change sa page, la lecture cassera (les horaires déjà enregistrés restent). Pour publier l'app, il faudrait un accord avec Mawaqit.
  - Sur iPhone, sonner en mode silencieux exige une autorisation spéciale d'Apple (Critical Alerts) ou AlarmKit, donc un build natif payant. En attendant : son de notification normal. Sur Android, c'est faisable gratuitement.
  - Vue semaine en liste plutôt qu'en grille de 7 colonnes : illisible sur un écran de téléphone.
  - Démarrage sans données de démo : le calendrier ne contient que ce que l'utilisateur crée.
- Problèmes ouverts :
  - 11 déc. : Mawaqit chiffre maintenant les horaires de sa page (bloc `screen-payload`, plus de `confData`). La lecture échoue partout (Expo Go et web) ; on ne contourne pas leur protection. Les calendriers déjà enregistrés restent ; sinon ville ou GPS.
  - Erreur « Cannot find single active touch » dans Safari : message de react-native-web en mode développement seulement (`__DEV__`), qui affichait l'écran d'erreur et bloquait les boutons. Absent de la version publiée ; à confirmer sur l'iPhone.
  - 17 déc. : les événements créés dans Expo Go avant le 11 déc. sont rangés sous l'ancien identifiant `@anonymous/nour-planner-…` (`eas init` l'a changé en `@tiopm/nour-planner`), donc invisibles dans la version publiée et dans la web-app. Récupération : version temporaire sans `projectId` ni `owner`, lancée depuis le PC, qui copie les événements ; bouton « Coller » de la web-app quand elle est vide (`src/data/importEvents.ts`). Ne pas supprimer Expo Go avant. Une fois la récupération faite, ce bouton et ce fichier peuvent être supprimés.
  - Si on supprime Expo Go ou ses données, les événements sont perdus (pas de compte ni de sauvegarde en ligne).
