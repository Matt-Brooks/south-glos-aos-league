import type { Metadata } from "next";
import { NotFoundPanel } from "@/components/not-found-panel";

export const metadata: Metadata = { title: "Planned game not found", robots: { index: false } };

export default function NotFound() {
  return (
    <NotFoundPanel
      title="Planned game not found"
      text="There's no planned game with that number. Played and cancelled games keep their pages, so the link is probably mistyped."
      links={[{ label: "Games", href: "/aos/games" }, { label: "Plan a game", href: "/aos/upcoming/new" }]}
    />
  );
}
