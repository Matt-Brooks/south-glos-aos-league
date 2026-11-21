/**
 * The one place names are normalised for army analysis. A key is for matching
 * only. Pages show the most common original spelling.
 */
function singularWord(word: string): string {
  if (word.length <= 3 || word.endsWith("'s")) return word;
  if (/(ss|us|is)$/.test(word)) return word;
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

/** A matching key that ignores spacing, case, apostrophe style and plurals. */
export function nameKey(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .split(" ")
    .map(singularWord)
    .join(" ");
}

/** A stricter key for matching external data, which also ignores punctuation. */
export function matchKey(name: string): string {
  return nameKey(name)
    .replace(/'/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map(singularWord)
    .join(" ");
}

/** Splits "2x Grandhammer" into its name and number of copies. */
export function parseCopies(name: string): { name: string; copies: number } {
  const match = name.trim().match(/^(\d+)x\s+(.+)$/i);
  return match
    ? { name: match[2].trim(), copies: Number(match[1]) }
    : { name: name.trim(), copies: 1 };
}

/** Maps each key to its most common spelling, breaking ties alphabetically. */
export function displayNames(names: string[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const raw of names) {
    const name = raw.trim().replace(/\s+/g, " ");
    const key = nameKey(name);
    const spellings = counts.get(key) ?? new Map<string, number>();
    spellings.set(name, (spellings.get(name) ?? 0) + 1);
    counts.set(key, spellings);
  }
  return new Map(
    [...counts.entries()].map(([key, spellings]) => [
      key,
      [...spellings.entries()].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      )[0][0],
    ]),
  );
}
