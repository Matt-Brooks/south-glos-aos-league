import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { GameLink, GameSwitch } from "@/components/game-switch";
import { NavLinks } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";
import { isAdmin } from "@/lib/session";
import { SITE_NAME } from "@/lib/site";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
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
  const admin = await isAdmin();
  return (
    // The theme script sets a class on <html> before React loads.
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <a
          href="#content"
          className="sr-only rounded bg-foreground px-3 py-2 text-background focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
        >
          Skip to content
        </a>
        <header className="border-b border-black/10 dark:border-white/15">
          <div className="mx-auto max-w-5xl space-y-2 px-4 py-4">
            <div className="flex items-start justify-between gap-3">
              <GameLink className="block min-w-0 text-lg font-semibold">
                {SITE_NAME}
              </GameLink>
              <ThemeToggle />
            </div>
            <GameSwitch />
            <NavLinks admin={admin} />
          </div>
        </header>
        <div id="content" tabIndex={-1} className="outline-none">
          {children}
        </div>
      </body>
    </html>
  );
}
