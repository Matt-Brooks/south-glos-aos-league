import type { Metadata } from "next";
import { NotFoundPanel } from "@/components/not-found-panel";

export const metadata: Metadata = { title: "No Wrapped for that player", robots: { index: false } };

export default function NotFound() {
  return (
    <NotFoundPanel
      title="No Wrapped for that player"
      text="There's no Season Wrapped for that player and season. Check the spelling, or pick a player from Season Wrapped."
      links={[{ label: "Season Wrapped", href: "/aos/wrapped" }, { label: "Players", path: "/players" }]}
    />
  );
}
