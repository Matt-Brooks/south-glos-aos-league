export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "theme";

export const parseTheme = (value: string | null): ThemeChoice =>
  value === "light" || value === "dark" ? value : "system";

export const isDarkTheme = (choice: ThemeChoice, systemDark: boolean): boolean =>
  choice === "dark" || (choice === "system" && systemDark);

/** Runs before first paint, so a dark page never flashes white. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var c=document.documentElement.classList;c.toggle("dark",d);c.toggle("light",!d)}catch(e){}})()`;
