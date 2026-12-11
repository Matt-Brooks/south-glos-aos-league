/**
 * Tries Claude's unit picking on a made-up table, for questions the name
 * matching can't place. Needs ANTHROPIC_API_KEY in the environment, and spends
 * a fraction of a penny per question. Run with `pnpm ask:try`.
 */
import { claudeAnswerer, claudeUnitResolver } from "../src/lib/ask/claude";
import { answerQuestions } from "../src/lib/ask/rules";
import type { TableContext, TableUnit } from "../src/lib/ask/types";

const unit = (key: string, seat: 1 | 2, listName: string, save: string): TableUnit => ({
  key,
  seat,
  player: seat === 1 ? "Matt" : "Thom",
  faction: seat === 1 ? "Soulblight Gravelords" : "Helsmiths of Hashut",
  listName,
  reinforced: false,
  card: {
    id: Number(key.replace("-", "")),
    name: listName,
    faction: "Test",
    stats: { move: '5"', health: "2", save, control: "1", banishment: null },
    weapons: [],
    abilities: [],
    keywords: [],
  },
});

const table: TableContext = {
  units: [
    unit("1-0", 1, "Radukar the Beast", "4+"),
    unit("1-1", 1, "Askurgan Trueblades", "4+"),
    unit("1-2", 1, "Vengorian Lord", "5+"),
    unit("1-3", 1, "Vargheists", "5+"),
    unit("2-0", 2, "Infernal Cohort with Hashutite Spears", "4+"),
    unit("2-1", 2, "Hobgrot Slittas", "6+"),
    unit("2-2", 2, "Dominator Engine with Bane Maces", "2+"),
  ],
};

const QUESTIONS = [
  ["what's the save on the rad you car"],
  ["what's the save on the varg guests", "what's the save on the bargh guests"],
  ["what's the save on the hob grot slitters"],
  ["what's the save on thom's dominate her engine"],
  ["what's the save on the infernal co-hort"],
  ["is it my turn"],
];

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Set ANTHROPIC_API_KEY first.");
  const claude = claudeAnswerer(claudeUnitResolver);
  for (const guesses of QUESTIONS) {
    const rules = answerQuestions(guesses, table);
    const started = Date.now();
    const answer = await claude.answer(guesses, table);
    console.log(`"${guesses[0]}"\n  rules:  ${rules.text}\n  claude: ${answer.text} (${Date.now() - started}ms)\n`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
