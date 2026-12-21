# Site public DuoNid (WordPress)

Deux éléments, à installer ensemble :

| Fichier | Rôle |
|---|---|
| `duonid-theme.zip` (dossier `duonid/`) | Le thème : design, en-tête avec le logo, pied de page, modèles de pages. Léger, éditeur de blocs, polices hébergées sur le site, clair et sombre. |
| `duonid-extension.zip` (dossier `duonid-site/`) | L'extension : langues (/fr/, hreflang), prix par pays, bandeau de consentement, données structurées, formulaire de contact, démonstration du lien, favicon, installation des pages. Elle ne dépend pas du thème. |

Fabriquer les .zip : `sh wordpress/construire-zips.sh` (ils arrivent dans `wordpress/dist/`).

## Installation (une action à la fois)

1. **Extension** : WordPress › Extensions › Ajouter › Téléverser › `duonid-extension.zip` › Installer › Activer.
2. **Thème** : Apparence › Thèmes › Ajouter › Téléverser › `duonid-theme.zip` › Installer › Activer.
3. **Réglages** : Réglages › DuoNid. Remplis l'adresse de l'application (ex. `https://app.duonid.com`). Mets `support@duonid.com` dans « E-mail qui reçoit le formulaire de contact ». Le reste est déjà prêt (français, prix France 7 € / 65 €, essai 7 jours).
4. **Pages** : même écran, en bas, « Créer les pages » avec Français. Les pages, le favicon « D » et les adresses lisibles sont créés.
5. **Vérifier** : ouvre `https://ton-domaine/` : tu arrives sur `/fr/`.

Plus tard :
- **Mesure** : colle l'identifiant Google Analytics (G-…), Google Ads (AW-…) ou Pixel Meta dans Réglages › DuoNid. Le bandeau de cookies apparaît alors tout seul. Rien n'est chargé avant l'accord du visiteur.
- **Liste d’attente** : tant que l’adresse de l’application est vide, « Essayer gratuitement » et « Se connecter » ouvrent un formulaire e-mail sur le site. Les inscrits sont dans le menu « Liste d’attente » (export CSV), et chaque inscription t’envoie un e-mail. Dès que l’adresse est remplie, les boutons mènent à l’application.
- **Newsletter** : dans Réglages › DuoNid, partie « Newsletter (Brevo) », colle la clé API Brevo et le numéro de la liste newsletter (3). Le formulaire apparaît alors dans le pied de page, avec une case de consentement obligatoire, et la liste d’attente propose une case facultative « recevoir aussi la newsletter ». Les inscrits vont directement dans Brevo, rien n’est gardé dans WordPress. La clé peut aussi aller dans `wp-config.php` : `define( 'DUONID_BREVO_API_KEY', '…' );`.
- **Popup démo** : même écran, « Numéro de la liste Démo » (6). Un popup « Recevoir la démo » s’affiche alors une fois par visiteur (après 25 secondes, à mi-page ou en quittant la page). Les inscrits vont dans la liste Brevo « Démo », qui lance la séquence de 4 e-mails. Un lien vers `#duonid-demo` l’ouvre aussi.
- **Vidéos** : dans l'accueil (« DuoNid en une minute ») et la page « Essai gratuit » (format vertical 9:16), clique sur l'emplacement vidéo et téléverse le fichier. Tant qu'il est vide, la section ne s'affiche pas.
- **Le `.fr`** : dans Hostinger, fais pointer `duonid.fr` vers le même site, puis ajoute la ligne `duonid.fr = fr` dans « Autres domaines ». Il redirige vers `/fr/`.

## Langues

- Chaque langue a une page racine (`fr`, `en`…) ; ses pages sont des sous-pages : `/fr/prix/`, `/en/pricing/`.
- Les articles du blog ont une case « Langue » ; leur adresse devient `/fr/blog/titre/`.
- Les versions d'une même page dans plusieurs langues portent la même « clé de traduction » (encadré DuoNid dans l'éditeur). Les balises `hreflang` se font alors toutes seules.
- Nouvelle langue : ajoute-la dans Réglages › DuoNid **sans cocher « Publiée »**, crée ses pages (brouillons en français, à traduire), fais relire par un natif, puis coche « Publiée ». Avant, elle reste invisible pour les visiteurs.

## Ce qui reste à faire avant l'ouverture

- Pages légales (mentions, confidentialité, CGV, cookies) : **brouillons à faire relire par un professionnel**. Il manque la mention de TVA, le médiateur de la consommation et les délais à valider (marqués entre crochets).
- Remplacer l'écran d'exemple de l'accueil par une vraie capture de l'application quand elle existe.
- Les événements de l'application (inscription, famille créée, première demande, première réponse, abonnement payé) partent de l'application, pas de WordPress, sans donnée personnelle.

## Choix techniques

- Thème de blocs (theme.json v3), aucune bibliothèque JavaScript, polices Newsreader et Instrument Sans (licence OFL) servies depuis le thème.
- Le bouton d'essai (« Essayer gratuitement 7 jours », selon la durée réglée) pointe dans l'éditeur vers `#duonid-essai` ; l'extension le remplace par l'adresse de l'application avec la langue. Le code d'affilié `?ref=` et les paramètres `utm_*` de la page sont transmis à l'application, sans cookie.
- Prix en entiers dans la plus petite unité de la devise ; chaque pays a ses prix (jamais de conversion automatique) ; le visiteur choisit son pays à la main, pas de redirection selon l'adresse IP.
- Compatible Yoast / Rank Math : si l'un est actif, l'extension n'ajoute plus ses propres balises de référencement.
- Testé sur WordPress 7.2, PHP 8.3 : aucun bloc invalide dans l'éditeur, Lighthouse mobile sur l'accueil : performance 98, accessibilité 100, bonnes pratiques 100, SEO 100.
