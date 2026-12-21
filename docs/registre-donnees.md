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
| Demandes de planning (rythme, échange, période) et réponses | Accord des deux parents | Durée du groupe | Hébergeur VPS | UE |
| Vacances saisies ou importées par un groupe | Proposer le partage des vacances | Durée du groupe | Hébergeur VPS | UE |
| Liens de réponse (empreinte du jeton, dates de partage et de lecture) | Réponse sans compte, états « partagé » et « vu » | 30 jours de validité ; gardés avec la demande | Hébergeur VPS | UE |
| E-mail confirmé de l'autre parent sans compte | Répondre aux demandes, recevoir les e-mails | Jusqu'à son inscription ou suppression | Hébergeur VPS | UE |
| Codes de vérification par lien (empreinte, empreinte IP) | Confirmer l'e-mail de l'autre parent | Effacés après 24 h (tâche « nettoyage ») | Hébergeur VPS | UE |
| Appareils reconnus (empreinte du jeton) | Éviter de redemander le code pendant 90 jours | 90 jours, puis effacés | Hébergeur VPS | UE |
| File d'envoi des e-mails (adresse, type, dates) | Demandes, rappels, relances | Règle à valider par le juriste | Hébergeur VPS ; Brevo pour l'envoi | UE ; Brevo : France |
| Adresses qui ont tout arrêté (empreinte seulement) | Ne plus jamais écrire à ces adresses | Permanent | Hébergeur VPS | UE |
| Activités, devoirs, infos utiles des enfants (texte libre) | Organisation entre les deux parents | Durée du groupe | Hébergeur VPS | UE |
| Messages entre parents (carnet de relais, nouvelles) | Informer l'autre parent | Durée du groupe | Hébergeur VPS ; Brevo pour l'e-mail | UE |
| Dépenses et remboursements (libellé, montant, devise, taux, dates, réponses) | Partager les frais des enfants, calculer le solde, relevés PDF | Durée du groupe ; historique non modifiable | Hébergeur VPS | UE |
| Photos de tickets (JPEG réencodé, sans métadonnées ni position) | Justifier une dépense auprès de l'autre parent | Durée du groupe | Stockage compatible S3 (à choisir) | UE |
| Abonnement (formule, montant, période, identifiants client et abonnement du prestataire) et paiements reçus | Facturer l'abonnement, donner l'accès, prévenir avant le renouvellement | Durée de l'abonnement, puis durée légale de conservation comptable (à confirmer par le juriste) | Hébergeur VPS ; Stripe (paiement, cartes, factures) | UE ; Stripe : à vérifier selon l'entité Stripe du compte |
| Position partagée (dernier point seulement) | Montrer à l'autre parent où sont les enfants, à la demande du parent | 1 heure au plus, effacée à l'arrêt ou à la fin | Hébergeur VPS | UE |
| Conversation avec l'assistant IA (questions, réponses) et données du groupe envoyées à chaque question (planning, enfants sans santé, comptes, demandes) | Répondre aux questions du parent | Conversation : 90 jours au plus, effaçable à tout moment ; chez le prestataire : selon son contrat | Hébergeur VPS ; Anthropic (API Claude) | UE ; Anthropic : États-Unis, à confirmer (clauses contractuelles types) |
| Tickets d'aide (message, e-mail du compte, langue, pays) | Répondre à une demande d'aide | Heure d'envoi : 30 jours ; e-mail : dans la boîte support | Hébergeur VPS ; Brevo ; messagerie de support | UE |
| Newsletter (e-mail, prénom, date du consentement) | Envoyer la newsletter à qui l'a demandée (case décochée par défaut, site ou Réglages de l'appli) | Jusqu'à la désinscription (lien dans chaque e-mail ou Réglages) | Brevo (liste « newsletter ») ; date du consentement chez l'hébergeur VPS ou WordPress | France |
| Démo par e-mail (e-mail, prénom) | Envoyer la démo demandée sur le site, puis 3 e-mails de présentation sur 8 jours (case décochée par défaut) | Jusqu'à la désinscription (lien dans chaque e-mail) | Brevo (liste « Démo ») | France |
| Documents de la famille (pièces d'identité, livret de famille, mutuelle, autres), chiffrés fichier par fichier ; journal d'accès ; liens hors famille (destinataire, but, ouvertures) | Garder les papiers des enfants et les partager à la demande du parent | Jusqu'à la suppression par le parent, puis 30 jours de corbeille et effacement réel (clé détruite) | Hébergeur VPS ; stockage compatible S3 (à choisir, UE) | UE |
| Affiliés : nom public, statut et numéro d'entreprise, site, coordonnées de paiement (IBAN, titulaire, chiffrés), version des conditions acceptée, hachage d'adresse IP | Programme d'affiliation : validation, contrôles, versements | Durée du partenariat, puis durée légale de conservation comptable (à confirmer par le juriste) | Hébergeur VPS | UE |
| Clics et rattachements d'affiliation (heure, hachage d'IP, compte rattaché) et commissions | Calculer les commissions sans révéler les familles à l'affilié | Durée de l'abonnement rattaché, puis durée comptable | Hébergeur VPS | UE |
| Paiement entre parents : identifiant du compte Stripe Connect du parent, pays, état ; paiements (montant, devise, état) | Payer le solde directement sur le compte de l'autre parent | Durée du groupe, puis durée comptable | Hébergeur VPS ; Stripe (vérification d'identité et paiement, sur le compte du parent) | UE ; Stripe : selon l'entité Stripe |
| Abonnements push des appareils (adresse du service de push du navigateur, clés de chiffrement) | Prévenir le parent sur son téléphone quand l'appli est installée | Jusqu'à la désactivation, la déconnexion ou le refus du service | Hébergeur VPS ; service de push du navigateur (Google, Apple, Mozilla) qui ne voit que du contenu chiffré | UE ; services de push : hors UE possible, contenu chiffré de bout en bout |
| Liens d'agenda (jeton haché, dates de création, de coupure et de dernière lecture) | Abonnement Google ou Apple au planning | Jusqu'à la coupure par le parent ; le planning lu reste dans son agenda | Hébergeur VPS ; Google Agenda ou Apple Calendrier, choisis par le parent | UE ; agendas : selon le fournisseur choisi par le parent |
| Pages enregistrées sur le téléphone pour la lecture hors connexion (planning, enfants, argent, aide, famille) | Consulter sans réseau | Jusqu'à la déconnexion (effacées) ou la page suivante | Appareil du parent | Appareil |
| Sauvegardes de la base (toutes les données ci-dessus, chiffrées AES-256-GCM) | Restaurer en cas de panne | 30 jours | Stockage compatible S3 distinct de celui de l'appli (à choisir) | UE |
| Liste d'attente (e-mail, pays, langue) | Prévenir à l'ouverture du pays | Jusqu'à l'ouverture ou la demande d'effacement | Hébergeur VPS | UE |

Brevo est branché (envoi des e-mails, activé par EMAIL_PROVIDER=brevo) : pays et sous-traitants à confirmer dans son contrat. Prestataires à ajouter quand ils seront branchés : Stripe (étape 6), API Claude (étape 7), stockage S3 UE (étapes 5 et 7).
