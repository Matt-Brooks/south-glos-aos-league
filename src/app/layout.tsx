import type { Metadata } from "next";
import Link from "next/link";
import { Barlow_Condensed, Inter } from "next/font/google";
import { cookies } from "next/headers";
import { SiteHeader } from "@/components/site-header";
import { WhatsNew } from "@/components/whats-new";
import { WHATS_NEW_COOKIE, unseenRelease } from "@/lib/whats-new";
import { publicData } from "@/lib/public-data";
import { isAdmin } from "@/lib/session";
import { SITE_NAME } from "@/lib/site";
import "./globals.css";

const display = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const body = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  },
  description: `Game tracker with statistics and insights for the ${SITE_NAME}.`,
  applicationName: SITE_NAME,
  openGraph: {
    siteName: SITE_NAME,
    title: SITE_NAME,
    type: "website",
    locale: "en_GB",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Only one game can be planned at a time, so the Plan a game button hides while one is.
  const [admin, planned, cookieStore] = await Promise.all([isAdmin(), publicData.plannedGames(), cookies()]);
  // Decided on the server, so a visitor who has seen the latest release gets no flash of it.
  const release = unseenRelease(cookieStore.get(WHATS_NEW_COOKIE)?.value);
  return (
    <html lang="en-GB" className={`${display.variable} ${body.variable}`}>
      <body
        className="antialiased"
      >
        <a
          href="#content"
          className="sr-only rounded bg-ember px-3 py-2 text-on-ember focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
        >
          Skip to content
        </a>
        <SiteHeader admin={admin} canPlan={planned.length === 0} />
        <div id="content" tabIndex={-1} className="outline-none">
          {children}
        </div>
        <footer className="mx-auto mt-section max-w-6xl border-t border-line px-4 py-4 text-xs text-muted">
          <p className="flex flex-wrap justify-between gap-2">
            <span>{SITE_NAME}</span>
            <Link href="/whats-new" className="underline underline-offset-2 hover:text-foreground">
              What&apos;s new
            </Link>
            {/* Admin is only in the main navigation once signed in. */}
            <Link href="/admin" className="underline underline-offset-2 hover:text-foreground">
              {admin ? "Admin" : "Admin sign in"}
            </Link>
          </p>
        </footer>
        {release && <WhatsNew release={release} />}

      </body>
    </html>
  );
}
