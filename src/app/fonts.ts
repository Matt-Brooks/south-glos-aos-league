import { Barlow_Condensed, Inter } from "next/font/google";

const display = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const body = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

/** Classes for <html> that load the display and body fonts. Shared by the root layout and the global error page. */
export const fontVariables = `${display.variable} ${body.variable}`;
