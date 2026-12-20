# Mise en ligne privée de DuoNid (étape 10)

Ce guide décrit l'ordre des opérations sur le VPS Hostinger. Rien n'est fait sur le serveur sans l'accord de Hamid.

## 1. Inspection (lecture seule)
`bash deploy/inspecter-vps.sh app.DOMAINE > rapport-vps.txt`
Le rapport liste les conteneurs, ports, proxy et outils déjà présents (n8n, robots…).
**On ne touche à aucun de leurs conteneurs, ports ou réglages.** Selon le rapport :
- aucun proxy : Caddy avec `deploy/Caddyfile.exemple` ;
- nginx déjà là : ajout de `deploy/nginx-duonid.conf.exemple`, sans modifier les autres sites ;
- autre proxy (Traefik, Nginx Proxy Manager…) : on ajoute une route vers `127.0.0.1:3000` dans son interface.

DuoNid n'écoute que sur `127.0.0.1:${WEB_PORT}` (3000 par défaut, à changer si le port est pris). La base n'a aucun port publié.

## 2. Ce que Hamid fournit, une chose à la fois
1. Accès SSH par clé au VPS.
2. Domaine pointé vers le VPS (`app.DOMAINE`).
3. Compte Brevo avec domaine d'envoi vérifié (clé API).
4. Stockage compatible S3 dans l'UE : un compartiment pour les fichiers, un autre (idéalement chez un autre fournisseur) pour les sauvegardes.
5. Plus tard, avant d'activer chaque fonction : Stripe, clé API Claude avec plafond, etc.

## 3. Fichier `.env` sur le serveur
Copié depuis `.env.example`, rempli par Hamid. Secrets à générer sur le serveur, jamais envoyés dans une conversation :
- `AUTH_SECRET` : `openssl rand -base64 48`
- `POSTGRES_PASSWORD` : `openssl rand -base64 32`
- `SAUVEGARDE_CLE` : `openssl rand -base64 32` (une copie dans le gestionnaire de mots de passe de Hamid)
- `DOCUMENTS_CLE_PRINCIPALE` : `openssl rand -base64 32` (même remarque)
- clés push : `npx web-push generate-vapid-keys`
- `ACCES_RESERVE_EMAILS` : les adresses des testeurs, tant que l'appli est privée.

## 4. Démarrage
`docker compose up -d --build` (migrations appliquées automatiquement avant le web et le worker).

## 5. Sauvegardes et restauration
- Chaque nuit à 2 h 30 (heure du serveur) : sauvegarde chiffrée, relue, copiée hors du serveur, 30 jours conservés.
- Sauvegarde immédiate : `docker compose run --rm worker npm run sauvegarde -- maintenant`
- **Test de restauration complète, obligatoire avant l'ouverture** : `docker compose run --rm worker npm run sauvegarde -- tester`
- Restauration réelle (demande de taper RESTAURER) : `docker compose run --rm worker npm run sauvegarde -- restaurer AAAA-MM-JJ`
- Les fichiers (photos, documents) sont dans le stockage S3 : activer la gestion des versions du compartiment chez le fournisseur.

## 6. Surveillance
`https://app.DOMAINE/api/sante` répond 200 si la base répond et qu'une sauvegarde a moins de 26 heures, 503 sinon.
Un service de surveillance gratuit (par exemple UptimeRobot) appelle cette adresse toutes les 5 minutes et écrit à Hamid en cas de problème.

## 7. Accès réservé
Tant que `ACCES_RESERVE_EMAILS` est rempli, seules ces adresses peuvent se connecter. Les autres voient un message les invitant à laisser leur e-mail sur le site. Les pages ne sont pas indexées par les moteurs de recherche.
