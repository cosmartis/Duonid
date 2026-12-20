# DuoNid

Application web de gestion de la co-parentalité : un espace partagé entre les deux parents pour organiser la vie des enfants.

> Statut : structure initiale. Les fonctionnalités restent à développer.

## Stack

| Rôle | Choix |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router) + React 19 |
| Langage | TypeScript (strict) |
| Style | Tailwind CSS 4 |
| Base de données | PostgreSQL via [Prisma 7](https://www.prisma.io) |
| Validation | Zod |
| Qualité | ESLint |
| Déploiement prévu | Vercel + base Postgres managée (Neon, Supabase ou Prisma Postgres) |

Une seule application (front + API via Server Actions / Route Handlers), installable sur mobile en PWA plus tard.

## Démarrage

Prérequis : Node.js 20+ et une base PostgreSQL.

```bash
npm install
cp .env.example .env      # puis renseigner DATABASE_URL
npm run db:migrate        # une fois des modèles ajoutés
npm run dev               # http://localhost:3000
```

## Scripts

| Commande | Effet |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm run build` / `npm start` | Build et lancement en production |
| `npm run lint` | ESLint |
| `npm run typecheck` | Vérification TypeScript |
| `npm run db:generate` | Génère le client Prisma |
| `npm run db:migrate` | Crée et applique une migration |
| `npm run db:studio` | Interface Prisma Studio |

## Structure

```
prisma/
  schema.prisma       Modèles de données
src/
  app/                Pages et routes (App Router)
  components/         Composants React (ui/ = composants génériques)
  lib/                Utilitaires partagés (db.ts = client Prisma)
  server/             Logique métier côté serveur (actions, services)
  types/              Types TypeScript partagés
  generated/          Client Prisma généré (ignoré par git)
docs/                 Documentation fonctionnelle et technique
```

## Fonctionnalités envisagées

À préciser dans le cahier des charges : calendrier de garde partagé, suivi des dépenses et remboursements, messagerie entre parents, informations des enfants (santé, école, contacts), documents partagés, notifications.
