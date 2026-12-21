# Nour Planner : pour les développeurs

Pour utiliser l'app, lis plutôt le [README](../README.md).

## Technique

| Partie | Choix |
|---|---|
| App | Expo SDK 58, React Native 0.88, TypeScript, publiée en web-app |
| Horaires | Bibliothèque `adhan`, calcul sur l'appareil |
| Serveur | Cloudflare Workers et base D1, offre gratuite |
| Notifications | Web Push (VAPID) sans dépendance, envoi chaque minute |
| Hors connexion | Service worker (`public/sw.js`) |
| Widgets | Script Scriptable généré avec le code de l'app |
| Android | APK (Trusted Web Activity, dossier `apk/`) construit par GitHub Actions |
| Hégire et jeûnes | Calendrier Umm al-Qura du navigateur (`Intl`), `src/domain/hijri.ts` |
| Tests | Jest, plus `npm run essai` dans un vrai navigateur |

```
src/domain/    Règles : horaires, répétitions, rappels, calendrier hégirien
src/data/      Stockage sur l'appareil, sauvegarde et synchronisation
src/screens/   Écrans
src/widget/    Widgets iPhone
src/theme/     Couleurs et police
server/        Serveur Cloudflare et tables de la base
public/        Page web, guide (aide.html), icônes, service worker
```

```mermaid
flowchart LR
  A[App sur le téléphone] -- agenda et rappels --> S[Serveur Cloudflare]
  S --> D[(Base D1)]
  S -- chaque minute --> N[Notifications]
  S --> C[Calendrier de l'iPhone]
  S --> W[Widgets Scriptable]
```

## Lancer en local

