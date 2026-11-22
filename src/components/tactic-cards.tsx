import type { TacticCardView } from "@/lib/reference/queries";

const TIER_LABELS = { affray: "Affray", strike: "Strike", domination: "Domination" };

/** A list's chosen cards. An uncertain list match is never shown as fact. */
export function TacticCards({
  cards,
  certain,
}: {
  cards: TacticCardView[] | undefined;
  certain: boolean;
}) {
  if (!cards || cards.length === 0) {
    return <p className="text-sm text-foreground/70">Battle tactic cards not recorded.</p>;
  }
  return (
    <div className="space-y-2" data-testid="tactic-cards">
      <h3 className="text-sm font-semibold">{certain ? "Battle tactic cards" : "Possibly these battle tactic cards"}</h3>
      {cards.map((card) => (
        <details key={card.id} open className="rounded border border-black/10 p-2 dark:border-white/15">
          <summary className="cursor-pointer text-sm font-medium">{card.name}</summary>
          <dl className="mt-1 space-y-1.5">
            {card.tactics.map((tactic) => (
              <div key={tactic.tier} className="text-sm">
                <dt>
                  <span className="text-xs text-foreground/70">{TIER_LABELS[tactic.tier]}: </span>
                  <span className="font-medium">{tactic.name}</span>
                </dt>
                <dd className="text-xs break-words text-foreground/80">{tactic.condition}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
    </div>
  );
}
