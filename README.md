# South Gloucestershire Age of Sigmar League

A game tracker with statistics, army lists, insights and a password-protected admin area for a friends' Age of Sigmar league.

Built with Next.js 15 (App Router), TypeScript, Tailwind CSS, Drizzle ORM, Neon Postgres and Vercel.

## Local setup

You need Node.js 22 or newer and pnpm 10.

```sh
pnpm install
vercel env pull .env.local --yes
pnpm db:migrate
pnpm seed
pnpm dev
```

The pulled Development variables point at the separate dev database. Without Vercel access, copy `.env.example` to `.env.local` and fill it in.

The site runs at http://localhost:3000.

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the development server |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Check types |
| `pnpm test` | Run unit tests |
| `pnpm test:e2e` | Build for production and run browser tests on a throwaway local database |
| `pnpm verify` | Lint, typecheck and unit tests |
| `pnpm verify:all` | Everything, including browser tests |
| `pnpm db:migrate` | Apply the migrations in `drizzle/` |
| `pnpm db:generate` | Create a migration after a schema change |
| `pnpm seed` | Load `data/`, adding new records and keeping existing ones |
| `pnpm seed --dry-run` | Validate `data/` without a database |
| `pnpm units:refresh` | Load the latest unit data by hand |

## Deploying

See [docs/deploy.md](docs/deploy.md) for environment variables, live database updates and nightly backups.

Project rules and the data glossary are in [CLAUDE.md](CLAUDE.md).
