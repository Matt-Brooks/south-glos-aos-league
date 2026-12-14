import { SITE_NAME } from "../site";

/** The routes, relative to the site. Shared by /llms.txt, the feed's `about` and the tests. */
export const API_ROUTES = [
  { path: "/api/v1/feed.json", what: "Everything below in one document. Start here." },
  { path: "/api/v1/aos/games", what: "Every Age of Sigmar game, newest first, with seats, scores, round scores and battle tactics scored." },
  { path: "/api/v1/aos/games/{id}", what: "One Age of Sigmar game and the army lists played in it." },
  { path: "/api/v1/aos/players", what: "Age of Sigmar players in name order: games, wins, draws, losses and factions played." },
  { path: "/api/v1/aos/factions", what: "Age of Sigmar factions in name order: games, wins, draws, losses and who played them." },
  { path: "/api/v1/aos/lists", what: "Every army list played in an Age of Sigmar game." },
  { path: "/api/v1/aos/lists/{id}", what: "One army list." },
  { path: "/api/v1/spearhead/games", what: "Every Spearhead game (same shape, no lists or round scores)." },
  { path: "/api/v1/spearhead/games/{id}", what: "One Spearhead game." },
  { path: "/api/v1/spearhead/players", what: "Spearhead players." },
  { path: "/api/v1/spearhead/factions", what: "Spearhead factions." },
  { path: "/api/v1/upcoming", what: "The next planned game, or null. Its lists appear only once both players have locked theirs." },
] as const;

export const API_GLOSSARY: Record<string, string> = {
  "Age of Sigmar": "Warhammer Age of Sigmar, 4th edition. The main game, played at 1000, 1250, 1500 or 2000 points.",
  Spearhead: "A smaller, separate format. Its games, players and factions are listed separately and never combined with Age of Sigmar.",
  Battleplan: "The scenario a game was played on. Each has a twist and an underdog ability.",
  Underdog: "The player behind on victory points at the start of a battle round.",
  "Battle tactics": "Two cards each player chooses per game. Each is scored in a round for 5 victory points.",
  "Round scoring": "Five battle rounds. Each round a player scores objective points plus battle tactic points.",
  Handbook: "The General's Handbook season the game used, such as 2025-26.",
  "Rules source": "index or battletome: which rules the faction was using when the game was played.",
  Tie: "winner is \"Tie\" when nobody won.",
};

export const API_FIELDS: Record<string, string> = {
  "game.id": "Stable id, used in the API and the site's game URL. gameNumber is the league's own numbering (null for Spearhead).",
  "game.roundScoring": "split: objectives and tactics per round. totals: round totals only. none: no round scores were recorded.",
  "game.seats[].wentFirst": "This player took the first turn.",
  "game.dataNotes": "Short notes where the battleplan or a list may not be the one actually used.",
  "list.regiments[].units[].firstAppearance": "This list is where the unit first appeared in the league.",
  "list.points": "The points as written when the game was played. They may differ from current costs.",
  "player/faction records": "Counts only, over every points level. Draws are ties.",
};

export const API_ABOUT = {
  description: `Read-only data from the ${SITE_NAME}, a friends' Warhammer Age of Sigmar league in South Gloucestershire, England. No sign-in needed. Only confirmed games are included.`,
  routes: API_ROUTES,
  glossary: API_GLOSSARY,
  fields: API_FIELDS,
  freshness: "Responses may be up to five minutes old.",
};

/** The /llms.txt text: a guide for assistants (see llmstxt.org). */
export function llmsTxt(origin: string): string {
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${API_ABOUT.description}`,
    "",
    "All responses are JSON, need no authentication and can be fetched from any site. Age of Sigmar and Spearhead data are always kept separate.",
    "",
    "## API",
    "",
    // Templated routes stay plain text: their ids come from the lists above them.
    ...API_ROUTES.map((route) =>
      route.path.includes("{id}") ? `- ${origin}${route.path}: ${route.what}` : `- [${route.path}](${origin}${route.path}): ${route.what}`,
    ),
    "",
    "## Fields",
    "",
    ...Object.entries(API_FIELDS).map(([field, text]) => `- ${field}: ${text}`),
    "",
    "## Glossary",
    "",
    ...Object.entries(API_GLOSSARY).map(([term, text]) => `- ${term}: ${text}`),
    "",
    "## Notes",
    "",
    `- ${API_ABOUT.freshness}`,
    "- Every game and player object has a url to its page on the site.",
    "- Unit warscroll stats are not included.",
    "",
  ];
  return lines.join("\n");
}
