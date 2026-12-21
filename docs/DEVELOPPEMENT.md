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
| Tests | Jest |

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
npm install
npm test
npm run typecheck

npm run export
npx wrangler d1 migrations apply nour-planner --local
npx wrangler dev
```

L'app s'ouvre sur l'adresse affichée par la dernière commande. Pour tester toutes les fonctions dans un vrai navigateur (Edge ou Chrome), avec deux appareils liés et de vraies notifications, ajoute `--test-scheduled` à cette commande, puis lance `npm run essai` dans un autre terminal (environ 80 secondes). Pour essayer les notifications, il faut aussi une clé privée dans un fichier `.dev.vars` (voir ci-dessous).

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

Pour le développement local, mets la clé privée dans `.dev.vars` : `VAPID_PRIVATE_JWK='{...}'`. Ne l'ajoute jamais à git.

## Limites connues

- L'offre gratuite permet environ 45 rappels par minute. Au-delà, ils partent la minute suivante.
- Si deux appareils liés sont modifiés hors connexion, le dernier envoyé remplace l'autre.
- Les dates hégiriennes suivent le calendrier Umm al-Qura et peuvent différer d'un jour de l'annonce locale.
- L'app est surtout testée sur iPhone.
- Mawaqit chiffre ses horaires depuis décembre 2026 : l'app ne propose plus de lire la page d'une mosquée. Le code reste en place (`src/data/mawaqit.ts`), au cas où un accès serait donné.

Le journal détaillé du projet est dans [NOTES.md](../NOTES.md). Le plan de départ est dans [ARCHITECTURE.md](../ARCHITECTURE.md).

## Licence

Aucune licence n'est définie pour le moment : le code reste la propriété de son auteur. La police [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) vient du Braille Institute.
