import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { SITE_NAME } from "@/lib/site";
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-GB">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <header className="border-b border-black/10 dark:border-white/15">
          <div className="mx-auto max-w-5xl space-y-2 px-4 py-4">
            <Link href="/" className="block text-lg font-semibold">
              {SITE_NAME}
            </Link>
            <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <Link href="/games">Games</Link>
              <Link href="/stats">Stats</Link>
              <Link href="/head-to-head">Head to head</Link>
              <Link href="/armies">Armies</Link>
              <Link href="/insights">Insights</Link>
              <Link href="/season">Season</Link>
              <Link href="/plan-roller">Plan roller</Link>
              <Link href="/next-matchup">Next matchup</Link>
              <Link href="/needs-attention">Needs attention</Link>
              <Link href="/admin">Admin</Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
