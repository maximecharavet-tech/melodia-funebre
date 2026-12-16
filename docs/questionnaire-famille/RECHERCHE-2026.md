# Questionnaire famille : choix techniques (décembre 2026)

Cette note dit ce que nous avons retenu, et pourquoi, pour le questionnaire que l'agence partenaire envoie à la famille. Il existe en web (`/q/`), sur Android et sur iPhone.

## Une seule base de code : web embarqué dans Capacitor 8

- **Capacitor 8.7.1** : c'est la dernière version de la branche 8.
  - Prérequis : Node 22, iOS 15 au minimum, Android minSdk 24, et compileSdk et targetSdk 36.
  - SwiftPM est le gestionnaire par défaut sur iOS : plus de CocoaPods.
  - SystemBars fait partie du cœur et injecte `--safe-area-inset-*` (`insetsHandling: "css"`).
  - Capacitor 9 (Node 24, API 37, Xcode 27) est prévu en 2027 : passer de 8 à 9 se fait sans réécriture.
  - Sources : capacitorjs.com/docs/updating/8-0, capacitorjs.com/docs/apis/system-bars.
- **Pourquoi pas une appli native par plate-forme, Flutter ou React Native ?**
  - Le questionnaire est un formulaire. La version web doit exister de toute façon pour les familles sans l'appli.
  - Un seul code évite que trois questionnaires divergent. Les clés JSON sont les mêmes que dans la console et le PDF.
  - Les règles sont celles du noyau Rust, et un test vérifie la parité.
- **Exigences des stores en 2026**
  - Google Play : API 36 exigée depuis le 31/08/2026.
  - App Store : Xcode 26 et le SDK iOS 26 exigés depuis le 28/04/2026, plus un manifeste de confidentialité (`PrivacyInfo.xcprivacy`). Pour UserDefaults, nous déclarons la raison CA92.1.
  - Règle 4.2 d'Apple (pas de simple site emballé) :
    - le contenu est embarqué ;
    - l'appli fonctionne hors ligne ;
    - elle utilise les fonctions de l'appareil : retour haptique, liens universels, enregistrement natif ;
    - la confidentialité est consultable dans l'appli ;
    - un code de démonstration (`DEMO`) est fourni pour la relecture.

## Parcours : une question par écran

- **Une chose par page** : modèle « one thing per page » du GOV.UK Design System (design-system.service.gov.uk/patterns/question-pages). Les formulaires longs remplis sous le coup de l'émotion y gagnent le plus. Deux champs n'apparaissent ensemble que s'ils vont ensemble (prénom et nom, dates).
- **Ce qui sera demandé est dit d'avance.**
  - L'écran d'accueil liste les six sections, annonce une dizaine de minutes et dit que l'on peut passer une question.
  - Il n'y a pas de pourcentage, seulement « Section 2 sur 6 · Sa vie ».
  - Le bouton dit « Passer » tant que rien n'est répondu.
- **Accord au prénom et au genre** : « Une phrase qu'elle répétait », « Trois mots pour décrire Jeanne ». La personne est nommée, jamais appelée « le défunt ».
- **Choix uniques** : un appui fait avancer (seulement au doigt, jamais au clavier, pour ne pas surprendre).
- **Récapitulatif** : chaque réponse est modifiable d'un appui. Les réponses importantes qui manquent sont dites sans bloquer : le conseiller les complète.
- **Enregistrement continu**
  - Les réponses sont gardées sur l'appareil à chaque frappe, puis envoyées en file : pause de saisie, changement d'écran, retour du réseau ou de l'appli, toutes les 30 s.
  - Côté serveur, les envois rapprochés de la famille sont regroupés dans une même version pendant 15 min. Une version écrite par le conseiller n'est jamais réécrite.
- **Formulaires décrits en JSON** (idée reprise de SurveyJS, sans son code) : `q/schema.mjs` décrit sections, écrans et champs. L'écran et les tests lisent le même fichier.

## Esthétique : la charte Melodia

- Ivoire et or des captures et du PDF ; Cormorant Garamond pour les titres et Jost pour le texte (polices OFL embarquées).
- Variante nuit noir et or (`prefers-color-scheme`).
- Une seule surface vitrée, la barre du bas (`backdrop-filter: blur(20px) saturate(140%)`), dans l'esprit du « Liquid Glass » d'iOS 26. Elle redevient opaque avec `prefers-reduced-transparency`.
- Transitions par l'API View Transitions quand elle existe. Aucune animation avec `prefers-reduced-motion`.
- Taille de texte du système respectée sur iPhone (`font: -apple-system-body`). Cibles tactiles de 48 px au moins, focus visible, titres annoncés aux lecteurs d'écran.

## Sécurité du lien famille

