import { config } from "dotenv";
import { closeDb, withDb } from "../src/db";
import { loadImport } from "../src/import/load";
import { readImportSources } from "../src/import/read-sources";
import { formatSummary, hasErrors } from "../src/import/report";
import { buildImport } from "../src/import/transform";
import { countUnitMatches, formatUnitMatches } from "../src/lib/units/report";

config({ path: ".env.local", quiet: true });

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const data = buildImport(readImportSources());

  console.log(formatSummary(data));

  if (hasErrors(data)) {
    console.error("\nValidation failed. Nothing was written.");
    process.exitCode = 1;
    return;
  }
  if (dryRun) {
    console.log("\nDry run. Nothing was written.");
    return;
  }
  if (!process.env.DATABASE_URL) {
    console.error("\nDATABASE_URL is not set. Nothing was written.");
    process.exitCode = 1;
    return;
  }

  const force = process.argv.includes("--force");
  await withDb((db) => loadImport(db, data, { force }));
  console.log(
    force
      ? "\nForced import complete. Existing games and lists now match data/, except manual rules sources."
      : "\nImport complete. New records were added and existing games and lists were left alone.",
  );
  console.log(formatUnitMatches(await withDb((db) => countUnitMatches(db))));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
