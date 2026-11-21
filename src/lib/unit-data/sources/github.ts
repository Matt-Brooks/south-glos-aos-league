import { parseBattleScribe } from "../battlescribe";
import {
  NO_LICENCE,
  type SourceVersion,
  type UnitDataSource,
  type UnitRecord,
} from "../types";

const OWNER = "opengameproject";
const REPO = "aos-data";
export const AOS_DATA_URL = `https://github.com/${OWNER}/${REPO}`;

const API = `https://api.github.com/repos/${OWNER}/${REPO}`;
const RAW = `https://raw.githubusercontent.com/${OWNER}/${REPO}`;
const HEADERS = { "User-Agent": "aos-league-unit-refresh" };
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const CONCURRENCY = 8;

type FetchLike = typeof fetch;

async function getJson<T>(fetcher: FetchLike, url: string): Promise<T> {
  const response = await fetcher(url, {
    headers: { ...HEADERS, Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Source request failed (${response.status})`);
  return (await response.json()) as T;
}

/** Reads the BattleScribe files from the source's GitHub repo at a commit. */
export function createGitHubSource(fetcher: FetchLike = fetch): UnitDataSource {
  return {
    async latest(): Promise<SourceVersion> {
      const [commits, repo] = await Promise.all([
        getJson<{ sha: string; commit: { committer: { date: string } } }[]>(
          fetcher,
          `${API}/commits?per_page=1`,
        ),
        getJson<{ license: { spdx_id?: string } | null }>(fetcher, API),
      ]);
      const commit = commits[0];
      if (!commit || !/^[0-9a-f]{40}$/.test(commit.sha)) {
        throw new Error("Source returned no valid commit");
      }
      const spdx = repo.license?.spdx_id;
      return {
        commitHash: commit.sha,
        commitDate: commit.commit.committer.date,
        url: AOS_DATA_URL,
        licence: spdx && spdx !== "NOASSERTION" ? spdx : NO_LICENCE,
      };
    },

    async load(version: SourceVersion): Promise<UnitRecord[]> {
      if (!/^[0-9a-f]{40}$/.test(version.commitHash)) {
        throw new Error("Invalid commit hash");
      }
      const tree = await getJson<{
        truncated: boolean;
        tree: { path: string; type: string; size?: number }[];
      }>(fetcher, `${API}/git/trees/${version.commitHash}?recursive=1`);
      if (tree.truncated) throw new Error("Source file list was truncated");

      const paths = tree.tree
        .filter(
          (item) =>
            item.type === "blob" &&
            /^[^/]+\.(cat|gst)$/.test(item.path) &&
            !item.path.startsWith("Path to Glory") &&
            (item.size ?? 0) <= MAX_FILE_BYTES,
        )
        .map((item) => item.path);

      const files: { name: string; text: string }[] = [];
      let next = 0;
      await Promise.all(
        Array.from({ length: CONCURRENCY }, async () => {
          while (next < paths.length) {
            const path = paths[next++];
            const response = await fetcher(
              `${RAW}/${version.commitHash}/${encodeURIComponent(path)}`,
              { headers: HEADERS, signal: AbortSignal.timeout(60_000) },
            );
            if (!response.ok) {
              throw new Error(`Could not download ${path} (${response.status})`);
            }
            files.push({ name: path, text: await response.text() });
          }
        }),
      );
      files.sort((a, b) => a.name.localeCompare(b.name));
      return parseBattleScribe(files);
    },
  };
}
