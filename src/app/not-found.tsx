import type { Metadata } from "next";
import { NotFoundPanel } from "@/components/not-found-panel";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <NotFoundPanel
      title="Lost in the Mortal Realms"
      text="That page doesn't exist. The link may be old or mistyped."
      links={[
        { label: "Home", path: "" },
        { label: "All games", path: "/games" },
        { label: "Players", path: "/players" },
      ]}
    />
  );
}