Il faut [Node.js](https://nodejs.org) 22 ou plus récent.

```bash
git clone https://github.com/monkrbor/nour-planner.git
cd nour-planner
npm install
npm test
npm run typecheck

npm run export
npx wrangler d1 migrations apply nour-planner --local
npx wrangler dev
```

L'app s'ouvre sur l'adresse affichée par la dernière commande. Aucun compte n'est nécessaire.

- **Modifier l'interface avec rechargement automatique** : `npm run web`. Le serveur n'est pas lancé dans ce mode : pas de rappels ni de synchronisation. Pour revenir au serveur complet, relance `npm run export`, puis `npx wrangler dev`.
- **Recevoir les notifications en local** : crée tes propres clés (étapes 4 et 5 de la partie suivante), mets la clé privée dans un fichier `.dev.vars` à la racine, sous la forme `VAPID_PRIVATE_JWK='{...}'`, puis relance `npm run export`. La clé publique du dépôt ne marche qu'avec la clé privée du site officiel. Ne mets jamais `.dev.vars` dans git.
- **Tester toutes les fonctions** dans un vrai navigateur (Edge ou Chrome), avec deux appareils liés et de vraies notifications : lance `npx wrangler dev --test-scheduled`, puis `npm run essai` dans un autre terminal (environ 80 secondes). Sans clés, les tests de notifications échouent et c'est normal. Navigateur introuvable ? Indique son chemin dans la variable `NAVIGATEUR`.

## Ajouter une fonctionnalité

| Pour changer… | Va dans… |
|---|---|
| Les champs d'un événement | `src/domain/types.ts` |
| Le formulaire et ses vérifications | `src/screens/EventForm.tsx` et `src/domain/draft.ts` |
| La vue Jour | `src/screens/DayScreen.tsx` |
| Les vues Semaine, Mois et Année | `src/screens/CalendarViews.tsx` |
| Le suivi du jeûne | `src/screens/FastScreen.tsx` et `src/domain/done.ts` |
| Les paramètres | `src/screens/SettingsScreen.tsx` (une ligne = un composant `Row`) |
| Les répétitions et les exceptions | `src/domain/recurrence.ts` |
| L'heure d'un événement par rapport à une prière | `src/domain/anchoring.ts` |
| Le calcul des horaires et la méthode par pays | `src/domain/prayerCalc.ts` |
| Le calcul des rappels | `src/domain/reminders.ts` |
| Les couleurs, en clair et en sombre | `src/theme/colors.ts` |
| Les données gardées sur l'appareil | `src/data/eventsStore.ts` |
| La synchronisation | `src/data/sync.ts` |
| L'API, l'envoi des rappels, le calendrier | `server/worker.ts` |
| Les widgets | `src/widget/data.ts` (contenu), `src/widget/scriptable.js` (dessin et scripts « Nour Prière »…) et `src/widget/source.ts` (texte des scripts) |

### Exemple : ajouter la couleur « jaune »

1. Dans `src/domain/types.ts`, ajoute `'jaune'` au type `EventColor` et à la liste `EVENT_COLORS`.
2. Lance `npm run typecheck` : il montre les endroits à compléter dans `src/theme/colors.ts` (le nom, le thème clair et le thème sombre).
3. Complète-les en copiant la ligne `gris`. La couleur apparaît toute seule dans le formulaire.
4. Lance `npm test`, puis `npm run export` et `npx wrangler dev` pour voir le résultat.

### Règles à respecter

- **Ne casse pas les agendas existants.** Un nouveau champ d'événement doit être facultatif : les anciens événements ne l'ont pas. Ne renomme pas les clés de stockage `nour.*`.
- **Nouvelle donnée à synchroniser, hors événements** : ajoute-la à `Synced`, `body` et `parseSynced` dans `src/data/sync.ts`.
- **Changement de la base** : ajoute un fichier numéroté dans `server/migrations/` (par exemple `0002_nom.sql`), sans modifier les anciens. Applique-le avec `--local`, puis avec `--remote` avant la mise en ligne.
- **Icône ou image du guide changée** : change aussi le nom du cache dans `public/sw.js`, sinon les appareils gardent l'ancienne.
- **Code propre au web** : mets-le dans un fichier `.web.ts`, avec la même fonction dans le fichier `.ts` (voir `notifications.web.ts` et `notifications.ts`).
- **Accessibilité** : utilise `aria-checked`, `aria-selected` et `aria-disabled`. Sur le web, `accessibilityState` est ignoré.
- **Avant d'envoyer** : `npm run typecheck`, `npm test` et `npm run essai` doivent passer. Une nouvelle règle dans `src/domain/` a son test dans `domain.test.ts`.

## Héberger sa propre version

1. Crée un compte [Cloudflare](https://dash.cloudflare.com/sign-up) gratuit, puis connecte-toi avec `npx wrangler login`.
2. Crée la base avec `npx wrangler d1 create nour-planner`. Mets le `database_id` obtenu dans `wrangler.toml`.
3. Crée les tables avec `npx wrangler d1 migrations apply nour-planner --remote`.
4. Génère une paire de clés pour les notifications :

   ```bash
   node -e "crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign']).then(async k=>{console.log('Publique :',Buffer.from(await crypto.subtle.exportKey('raw',k.publicKey)).toString('base64url'));console.log('Privée :',JSON.stringify(await crypto.subtle.exportKey('jwk',k.privateKey)))})"
   ```

5. Mets la clé **publique** dans `wrangler.toml` et dans `src/notifications.web.ts`. Remplace aussi `VAPID_SUBJECT` par ton adresse de contact.
6. Mets en ligne avec `npm run deploy`, puis enregistre la clé **privée** avec `npx wrangler secret put VAPID_PRIVATE_JWK`.
7. Remplace l'adresse du site dans `public/index.html` et `public/aide.html`, puis relance `npm run deploy`.

### Application Android (APK), facultatif

Le dossier `apk/` contient une petite appli qui ouvre le site en plein écran avec Chrome. GitHub Actions la construit (`.github/workflows/apk.yml`) et la publie dans la release « apk ». L'agenda et l'interface viennent du site : reconstruire l'APK n'est utile que si `apk/` ou l'icône change.

1. Remplace l'adresse dans `apk/app/src/main/res/values/values.xml` et `applicationId` dans `apk/app/build.gradle`.
2. Crée une clé de signature PKCS12 avec l'alias `nour`, par exemple avec `openssl` ou `keytool`. Garde-la hors de git : sans elle, une mise à jour oblige à désinstaller l'appli.
3. Ajoute deux secrets au dépôt GitHub : `APK_KEY` (le fichier en base64) et `APK_PASS` (son mot de passe).
4. Mets l'empreinte SHA-256 du certificat et ton `applicationId` dans `public/.well-known/assetlinks.json`, puis mets le site en ligne. Sans ce fichier, une barre d'adresse reste visible.

## Limites connues

- L'offre gratuite permet environ 45 rappels par minute. Au-delà, ils partent la minute suivante.
- Si deux appareils liés sont modifiés hors connexion, le dernier envoyé remplace l'autre.
- Les dates hégiriennes suivent le calendrier Umm al-Qura et peuvent différer d'un jour de l'annonce locale.
- L'app est surtout testée sur iPhone et dans Edge. L'APK est testé sur un Android virtuel (Actions → Essai APK), pas sur de vrais téléphones Android.
- Mawaqit chiffre ses horaires depuis décembre 2026 : l'app ne propose plus de lire la page d'une mosquée. Le code reste en place (`src/data/mawaqit.ts`), au cas où un accès serait donné.

Le journal détaillé du projet est dans [NOTES.md](../NOTES.md). Le plan de départ est dans [ARCHITECTURE.md](../ARCHITECTURE.md).

## Licence

Le code est sous [licence MIT](../LICENSE) : tu peux l'utiliser, le modifier et le publier, en gardant la mention de l'auteur. La police [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) vient du Braille Institute.
