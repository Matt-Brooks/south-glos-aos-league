import type { Metadata } from "next";
import { NotFoundPanel } from "@/components/not-found-panel";

export const metadata: Metadata = { title: "Faction not found", robots: { index: false } };

export default function NotFound() {
  return (
    <NotFoundPanel
      title="Faction not found"
      text="No games have been played with that faction yet, or the name is misspelt."
      links={[{ label: "Factions", path: "/factions" }, { label: "Home", path: "" }]}
    />
  );
}
