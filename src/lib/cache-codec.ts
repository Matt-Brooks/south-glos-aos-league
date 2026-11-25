/**
 * Turns query results into text for the data cache and back. Plain JSON would
 * turn a Map or Set into {} and a Date into a string, so those are tagged.
 */
const TAG = "__cacheCodec";

type Tagged =
  | { [TAG]: "Map"; v: [unknown, unknown][] }
  | { [TAG]: "Set"; v: unknown[] }
  | { [TAG]: "Date"; v: string }
  | { [TAG]: "undefined" };

export function encodeForCache(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key, converted: unknown) {
    // `converted` has already been through toJSON, so look at the original value.
    const raw = this[key];
    if (raw instanceof Map) return { [TAG]: "Map", v: [...raw.entries()] } satisfies Tagged;
    if (raw instanceof Set) return { [TAG]: "Set", v: [...raw] } satisfies Tagged;
    if (raw instanceof Date) return { [TAG]: "Date", v: raw.toISOString() } satisfies Tagged;
    if (raw === undefined && key !== "") return { [TAG]: "undefined" } satisfies Tagged;
    return converted;
  });
}

export function decodeFromCache<T>(text: string): T {
  return JSON.parse(text, (_key, value: unknown) => {
    if (value === null || typeof value !== "object" || !(TAG in value)) return value;
    const tagged = value as Tagged;
    switch (tagged[TAG]) {
      case "Map":
        return new Map(tagged.v);
      case "Set":
        return new Set(tagged.v);
      case "Date":
        return new Date(tagged.v);
      case "undefined":
        return undefined;
    }
  }) as T;
}
