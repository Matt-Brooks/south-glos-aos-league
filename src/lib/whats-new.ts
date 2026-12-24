/**
 * Release notes for the "What's new" pop-up and the /whats-new page.
 * Add a release at the top of RELEASES when a change reaches the site. Its id
 * must sort after every earlier id (use the release date, with -2 and so on for
 * a second release that day). Each visitor sees the newest release once: the
 * pop-up records its id in a cookie as soon as it opens.
 * Safe to import from client components.
 */

export interface ReleaseItem {
  title: string;
  text: string;
  /** Where to see it, such as "/aos/insights#tactic-levels". */
  href?: string;
}

export interface Release {
  /** YYYY-MM-DD, optionally with -2, -3 for later releases the same day. */
  id: string;
  title: string;
  items: ReleaseItem[];
}

export const RELEASES: Release[] = [
  {
    id: "2026-12-24",
    title: "Steadier scoring during a game",
    items: [
      {
        title: "Two phones can score at once",
        text: "Saving scores now adds only the rounds you changed, so two phones no longer overwrite each other. If the scores changed on another phone just before you finish the game, you're shown the latest ones to check first.",
      },
      {
        title: "Correcting an old round keeps your counters",
        text: "Command Points and Rage Dice now reset only the first time a battle round starts, not when you fix an earlier score.",
      },
      {
        title: "Locking a list with a weak signal",
        text: "If the signal drops while you choose a player or lock a list, the page keeps what you entered and you can try again.",
      },
    ],
  },
  {
    id: "2026-12-14",
    title: "League data for AI assistants",
    items: [
      {
        title: "Ask an assistant about the league",
        text: "The league's games, scores, army lists, players and factions are now published as open data. Point Claude or another AI assistant at the Data API link in the footer, and it can answer questions such as who has played the most Skaven, or how a game went round by round. Planned lists stay secret until both are revealed.",
        href: "/llms.txt",
      },
    ],
  },
  {
    id: "2026-12-11-3",
    title: "Games keep going when the signal drops",
    items: [
      {
        title: "Counters wait for the connection",
        text: "If the tablet loses signal during a game, counter taps stay on screen and a banner says they'll save when the connection is back. They then save by themselves. Round scores that can't be sent stay in the sheet with a message, ready to save again.",
      },
      {
        title: "Clearer missing pages",
        text: "A link to a game, list, player, faction or planned game that doesn't exist now says which one is missing and where to look instead.",
      },
    ],
  },
  {
    id: "2026-12-11-2",
    title: "A league logo",
    items: [
      {
        title: "The Prince of Wales Bridge, forged",
        text: "The league has its own logo: the Severn crossing that lands in South Gloucestershire, with its cables drawn as ember blades and a beacon on the tower. You'll see it in the header, on your browser tab, on your home screen if you add the site to it, and on link previews in WhatsApp.",
      },
    ],
  },
  {
    id: "2026-12-11",
    title: "The mic understands unit names better",
    items: [
      {
        title: "Misheard names still find their unit",
        text: "Speech recognition often writes made-up unit names as ordinary words, like \u201cask her gun true blades\u201d. In-game mode now checks several of its guesses and matches names by how they sound, so it finds the right unit far more often.",
      },
    ],
  },
  {
    id: "2026-12-10-4",
    title: "Rage Dice follow your Fury",
    items: [
      {
        title: "Rage Dice start each round at your Fury Level",
        text: "In 2026-27 games, Fury Level now carries over from round to round (up to 7), and at the start of each battle round your Rage Dice are set to your Fury Level.",
      },
    ],
  },
  {
    id: "2026-12-10-3",
    title: "Command Points that start right",
    items: [
      {
        title: "4 Command Points each round",
        text: "In In-game mode, Command Points now go back to 4 at the start of each battle round, not 0. In the first round, a player whose list leaves 50 points or more spare (1950 or less in a 2000-point game) starts on 5.",
      },
    ],
  },
  {
    id: "2026-12-10-2",
    title: "Keep score at the table",
    items: [
      {
        title: "A scoreboard in In-game mode",
        text: "In-game mode now opens on a scoreboard with the battle round and both players' scores. Switch to Units to see the lists. Tap the round or a score to enter that round: objectives with large \u2212 and + buttons, and a tap for each battle tactic scored. A round scored as 0 still counts, so the battle round moves on once both players have scored it.",
      },
      {
        title: "Command Points, Fury and Rage",
        text: "Each player has large \u2212 and + buttons for their Command Points (0 to 5, back to 0 each new round). In 2026-27 games there are Fury Level (0 to 7) and Rage Dice too. Every phone and tablet at the table sees the same numbers.",
      },
      {
        title: "Pick up where you left off",
        text: "Scores are saved round by round. The Submit scores page shows them too, and has a Save progress button, so a game can be scored at the table, on the page, or both.",
      },
    ],
  },
  {
    id: "2026-12-10",
    title: "In-game mode, made for the table",
    items: [
      {
        title: "Full screen with big unit cards",
        text: "In-game mode now fills the screen of your tablet or phone. Each unit card shows its move, health, save, control and any ward at a glance. Tap a card for its weapons, abilities and keywords, or tap a battle tactic card to see its three stages. The cross in the corner takes you back.",
      },
      {
        title: "Ask out loud, hear the answer",
        text: "Tap the large microphone in the corner and ask something like “What's the save on Matt's Vampire Lord?”. The answer is read out and the unit's card opens. The speaker button next to it mutes spoken answers on that device.",
      },
    ],
  },
  {
    id: "2026-12-09-2",
    title: "In-game mode",
    items: [
      {
        title: "Both lists on one screen",
        text: "Once both lists are locked, open In-game mode from the planned game. It shows both armies with their tactics, and keeps the screen awake for a propped-up tablet or phone.",
      },
      {
        title: "Ask about a unit",
        text: "Tap the microphone and ask something like \u201cWhat's the ward save on the Deathrattle Skeletons?\u201d, or type it. Answers come from each unit's warscroll data, and the unit is highlighted. Ask with the league code.",
      },
    ],
  },
  {
    id: "2026-12-09",
    title: "Victories, tactic levels and drops",
    items: [
      {
        title: "Major and minor victories",
        text: "A win by 5 VP or more is a major victory, and a smaller win is a minor victory. Game cards show which, and the games browser can filter by it.",
        href: "/aos/games?victory=major",
      },
      {
        title: "Tactic levels",
        text: "Each battle tactic has three levels, scored in order and one a round. Insights now show how many levels players score and which rounds they score them in.",
        href: "/aos/insights#tactic-levels",
      },
      {
        title: "Drops",
        text: "Lists show their drops (each regiment, auxiliary unit and Regiment of Renown), and the Armies page shows results by drops.",
        href: "/aos/armies#drops",
      },
      {
        title: "Score checks",
        text: "When you enter scores, each tactic shows the level it scores, with a gentle warning if a score goes past what the rules allow (80 VP a game).",
      },
    ],
  },
];

export const WHATS_NEW_COOKIE = "whats_new_seen";
/** Two years, in seconds. */
export const WHATS_NEW_MAX_AGE = 60 * 60 * 24 * 365 * 2;

/** The newest release, if this visitor hasn't seen it yet. */
export function unseenRelease(seen: string | undefined, releases: Release[] = RELEASES): Release | null {
  const latest = releases[0];
  if (!latest) return null;
  return seen !== undefined && seen >= latest.id ? null : latest;
}
