import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

async function main() {
  // Placeholder: no tables exist yet, so there is nothing to seed.
  console.log("Nothing to seed yet.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
