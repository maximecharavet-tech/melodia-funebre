# Une vie, une chanson : le questionnaire de la famille (Android et iPhone)

La famille de la personne disparue répond chez elle, sur son téléphone, une question à la fois. Ses réponses arrivent toutes seules dans le dossier de l'agence partenaire, qui est prévenue par e-mail quand la famille a terminé.

- **Un seul code pour trois supports.** L'application web `q/` (à la racine du dépôt, servie sur `https://melodia-funebre.fr/q/`) est embarquée telle quelle dans les applis Android et iPhone (Capacitor 8.7). `npm run web` la copie dans `www/`. La seule différence est `<base href="/">`.
- **Même questionnaire partout.** Les applis ont les mêmes sections et les mêmes clés JSON que la console Pro et que le PDF manuscrit. Les règles « indispensable » sont celles du noyau Rust ; la parité est testée dans `tests/pro/questionnaire-web.test.mjs`.
- **Aucun compte.** L'agence crée un code dans la console (fiche du dossier → « Envoyer le questionnaire à la famille ») :
  - le code fait 10 caractères, affichés `XXXXX-XXXXX` ;
  - il est valable 30 jours et révocable ;
  - le serveur n'en garde que l'empreinte salée.

  La famille ouvre le lien `https://melodia-funebre.fr/q/f#<code>` (le code est dans le fragment : il ne part jamais au serveur ni dans ses journaux ; `/q/f` est servi sans redirection, alors que Vercel redirige `/q/` vers `/q` ; les formats `/q/#<code>` et `/q/<code>` restent acceptés), scanne le QR ou tape le code. Le lien ouvre directement l'appli si elle est installée (liens universels et App Links), sinon la version web.
- **Rien ne se perd.** Chaque frappe est gardée sur l'appareil (Preferences en natif, `localStorage` sur le web). L'envoi vers `POST /api/pro/famille` part tout seul :
  - après une pause de saisie ;
  - à chaque écran ;
  - au retour du réseau ;
  - au retour dans l'appli ;
  - toutes les 30 s s'il reste quelque chose à envoyer.

  Hors ligne, « Transmettre » attend le réseau et repart tout seul.
