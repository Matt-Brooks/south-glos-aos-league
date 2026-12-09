import { describe, expect, it, vi } from "vitest";
import { pruneBackups, type BackupPruneStore } from "./backup";

/** A store holding a full backup folder for each date. */
function storeWith(dates: string[], extra: string[] = []) {
  const pathnames = [
    ...dates.flatMap((date) => ["all.json", "games.csv", "manifest.json"].map((file) => `backups/${date}/${file}`)),
    ...extra,
  ];
  const deleted: string[] = [];
  const store: BackupPruneStore = {
    list: vi.fn(async (prefix: string) =>
      pathnames
        .filter((pathname) => pathname.startsWith(prefix))
        .map((pathname) => ({ pathname, url: `https://blob.test/${pathname}` })),
    ),
    delete: vi.fn(async (urls: string[]) => {
      deleted.push(...urls.map((url) => url.replace("https://blob.test/", "")));
    }),
  };
  return { store, deleted };
}

const now = new Date("2026-12-09T03:00:00Z");

describe("pruneBackups", () => {
  it("keeps the last 60 days and deletes older folders whole", async () => {
    // 60 days before 9 Dec is 10 Oct, the last date deleted.
    const { store, deleted } = storeWith(["2026-10-09", "2026-10-10", "2026-10-11", "2026-12-09"]);
    const result = await pruneBackups(store, now);
    expect(result).toEqual({ folders: ["backups/2026-10-09", "backups/2026-10-10"], files: 6 });
    expect(deleted.every((path) => path.startsWith("backups/2026-10-09/") || path.startsWith("backups/2026-10-10/"))).toBe(true);
  });

  it("deletes nothing when every backup is recent", async () => {
    const { store } = storeWith(["2026-12-07", "2026-12-08", "2026-12-09"]);
    expect(await pruneBackups(store, now)).toEqual({ folders: [], files: 0 });
    expect(store.delete).not.toHaveBeenCalled();
  });

  it("always keeps the newest complete backup, however old", async () => {
    const { store, deleted } = storeWith(["2026-08-01", "2026-09-01"], ["backups/2026-12-09/all.json"]);
    const result = await pruneBackups(store, now);
    expect(result.folders).toEqual(["backups/2026-08-01"]);
    expect(deleted.some((path) => path.startsWith("backups/2026-09-01/"))).toBe(false);
  });

  it("never touches files outside dated backup folders", async () => {
    const { store, deleted } = storeWith(["2026-01-01", "2026-12-09"], ["backups/notes.txt", "backups/old/all.json"]);
    await pruneBackups(store, now);
    expect(deleted).not.toContain("backups/notes.txt");
    expect(deleted).not.toContain("backups/old/all.json");
    expect(store.list).toHaveBeenCalledWith("backups/");
  });

  it("honours a different retention period", async () => {
    const { store } = storeWith(["2026-12-01", "2026-12-09"]);
    expect((await pruneBackups(store, now, 7)).folders).toEqual(["backups/2026-12-01"]);
  });
});
