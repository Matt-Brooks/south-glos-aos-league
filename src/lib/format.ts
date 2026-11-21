const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Formats an ISO date such as 2026-09-26 as 26 Sept 2026. */
export function formatDate(isoDate: string): string {
  return dateFormat.format(new Date(`${isoDate}T00:00:00Z`));
}

export function formatPercent(value: number | null): string {
  return value === null ? "n/a" : `${Math.round(value * 100)}%`;
}

export function formatAverage(value: number | null): string {
  return value === null ? "n/a" : value.toFixed(1);
}

/** A one-decimal value with an explicit sign, such as +4.5 or -2.0. */
export function formatSigned(value: number | null): string {
  if (value === null) return "n/a";
  const rounded = value.toFixed(1);
  return value > 0 && rounded !== "0.0" ? `+${rounded}` : rounded;
}
