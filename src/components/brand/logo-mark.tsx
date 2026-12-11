import { LOGO_SHAPES } from "@/lib/design/logo";

/** The league logo (see `src/lib/design/logo.ts`). Decorative: the league name always sits beside it. */
export function LogoMark({ className }: { className?: string }) {
  // The shapes are a constant from our own code, never user data.
  return <svg aria-hidden="true" viewBox="0 0 64 64" className={className} dangerouslySetInnerHTML={{ __html: LOGO_SHAPES }} />;
}
