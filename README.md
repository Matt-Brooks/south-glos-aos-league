# South Gloucestershire Age of Sigmar League

Game tracker with statistics and insights. This repository is currently a project scaffold, and league features have not been built yet.

Built with Next.js 15 (App Router), TypeScript, Tailwind CSS, Drizzle ORM and Neon Postgres.

## Prerequisites

- [Node.js](https://nodejs.org/) 22 or newer
- [pnpm](https://pnpm.io/) 10 (`npm install -g pnpm@10`)
- A [Neon](https://neon.tech/) Postgres database, needed for the database commands

## Local setup

1. Install dependencies:

   ```sh
   pnpm install
   ```

2. Create your local environment file:

   ```sh
   cp .env.example .env.local
   ```

3. Fill in `.env.local`:

   | Variable                | Purpose                                                       |
   | ----------------------- | ------------------------------------------------------------- |
   | `DATABASE_URL`          | Neon Postgres connection string                               |
   | `ADMIN_PASSWORD`        | Password for the league admin area                            |
   | `SESSION_SECRET`        | Random secret for signing sessions, at least 32 characters    |
   | `BLOB_READ_WRITE_TOKEN` | Vercel Blob read/write token                                  |

   You can generate a session secret with:

   ```sh
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

4. Apply the database schema and seed it:

   ```sh
   pnpm db:push
   pnpm seed
   ```

   The seed validates everything in `data/`, prints a summary, and writes nothing if validation fails. It is safe to re-run. Use `pnpm seed --dry-run` to validate without a database.

5. Start the development server and open <http://localhost:3000>:

   ```sh
   pnpm dev
   ```

## Testing

Install the Playwright browser once before running end-to-end tests:

```sh
pnpm exec playwright install chromium
```

Then run:

```sh
pnpm test       # unit tests (Vitest)
pnpm test:e2e   # end-to-end tests (Playwright) on a fresh local database, no Neon needed
pnpm lint       # ESLint
pnpm typecheck  # TypeScript
```

## Other commands

```sh
pnpm build        # production build
pnpm start        # serve the production build
pnpm test:watch   # unit tests in watch mode
pnpm db:generate  # generate SQL migrations from the schema
pnpm db:studio    # open Drizzle Studio
```

## Project layout

```text
data/          Exported league data
e2e/           Playwright tests
scripts/       Project scripts, including the seed
src/app/       Next.js routes and layout
drizzle/       Generated SQL migrations
src/db/        Drizzle client and schema
src/import/    Data importer and validation
src/lib/       Shared code
```
