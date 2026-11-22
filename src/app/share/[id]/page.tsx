import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShareLinks } from "@/components/fun/share-links";
import { withDb } from "@/db";
import { RECAP_HEIGHT, RECAP_WIDTH } from "@/lib/fun/recap";
import { fetchGames, gameTitle } from "@/lib/games";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Share game", robots: { index: false } };

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const [game] = await withDb((db) => fetchGames(db, Number(id)));
  if (!game) notFound();
  const title = gameTitle(game);
  const imagePath = `/games/${game.id}/recap.png`;

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <Link href={`/games/${game.id}`} className="text-sm underline underline-offset-2">Back to {title}</Link>
      <h1 className="text-2xl font-bold">Share {title}</h1>
      <Image
        src={imagePath}
        alt={`Recap card for ${title}: ${game.seats.map((s) => `${s.player} ${s.score ?? "no score"}`).join(" v ")}`}
        width={RECAP_WIDTH}
        height={RECAP_HEIGHT}
        unoptimized
        className="h-auto w-full rounded-lg border border-black/10 dark:border-white/15"
      />
      <ShareLinks pagePath={`/games/${game.id}`} imagePath={imagePath} title={title} />
    </main>
  );
}
