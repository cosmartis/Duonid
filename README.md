# DuoNid

Application web pour parents séparés : garde, échanges de jours, dépenses, enfants.
La consigne complète du projet est dans [`CLAUDE.md`](CLAUDE.md), et le design validé dans [`maquette-duonid.html`](maquette-duonid.html).

> Statut : **étape 1 (fondations)** terminée en local. Voir la liste des étapes dans `CLAUDE.md`, section 11.

## Stack

| Rôle | Choix |
| --- | --- |
| Application | Next.js 16 (App Router) + React 19, TypeScript strict |
| Base de données | PostgreSQL 16 via Prisma 7 |
| File de tâches | pg-boss (dans PostgreSQL), processus `worker` |
| Langues | next-intl, messages ICU dans `messages/` |
| Style | CSS maison (couleurs de la maquette) + Tailwind 4, polices hébergées (Fontsource) |
| Tests | Vitest (calculs et accès), Playwright (parcours en 390 et 1280 px) |
| Déploiement | Docker Compose : `web`, `worker`, `db` (la base n'est jamais exposée) |

## Démarrer en local

Prérequis : Node.js 22 et PostgreSQL 16.

```bash
npm install
cp .env.example .env          # puis remplir AUTH_SECRET
npx prisma migrate dev        # crée les tables
npm run dev                   # http://localhost:3000
npm run worker                # dans un autre terminal (tâches de fond)
```

En développement, les e-mails (codes de connexion) sont écrits dans le dossier `.outbox/`.

## Avec Docker

```bash
cp .env.example .env          # remplir POSTGRES_PASSWORD, AUTH_SECRET, APP_URL
docker compose up -d --build
```

Le site écoute sur `127.0.0.1:3000`, derrière le proxy HTTPS. Les migrations s'appliquent au démarrage.

## Scripts

| Commande | Effet |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm run build` / `npm start` | Build et lancement en production |
| `npm run worker` | File de tâches (développement) |
| `npm test` | Tests Vitest : calculs (`calculs`) et accès interdits (`acces`, base `duonid_test`) |
| `npm run test:e2e` | Parcours Playwright (base `duonid_e2e`) |
| `npm run test:all` | Lint, types, tests et parcours |
| `npm run pays:verifier FR` | Liste ce qui manque pour ouvrir un pays |

## Structure

```
config/pays/          Un fichier par pays (état, langues, devise, urgences sourcées, prix…)
messages/             Traductions ICU (fr, en ; variantes régionales = différences seulement)
prisma/               Schéma et migrations (journal en ajout seul, protégé par la base)
src/app/              Écrans (connexion, création de famille, 5 onglets, Ma famille, Réglages)
src/components/       Composants partagés
src/i18n/             Langues, fausses langues de test (allongée, droite à gauche)
src/lib/              Calculs purs : argent (unités entières, ISO 4217), dates (nuits, semaines ISO), pays
src/server/           Logique serveur : comptes, sessions, familles, contrôle d'accès, e-mails
src/worker/           Tâches de fond (pg-boss)
tests/                unit/ (calculs), integration/ (accès), e2e/ (parcours)
docs/                 Registre des données
```
