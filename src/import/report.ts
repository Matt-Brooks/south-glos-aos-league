import type { ImportData } from "./types";

function table(rows: [string, string | number][]): string {
  const width = Math.max(...rows.map(([label]) => label.length));
  const valueWidth = Math.max(...rows.map(([, v]) => String(v).length));
  const rule = `+-${"-".repeat(width)}-+-${"-".repeat(valueWidth)}-+`;
  const body = rows.map(
    ([label, value]) =>
      `| ${label.padEnd(width)} | ${String(value).padStart(valueWidth)} |`,
  );
  return [rule, ...body, rule].join("\n");
}

export function hasErrors(data: ImportData): boolean {
  return data.issues.some((issue) => issue.severity === "error");
}

/** Builds the printable summary of what was imported and what failed. */
export function formatSummary(data: ImportData): string {
  const league = data.games.filter((g) => g.mode === "standard");
  const spearhead = data.games.filter((g) => g.mode === "spearhead");
  const errors = data.issues.filter((i) => i.severity === "error");
  const warnings = data.issues.filter((i) => i.severity === "warning");

  const summary = table([
    ["Games: standard", league.length],
    ["Games: Spearhead", spearhead.length],
    ["Games: total", data.games.length],
    ["Standard games with round scores", league.filter((g) => g.rounds.length > 0).length],
    ["Round rows", data.games.reduce((n, g) => n + g.rounds.length, 0)],
    ["Tactics scored rows", data.games.reduce((n, g) => n + g.tacticsScored.length, 0)],
    ["Lists", data.lists.length],
    ["List units", data.lists.reduce((n, l) => n + l.units.length, 0)],
    ["Players", data.players.length],
    ["Factions", data.factions.length],
    ["Handbooks", data.reference.handbooks.length],
    ["Battleplans", data.reference.handbooks.reduce((n, h) => n + h.battleplans.length, 0)],
    ["Battle tactic cards", data.reference.handbooks.reduce((n, h) => n + h.battle_tactic_cards.length, 0)],
    ["Lists with no recorded tactic cards", data.lists.filter((l) => !l.tacticCards).length],
    ["Battletome releases", data.factionReleases.length],
    ["Index list uses", league.flatMap((g) => g.players).filter((p) => p.listKey && p.rulesSource === "index").length],
    ["Battletome list uses", league.flatMap((g) => g.players).filter((p) => p.listKey && p.rulesSource === "battletome").length],
    ["Manually confirmed rules sources", league.flatMap((g) => g.players).filter((p) => p.rulesSourceBasis === "manual").length],
    ["Spearhead games without scores", spearhead.filter((g) => g.players.every((p) => p.score === null)).length],
    ["Spearhead games without a first player", spearhead.filter((g) => !g.firstPlayer).length],
    ["Validation failures", errors.length],
    ["Warnings", warnings.length],
  ]);

  const section = (title: string, issues: typeof data.issues) =>
    issues.length === 0
      ? `${title}: none`
      : [
          `${title}:`,
          ...issues.map((i) => `  [${i.code}] ${i.where}: ${i.message}`),
        ].join("\n");

  return [
    summary,
    section("Validation failures", errors),
    section("Warnings", warnings),
  ].join("\n\n");
}
