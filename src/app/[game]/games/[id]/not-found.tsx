import type { Metadata } from "next";
import { NotFoundPanel } from "@/components/not-found-panel";

export const metadata: Metadata = { title: "Game not found", robots: { index: false } };

export default function NotFound() {
  return (
    <NotFoundPanel
      title="Game not found"
      text="There's no game with that number. It may have been removed, or the link is mistyped."
      links={[{ label: "All games", path: "/games" }, { label: "Home", path: "" }]}
    />
  );
}
