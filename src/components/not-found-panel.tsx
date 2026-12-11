import Link from "next/link";
import { LogoMark } from "@/components/brand/logo-mark";
import { GameLink } from "@/components/game-switch";

export interface NotFoundLink {
  label: string;
  /** A path inside the current game (Age of Sigmar or Spearhead), such as "/games". */
  path?: string;
  /** A fixed address, for Age of Sigmar-only pages such as "/aos/lists". */
  href?: string;
}

const primary = "inline-flex min-h-10 items-center rounded bg-ember px-4 text-sm font-medium text-on-ember";
const secondary = "inline-flex min-h-10 items-center rounded-control border border-line-strong px-4 text-sm font-medium";

/** The body of every 404 page: the logo, what's missing and where to go instead. The first link is the main one. */
export function NotFoundPanel({ title, text, links }: { title: string; text: string; links: NotFoundLink[] }) {
  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-12 text-center" data-testid="not-found">
      <LogoMark className="h-16 w-16 opacity-80" />
      <p className="text-sm font-medium text-muted">404</p>
      <h1 className="page-title">{title}</h1>
      <p className="text-sm text-muted">{text}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {links.map((link, index) => {
          const className = index === 0 ? primary : secondary;
          return link.href ? (
            <Link key={link.label} href={link.href} className={className}>
              {link.label}
            </Link>
          ) : (
            <GameLink key={link.label} path={link.path} className={className}>
              {link.label}
            </GameLink>
          );
        })}
      </div>
    </main>
  );
}
