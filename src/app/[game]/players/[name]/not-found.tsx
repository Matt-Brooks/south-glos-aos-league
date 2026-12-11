import type { Metadata } from "next";
import { NotFoundPanel } from "@/components/not-found-panel";

export const metadata: Metadata = { title: "Player not found", robots: { index: false } };

export default function NotFound() {
  return (
    <NotFoundPanel
      title="Player not found"
      text="No one by that name has played in this league yet. Check the spelling, or pick from the players page."
      links={[{ label: "Players", path: "/players" }, { label: "Home", path: "" }]}
    />
  );
}
