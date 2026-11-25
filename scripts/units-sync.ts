import { config } from "dotenv";
import { closeDb, withDb } from "../src/db";
import {
  buildNormalisationReport,
  countUnitMatches,
  formatNormalisationReport,
  formatUnitMatches,
} from "../src/lib/units/report";
import { syncUnits } from "../src/lib/units/sync";

config({ path: ".env.local", quiet: true });

/** Matches list entries to units, refreshes first appearances and prints the review report. */
async function main() {
  const summary = await withDb((db) => db.transaction((tx) => syncUnits(tx)));
  console.log(`New units: ${summary.newUnits.length}. Flagged as likely typos: ${summary.flagged.length}.\n`);
  console.log(formatNormalisationReport(await withDb((db) => buildNormalisationReport(db))));
  console.log(`\n${formatUnitMatches(await withDb((db) => countUnitMatches(db)))}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
