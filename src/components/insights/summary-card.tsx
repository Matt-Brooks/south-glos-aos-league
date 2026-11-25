import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { SectionHeading } from "@/components/ui/section-heading";
import { StatTile } from "@/components/ui/stat-tile";
import type { SummaryCard } from "@/lib/insight-cards/summary";

/** One headline card: a stat tile that links to the games or lists behind it. */
export function SummaryCardTile({ card, heroDataComplete }: { card: SummaryCard; heroDataComplete: boolean }) {
  return (
    <Link
      href={card.href}
      data-testid={`summary-${card.id}`}
      className="block min-w-0 rounded-card focus-visible:outline-2 focus-visible:outline-ember"
    >
      <StatTile
        label={card.title}
        // Long unit names drop to the heading size so they wrap between words on a phone.
        value={card.headline.length > 14 ? <span className="block text-heading leading-tight">{card.headline}</span> : card.headline}
        className="plate-hover h-full"
        detail={
          <>
            <span className="block">{card.subtitle}</span>
            {card.needsHeroData && !heroDataComplete && (
              <span className="mt-1 inline-block" data-testid="hero-data-incomplete">
                <Badge tone="brass">Hero data incomplete</Badge>
              </span>
            )}
          </>
        }
      />
    </Link>
  );
}

/** A titled grid of cards. Renders nothing when every card was empty. */
export function SummaryCardGroup({
  title,
  cards,
  heroDataComplete,
  testId,
}: {
  title: string;
  cards: SummaryCard[];
  heroDataComplete: boolean;
  testId?: string;
}) {
  if (cards.length === 0) return null;
  return (
    <section className="space-y-3" data-testid={testId}>
      <SectionHeading title={title} as="h3" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => (
          <SummaryCardTile key={card.id} card={card} heroDataComplete={heroDataComplete} />
        ))}
      </div>
    </section>
  );
}
