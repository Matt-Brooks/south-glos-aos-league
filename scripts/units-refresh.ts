import { config } from "dotenv";
import { closeDb, withDb } from "../src/db";
import { refreshUnitData } from "../src/lib/unit-data/refresh";
import { getUnitDataSource } from "../src/lib/unit-data/sources";

config({ path: ".env.local", quiet: true });

async function main() {
  const force = process.argv.includes("--force");
  const result = await withDb((db) =>
    refreshUnitData(db, getUnitDataSource(), { force }),
  );

  if (result.status === "up-to-date") {
    console.log(`Unit data is up to date at ${result.commitHash.slice(0, 7)}.`);
    return;
  }

  const { summary } = result;
  console.log(`Loaded ${summary.totalUnits} units at ${result.commitHash.slice(0, 7)}.`);
  if (summary.baseline) console.log("First load, so no changes to compare.");
  console.log(`Added: ${summary.added.length}`);
  console.log(`Removed: ${summary.removed.length}`);
  console.log(`Renamed: ${summary.renamed.length}`);
  console.log(`Points changed: ${summary.pointsChanged.length}`);
  console.log(`Stats changed: ${summary.statsChanged.length}`);
  console.log(`Aliases no longer matching: ${summary.staleAliases.length}`);
  console.log(`List names to review: ${summary.unmatchedNames}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Unit refresh failed");
    process.exitCode = 1;
  })
  .finally(closeDb);
