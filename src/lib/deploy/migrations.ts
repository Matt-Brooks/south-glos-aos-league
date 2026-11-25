/** One entry in drizzle/meta/_journal.json. `when` is what drizzle records as created_at. */
export interface JournalEntry {
  tag: string;
  when: number;
}

/**
 * The migrations a database hasn't applied, in order. Drizzle applies every
 * migration newer than the last one it recorded, so that is the test here too.
 * `lastAppliedAt` is null when the database has no migrations table or rows.
 */
export function pendingMigrations(journal: JournalEntry[], lastAppliedAt: number | null): string[] {
  return journal
    .filter((entry) => lastAppliedAt === null || entry.when > lastAppliedAt)
    .map((entry) => entry.tag);
}

/** Only production builds are checked. Previews use the dev database. */
export function shouldCheckMigrations(env: Record<string, string | undefined>): boolean {
  return env.VERCEL_ENV === "production";
}

export function pendingMessage(pending: string[]): string {
  return [
    `The live database is missing ${pending.length === 1 ? "this migration" : "these migrations"}: ${pending.join(", ")}.`,
    "The build stopped so the site keeps running the previous deployment.",
    "Migrate the live database (see docs/deploy.md), then redeploy this commit from Vercel.",
  ].join("\n");
}
