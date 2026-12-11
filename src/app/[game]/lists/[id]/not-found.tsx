import type { Metadata } from "next";
import { NotFoundPanel } from "@/components/not-found-panel";

export const metadata: Metadata = { title: "List not found", robots: { index: false } };

export default function NotFound() {
  return (
    <NotFoundPanel
      title="List not found"
      text="There's no list with that number. It may have been removed, or the link is mistyped."
      links={[{ label: "All lists", href: "/aos/lists" }, { label: "All games", path: "/games" }]}
    />
  );
}
