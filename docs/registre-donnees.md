# Registre des données

Tenu à jour à chaque étape (CLAUDE.md, section 9). Brouillon à faire relire par un professionnel du RGPD.

| Donnée | But | Durée de conservation | Prestataire | Pays |
| --- | --- | --- | --- | --- |
| E-mail du compte | Connexion par code, messages de service | Durée du compte | Hébergeur VPS (à confirmer) | UE (à confirmer) |
| Prénom ou surnom affiché | Affichage chez l'autre parent et les proches | Durée du compte | Hébergeur VPS | UE |
| Langue, pays et fuseau de résidence | Écrans, heures d'envoi, numéros d'urgence | Durée du compte | Hébergeur VPS | UE |
| Codes de connexion (empreinte seulement) | Vérifier l'e-mail | Effacés après 24 h (tâche « nettoyage ») | Hébergeur VPS | UE |
| Empreinte de l'adresse IP (avec les codes) | Limiter les abus | Effacée avec le code, après 24 h | Hébergeur VPS | UE |
| Sessions (empreinte du jeton, type d'appareil) | Rester connecté, liste des appareils | 30 jours ; effacées 30 jours après fermeture | Hébergeur VPS | UE |
| Groupe de coparents (pays, fuseau, devise) | Calcul des nuits et du solde | Durée du groupe | Hébergeur VPS | UE |
| Prénom ou surnom des enfants | Planning, activités | Durée du groupe (archivage possible) | Hébergeur VPS | UE |
| Contact de l'autre parent (e-mail, téléphone E.164) | Invitation | Jusqu'à son inscription ou suppression | Hébergeur VPS | UE |
| Proches (prénom, lien, e-mail) | Accès en lecture au planning | Jusqu'au retrait | Hébergeur VPS | UE |
| Journal du groupe | Historique non modifiable | Règle à valider par le juriste | Hébergeur VPS | UE |
| Liste d'attente (e-mail, pays, langue) | Prévenir à l'ouverture du pays | Jusqu'à l'ouverture ou la demande d'effacement | Hébergeur VPS | UE |

Prestataires à ajouter quand ils seront branchés : Brevo (e-mails, étape 3), Stripe (étape 6), API Claude (étape 7), stockage S3 UE (étapes 5 et 7).
