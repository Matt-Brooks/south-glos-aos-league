import Link from "next/link";

const LINKS = [
  ["/admin", "Overview"],
  ["/admin/games/new", "Record a game"],
  ["/admin/games", "Games"],
  ["/admin/lists", "Lists"],
  ["/admin/battleplans", "Battleplans"],
  ["/admin/audit", "Audit log"],
] as const;

export function AdminNav() {
  return (
    <nav aria-label="Admin" className="flex flex-wrap gap-2 text-sm">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} className="rounded border border-black/20 px-3 py-2 dark:border-white/25">
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function CsrfField({ token }: { token: string }) {
  return <input type="hidden" name="csrf" value={token} />;
}