- **Champ par champ.** L'appli n'envoie que les réponses modifiées ; le serveur les pose une à une et renvoie l'état du dossier. Deux proches sur deux téléphones, ou le conseiller qui corrige un prénom, ne s'écrasent pas. Chaque sauvegarde fait monter la version : la console qui a lu une version plus ancienne est arrêtée et propose de recharger, au lieu d'écraser la famille. Le serveur n'accepte que les clés et types du questionnaire (`lib/pro/famille-champs.json`, tiré de `q/schema.mjs` par `node scripts/famille-champs.mjs`) ; une valeur hors type est ignorée, elle n'efface jamais une réponse, et le serveur la nomme (`refuses`) : l'appli affiche « Non enregistré » au lieu de « Enregistré ». Si une écriture du dossier manque une fois, la version repart de la dernière ligne : ni la famille ni la console ne restent bloquées. Le conseiller qui tombe sur une nouvelle réponse de la famille ne perd pas sa saisie : elle est mise de côté, et il choisit après rechargement.
- **Version web hors ligne.** Sur le web, un service worker limité à `/q/` (`q/sw.js`, réseau d'abord) permet de rouvrir la page sans réseau ; il ne sert jamais l'API et n'est pas embarqué dans les applis. La page se recharge toujours depuis `/q/f`, dans sa portée ; une réponse redirigée n'est jamais rangée.
- **Texte agrandi.** La taille du texte suit le réglage du téléphone (Dynamic Type sur iPhone, taille de police sur Android), jusqu'à 200 % : l'échelle « douce ou entraînante » passe en liste, la barre du bas et l'en-tête vont à la ligne, et quand la tête et la barre prendraient plus du tiers de l'écran (texte très grand, paysage), elles suivent la page au lieu de cacher la question.
- **Logo de l'agence.** Si l'agence a déposé un logo (et n'a pas coupé le cobranding), il s'affiche sur l'écran d'accueil du questionnaire, par un lien signé d'une heure.
- **Démonstration.** Tapez le code `DEMO`, ou ouvrez `/q/?demo=1`. C'est le code à donner à l'équipe de relecture d'Apple et de Google : il ne touche aucun dossier réel et l'écran porte la mention « Démonstration ».

## Tester

Parcours de bout en bout contre les vraies routes sur un dépôt en mémoire (aucun réseau, aucune base) : saisie, hors ligne puis retour du réseau, reprise, deux appareils, lien révoqué, démonstration, réouverture hors ligne, anciens formats de lien, réponse refusée, dossier commandé, même question répondue des deux côtés, deux onglets, page fermée avant la confirmation, texte à 200 % ; et, côté console (`console.test.mjs`), conseiller et famille en même temps, panne du serveur, dictée, plusieurs onglets. `NAVIGATEUR=webkit` les joue dans le moteur de l'iPhone (Chromium par défaut). Le banc imite les redirections de Vercel (`/q/` et `/q/index.html` vers `/q`). Aussi lancé par la CI, dans Chromium et WebKit (jobs « Web »).

```bash
npm run e2e
```

## Construire

Il faut Node 22 ou plus et JDK 21. Pour Android, il faut aussi le SDK Android (API 36). Pour iPhone, il faut un Mac avec Xcode 26 : l'App Store l'exige depuis le 28/04/2026.

```bash
npm ci
```

APK de test, qui arrive dans `android/app/build/outputs/apk/debug/` :

```bash
npm run android:apk
```

Bundle Play signé (voir « Signature ») :

```bash
npm run android:aab
```

Ouvrir le projet Xcode, puis Product → Archive :

```bash
npm run ios:ouvrir
```

Régénérer les icônes et les écrans de lancement depuis `assets/` :

```bash
npm run icones
```

La CI (`.github/workflows/questionnaire-applis.yml`) joue les parcours de bout en bout, construit l'APK de test et compile l'appli iPhone pour le simulateur, sans signature, à chaque changement de `q/`, de ce dossier ou de la route famille.

## Ce qu'il reste à faire de votre côté (Maxime)

1. **Base de données.** Appliquer `supabase/migrations/20261216_15_liens_famille.sql` (table `pro_liens_famille`), puis `20261217_16_liens_famille_modifie.sql` (colonne `modifie_le`, date de la dernière réponse de la famille). Les deux sont additives et rejouables.
   Tant que le Team ID et l'empreinte Play ci-dessous manquent, les liens ouvrent la version web au lieu de l'appli : tout marche, simplement pas dans l'appli.
2. **Variables Vercel.** `PRO_EMPREINTE_SEL` est déjà utilisée par la console. L'e-mail « questionnaire reçu » part avec `RESEND_API_KEY` et `COURRIER_FROM`, comme les autres e-mails du site.
3. **Apple** (compte Apple Developer, organisation, 99 USD par an) :
   - créer l'identifiant `fr.melodiafunebre.questionnaire` avec la capacité **Associated Domains** ;
   - dans `/.well-known/apple-app-site-association`, remplacer `TEAMID_A_COMPLETER_PAR_MAXIME` par votre Team ID (Membership) ;
   - dans Xcode, choisir l'équipe (Signing & Capabilities), puis Archive → App Store Connect ;
   - URL de confidentialité : `https://melodia-funebre.fr/confidentialite`.
   - Étiquettes de confidentialité :
     - « Contenu utilisateur : autre », non lié à l'identité, sans pistage ;
     - c'est exactement ce que déclare `ios/App/App/PrivacyInfo.xcprivacy`.
4. **Google Play** (compte organisation, recommandé : un compte personnel impose un test fermé de 12 testeurs pendant 14 jours) :
   - créer la clé d'envoi :
     ```bash
     keytool -genkey -v -keystore questionnaire.jks -alias questionnaire -keyalg RSA -keysize 4096 -validity 10000
     ```
   - écrire `android/keystore.properties` avec `storeFile`, `storePassword`, `keyAlias` et `keyPassword` (ce fichier n'est jamais versionné) ;
   - activer Play App Signing ;
   - copier l'empreinte **SHA-256 de la clé de signature de l'appli** (Play Console → Intégrité de l'appli) dans `/.well-known/assetlinks.json`, à la place de `EMPREINTE_SHA256_PLAY_APP_SIGNING_QUESTIONNAIRE_A_COMPLETER_PAR_MAXIME`.
5. **Fiches des stores.** Les textes et les captures sont prêts : voir `STORE.md` et `docs/questionnaire-famille/captures-v2/`.

## Fichiers

| Où | Rôle |
|---|---|
| `q/index.html`, `q/app.mjs`, `q/app.css`, `q/schema.mjs` | L'application (web et natif) |
| `q/sw.js` | Réouverture hors ligne de la version web (absent des applis) |
| `lib/pro/famille-champs.json`, `scripts/famille-champs.mjs` | Champs que la famille peut écrire, et leur type |
| `apps/questionnaire/e2e/` | Parcours de bout en bout (Chromium, WebKit) |
| `lib/pro/famille.cjs`, `lib/pro/routes/famille.cjs`, `api/pro/famille.js` | Codes, fusion des réponses, route publique |
| `lib/pro/routes/dossiers.cjs` (action `lien_famille`) | Création et révocation du code par l'agence |
| `assets/js/pro/vues/fiche.js` | Carte « Le questionnaire de la famille », code, QR, partage |
| `apps/questionnaire/` | Coques Capacitor Android (`android/`) et iPhone (`ios/`, SwiftPM) |
| `.well-known/apple-app-site-association`, `.well-known/assetlinks.json` | Ouverture des liens `/q/…` dans l'appli |
