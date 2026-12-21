<div align="center">

<img src="public/icon-192.png" width="96" alt="Icône de Nour Planner" />

# Nour Planner

**L'agenda gratuit organisé autour des 5 prières.**

Sans compte, sans pub. En français. Sur iPhone, Android et ordinateur.

### [Ouvrir l'app](https://nour-planner.nour-planner.workers.dev)

</div>

<p align="center">
  <img src="docs/images/jour.png" width="30%" alt="Vue jour : prières et événements côte à côte" />
  <img src="docs/images/semaine.png" width="30%" alt="Vue semaine avec les événements à faire et faits" />
  <img src="docs/images/sombre.png" width="30%" alt="Vue jour en mode sombre" />
</p>

## Sommaire

- [Ce que fait l'app](#ce-que-fait-lapp)
- [Installer sur son téléphone](#installer-sur-son-téléphone)
- [Bien démarrer](#bien-démarrer)
- [L'app en images](#lapp-en-images)
- [Widgets iPhone](#widgets-iphone)
- [Questions fréquentes](#questions-fréquentes)
- [Vie privée](#vie-privée)
- [Pour les développeurs](#pour-les-développeurs)

## Ce que fait l'app

- **Des événements liés aux prières.** « Sport après le Maghreb » suit le Maghreb toute l'année, sans rien changer.
- **Quatre vues** : jour, semaine, mois, année. Rien ne se recouvre, même avec plusieurs événements à la même heure.
- **Des rappels** : un ou plusieurs par événement, par exemple 10 minutes avant et à l'heure.
- **Des répétitions** : tous les jours, certains jours, tous les mois ou à des dates précises. On peut changer un seul jour ou toute la série.
- **Un suivi** : cocher ses prières et ses événements, et voir combien de fois de suite c'est fait.
- **Le calendrier hégirien**, avec le Ramadan (suhour, iftar) et la prière du vendredi en un bouton.
- **Une sauvegarde automatique**, et le même agenda sur plusieurs appareils.
- **Un usage hors connexion** : l'app s'ouvre et fonctionne sans internet. Seules les notifications en ont besoin.

## Installer sur son téléphone

Pas besoin de l'App Store ni du Play Store : l'app s'installe depuis le navigateur.

### iPhone

Il faut iOS 16.4 ou plus récent.

1. Ouvre **[nour-planner.nour-planner.workers.dev](https://nour-planner.nour-planner.workers.dev)** dans **Safari**.
2. Touche le bouton **Partager** (le carré avec une flèche vers le haut).
3. Choisis **Sur l'écran d'accueil**, puis **Ajouter**.
4. Ouvre Nour Planner depuis sa **nouvelle icône**, pas depuis Safari.
5. Quand l'app le propose, touche **Activer** pour recevoir les rappels.

> [!IMPORTANT]
> Sur iPhone, les rappels marchent seulement si l'app est ouverte depuis l'icône de l'écran d'accueil.

### Android

1. Ouvre **[nour-planner.nour-planner.workers.dev](https://nour-planner.nour-planner.workers.dev)** dans **Chrome**.
2. Touche le menu **⋮** en haut à droite.
3. Choisis **Ajouter à l'écran d'accueil** ou **Installer l'application**.
4. Ouvre l'app, puis touche **Activer** pour recevoir les rappels.

### Ordinateur

Ouvre l'adresse dans ton navigateur. Dans Chrome ou Edge, une icône d'installation apparaît dans la barre d'adresse.

## Bien démarrer

1. **Choisis ta ville**, ou touche « Utiliser ma position ». Les horaires de prière sont calculés pour cet endroit.
2. **Touche une heure vide** de la journée pour ajouter un événement à cette heure. Touche une prière pour le placer juste après.
3. **Donne un titre**, puis « Enregistrer ». Durée, répétition, rappel et couleur sont déjà réglés ; touche une ligne pour la changer.
4. **Coche** le rond d'une prière quand elle est faite. Pour un événement, active d'abord « Cocher quand c'est fait ».
5. **Vérifie les rappels** : ⚙ → Rappels → « Tester ». Une notification doit arriver en quelques secondes.

Glisse à gauche ou à droite pour changer de jour, de semaine ou de mois.

## L'app en images

| Premier lancement | Nouvel événement |
|:---:|:---:|
| <img src="docs/images/accueil.png" width="280" alt="Écran de bienvenue" /> | <img src="docs/images/evenement.png" width="280" alt="Formulaire d'événement" /> |
| Une seule question : où es-tu ? | Avant ou après une prière, ou à une heure fixe. |

| Vue mois | Paramètres |
|:---:|:---:|
| <img src="docs/images/mois.png" width="280" alt="Vue mois" /> | <img src="docs/images/parametres.png" width="280" alt="Écran des paramètres" /> |
| Une pastille par événement, ✓ quand c'est fait. | L'essentiel en haut, le reste dans « Plus d'options ». |

**Comment lire la vue jour**

- Les blocs de couleur avec une heure à droite sont les **prières**.
- La **ligne rouge** montre l'heure actuelle.
- Deux éléments à la même heure se partagent la largeur : ici, « Révisions » et l'Asr.
- Un **rond** se coche. Un événement sans rond n'est pas suivi.

_Les événements visibles sur ces images sont des exemples._

## Widgets iPhone

<p align="center"><img src="docs/images/widgets.png" width="620" alt="Aperçu simulé des widgets" /></p>

_Aperçu simulé : le rendu exact dépend de l'iPhone._

Un site web ne peut pas créer de widget lui-même. Les widgets passent donc par **Scriptable**, une app gratuite de l'App Store.

1. Installe **Scriptable** depuis l'App Store.
2. Dans Nour Planner : ⚙ → **Plus d'options** → Widgets iPhone → **Copier le script**.
3. Dans Scriptable : touche **+**, colle, puis valide.
4. Sur l'écran d'accueil : appui long, **+**, cherche **Scriptable** et choisis une taille.
5. Appui long sur le widget → **Modifier le widget** → **Script** : choisis ton script. Dans **Parameter**, écris un nom du tableau.

| Nom à écrire | Ce qui s'affiche |
|---|---|
| `priere` | La prochaine prière et le prochain événement |
| `journee` | Les 5 prières et les événements du jour |
| `suivi` | Les événements suivis, faits ou non |
| `ramadan` | Le nombre de jours avant le Ramadan, puis suhour et iftar |

Sur l'écran verrouillé, le widget montre toujours la prochaine prière. L'iPhone décide lui-même quand un widget se met à jour.

> [!WARNING]
> Ne partage pas ton script : il donne accès à ton agenda.

## Questions fréquentes

**Je ne reçois pas de rappel.**
Ouvre l'app depuis son icône, puis ⚙ → Rappels → « Tester ». Si les notifications sont refusées, autorise-les dans les réglages du téléphone. Ouvre aussi l'app au moins une fois par mois : elle prépare les rappels des 30 jours suivants.

**Et sans internet ?**
Les notifications ont besoin d'internet. Sur iPhone, ⚙ → Plus d'options → **Calendrier de l'iPhone** ajoute tes événements à l'app Calendrier, qui garde les alertes sur le téléphone.

**Comment retrouver mon agenda sur un autre appareil ?**
Sur le premier : ⚙ → Plus d'options → **Mon lien privé**. Sur le second : **Coller un lien**. Ce lien ouvre tout ton agenda : garde-le pour toi.

**Comment faire connaître l'app sans partager mon agenda ?**
⚙ → **Partager l'app**.

**J'ai supprimé un événement et il revient.**
Il se répète. Ouvre-le et choisis **Supprimer toute la série**.

**Puis-je avoir les horaires de ma mosquée ?**
Pas pour le moment. L'app savait lire la page Mawaqit d'une mosquée, mais Mawaqit protège maintenant ces horaires. Une demande d'accès leur a été envoyée. En attendant, les horaires sont calculés pour ta ville et peuvent différer de quelques minutes de ceux de ta mosquée.

**Le téléphone sonne-t-il en mode silencieux ?**
Non. Apple réserve cela à certaines apps autorisées.

## Vie privée

- Pas de compte, pas de pub, pas de suivi.
- L'agenda, les prières cochées et la ville sont gardés sur le serveur de l'app (Cloudflare), pour la sauvegarde et les rappels.
- **Ces données ne sont pas chiffrées de bout en bout** : la personne qui gère le serveur pourrait techniquement les lire. N'y écris rien de secret.
- La recherche de ville passe par Open-Meteo, et le nom d'un lieu GPS par BigDataCloud.
- ⚙ → Plus d'options → **Effacer mes données** supprime tout, du téléphone et du serveur.

---

## Pour les développeurs

### Technique

| Partie | Choix |
|---|---|
| App | Expo SDK 58, React Native 0.88, TypeScript, publiée en web-app |
| Horaires | Bibliothèque `adhan`, calcul sur l'appareil |
| Serveur | Cloudflare Workers et base D1, offre gratuite |
| Notifications | Web Push (VAPID) sans dépendance, envoi chaque minute |
| Hors connexion | Service worker (`public/sw.js`) |
| Widgets | Script Scriptable généré avec le code de l'app |
| Tests | Jest |

```
src/domain/    Règles : horaires, répétitions, rappels, calendrier hégirien
src/data/      Stockage sur l'appareil, sauvegarde et synchronisation
src/screens/   Écrans
src/widget/    Widgets iPhone
src/theme/     Couleurs et police
server/        Serveur Cloudflare et tables de la base
public/        Page web, icônes, service worker
```

```mermaid
flowchart LR
  A[App sur le téléphone] -- agenda et rappels --> S[Serveur Cloudflare]
  S --> D[(Base D1)]
  S -- chaque minute --> N[Notifications]
  S --> C[Calendrier de l'iPhone]
  S --> W[Widgets Scriptable]
```

### Lancer en local

Il faut [Node.js](https://nodejs.org) 22 ou plus récent.

```bash
npm install
npm test
npm run typecheck

npm run export
npx wrangler d1 migrations apply nour-planner --local
npx wrangler dev
```

L'app s'ouvre sur l'adresse affichée par la dernière commande. Pour essayer les notifications, il faut aussi une clé privée dans un fichier `.dev.vars` (voir ci-dessous).

### Héberger sa propre version

1. Crée un compte [Cloudflare](https://dash.cloudflare.com/sign-up) gratuit, puis connecte-toi avec `npx wrangler login`.
2. Crée la base avec `npx wrangler d1 create nour-planner`. Mets le `database_id` obtenu dans `wrangler.toml`.
3. Crée les tables avec `npx wrangler d1 migrations apply nour-planner --remote`.
4. Génère une paire de clés pour les notifications :

   ```bash
   node -e "crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign']).then(async k=>{console.log('Publique :',Buffer.from(await crypto.subtle.exportKey('raw',k.publicKey)).toString('base64url'));console.log('Privée :',JSON.stringify(await crypto.subtle.exportKey('jwk',k.privateKey)))})"
   ```

5. Mets la clé **publique** dans `wrangler.toml` et dans `src/notifications.web.ts`. Remplace aussi `VAPID_SUBJECT` par ton adresse de contact.
6. Mets en ligne avec `npm run deploy`, puis enregistre la clé **privée** avec `npx wrangler secret put VAPID_PRIVATE_JWK`.
7. Remplace l'adresse du site dans `public/index.html`, puis relance `npm run deploy`.

Pour le développement local, mets la clé privée dans `.dev.vars` : `VAPID_PRIVATE_JWK='{...}'`. Ne l'ajoute jamais à git.

### Limites connues

- L'offre gratuite permet environ 45 rappels par minute. Au-delà, ils partent la minute suivante.
- Si deux appareils liés sont modifiés hors connexion, le dernier envoyé remplace l'autre.
- Les dates hégiriennes suivent le calendrier Umm al-Qura et peuvent différer d'un jour de l'annonce locale.
- L'app est surtout testée sur iPhone.

Le journal détaillé du projet est dans [NOTES.md](NOTES.md). Le plan de départ est dans [ARCHITECTURE.md](ARCHITECTURE.md).

### Licence

Aucune licence n'est définie pour le moment : le code reste la propriété de son auteur. La police [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) vient du Braille Institute.