- Le code fait 10 caractères Crockford, soit environ 50 bits. Il est affiché `XXXXX-XXXXX`, sans O, I, L ni U : il se dicte au téléphone sans erreur.
- **Stockage** : seule l'empreinte SHA-256 salée est gardée (`PRO_EMPREINTE_SEL`). Le code n'est montré qu'une fois, à sa création.
- **Durée** : 30 jours. Un nouveau code désactive l'ancien.
- **Pas d'oracle** : même réponse pour un code inconnu, expiré ou révoqué. Au-delà de 10 essais faux en 15 minutes depuis une adresse, refus.
- **Le code ne fuit pas**
  - il est retiré de l'adresse dès l'ouverture (`history.replaceState`) ;
  - `Referrer-Policy: no-referrer` ;
  - `/q/` est exclu du cache du travailleur de service et des moteurs de recherche.
- **Le code ne part pas au serveur** : le lien est `/q/#XXXXX-XXXXX`. Le fragment n'est jamais envoyé, donc jamais écrit dans les journaux de l'hébergeur ; la page `/q/` est servie en `Cache-Control: no-store`. L'ancien format `/q/<code>` reste accepté.
- **Limites d'écriture** : la famille n'écrit que les champs du questionnaire, au bon type (liste blanche tirée du schéma) ; ni l'offre, ni les dates et contraintes du conseiller, et plus rien une fois le dossier commandé.
- **Adresse de l'essai** : la limite d'essais lit `x-real-ip` (posé par l'hébergeur) avant `x-forwarded-for`, que le client peut fixer.
- **Ouverture dans l'appli**
  - iPhone : liens universels (`/.well-known/apple-app-site-association`, sans redirection).
  - Android : App Links vérifiés (`assetlinks.json`, empreinte de Play App Signing).
  - Au démarrage à froid, l'appli lit `App.getLaunchUrl()` en plus de l'évènement `appUrlOpen`.

## Automatisation

1. L'agence ouvre le dossier et appuie sur « Envoyer le questionnaire à la famille ». Elle obtient le code, un QR (rendu par le noyau Rust), et un message prêt pour SMS, WhatsApp, e-mail ou le partage du téléphone.
2. La famille remplit le questionnaire sur l'appli ou le web. Ses réponses arrivent dans le dossier au fur et à mesure.
3. Quand elle appuie sur « Transmettre », l'agence reçoit un e-mail (une seule fois, avec une clé d'idempotence) et la fiche indique « La famille a terminé ».
4. Le statut du dossier ne monte pas tout seul : passer de brouillon à complet reste un geste de l'agence, comme le veut la machine à états. Il redescend seul dans un cas : si la famille retire une réponse indispensable d'un dossier « complet », il repasse en brouillon, et la commande attend.
5. Si la famille change ses réponses après avoir transmis, puis appuie sur « Transmettre la mise à jour », l'agence reçoit un second e-mail, « Questionnaire mis à jour ». Deux appuis simultanés ne préviennent qu'une fois (écriture conditionnelle de `termine_le`).

## Fiabilité et mesures (16/12/2026)

Une relecture indépendante du code a relevé trois défauts qui pouvaient perdre des réponses sans bruit, et neuf défauts importants. Tous sont corrigés et couverts par un test :

- **Frappes perdues après un rafraîchissement discret** : l'état du serveur est désormais fusionné sur place, jamais pendant une frappe, sans voler le focus ni faire défiler la page.
- **Lecture périmée qui écrasait la saisie** : une lecture partie avant le dernier envoi réussi n'est plus appliquée, et un champ en cours d'envoi n'est jamais remplacé.
- **Console qui écrasait la famille** : chaque sauvegarde de la famille fait monter la version.
- **Autres corrections** :
  - fusion champ par champ entre appareils ;
  - clés et types vérifiés côté serveur ;
  - transmission hors ligne relancée toute seule ;
  - « Transmettre » lancé une seule fois ;
  - plus d'envoi avec un code révoqué, et l'écran ne saute plus pendant la saisie du nouveau code ;
  - puces exclusives fiables ;
  - un dossier « complet » qui perd une réponse indispensable repasse en brouillon ;
  - code dans le fragment ;
  - état d'enregistrement annoncé seulement quand il change (lecteurs d'écran) ;
  - réponses cachées par une condition retirées ;
  - « Non » compte comme une réponse ;
  - erreurs 400 et 413 dites à la famille ;
  - double ouverture au démarrage par lien sur iPhone évitée.

Mesures sur la version web, mobile :

- **axe-core 4 (WCAG 2.2 AA et bonnes pratiques)** : 0 violation, en clair comme en sombre, sur tous les types d'écran.
- **Lighthouse** :

  | Catégorie | Score |
  |---|---|
  | Performance | 100 |
  | Accessibilité | 100 |
  | Bonnes pratiques | 100 |
  | SEO | 66 |

  - Mesures de performance :

    | Indicateur | Valeur |
    |---|---|
    | LCP | 1,5 s |
    | CLS | 0 |
    | TBT | 10 ms |

  - Le SEO est à 66 par choix : la page porte `noindex`.
  - La bande « aube » (l'élément LCP) est peinte dès le HTML et préchargée.
- **Tests** :
  - 9 parcours de bout en bout dans Chromium (`apps/questionnaire`, `npm run e2e`) ;
  - 16 tests serveur et schéma (`tests/pro/famille.test.mjs`, `tests/pro/questionnaire-web.test.mjs`).
