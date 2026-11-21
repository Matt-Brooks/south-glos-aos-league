import { formatDate } from "@/lib/format";
import type { UnitIndex } from "@/lib/unit-data/matching";
import { NO_LICENCE } from "@/lib/unit-data/types";

/** Credits the unit data on any page that shows it. */
export function UnitDataAttribution({ index }: { index: UnitIndex }) {
  const { version } = index;
  if (!version) return null;
  return (
    <footer
      data-testid="unit-data-attribution"
      className="border-t border-black/10 pt-3 text-xs text-foreground/70 dark:border-white/15"
    >
      <p>
        Unit data from{" "}
        <a
          href={version.sourceUrl}
          rel="noreferrer"
          target="_blank"
          className="underline underline-offset-2"
        >
          {version.sourceUrl.replace(/^https:\/\/(github\.com\/)?/, "")}
        </a>{" "}
        (commit {version.commitHash.slice(0, 7)}, {formatDate(version.commitDate.slice(0, 10))}).{" "}
        {version.licence === NO_LICENCE
          ? "The source states no licence."
          : `Source licence: ${version.licence}.`}
      </p>
      <p>
        This is an unofficial fan site, not affiliated with or endorsed by Games Workshop.
        Warhammer and Age of Sigmar are trademarks of Games Workshop Ltd.
      </p>
    </footer>
  );
}
