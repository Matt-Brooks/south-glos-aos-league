"use server";

import { randomUUID } from "node:crypto";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withDb } from "@/db";
import * as schema from "@/db/schema";
import { parseGameInput, type SaveStatus } from "@/lib/admin/game-input";
import { AdminInputError, saveGame, saveList, setGameDeleted } from "@/lib/admin/game-store";
import {
  ADMIN_ACTOR,
  assertSameOrigin,
  clientIp,
  requireAdminAction,
} from "@/lib/admin/guard";
import { allowLoginAttempt, clearLoginAttempts, clientKey } from "@/lib/admin/rate-limit";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  isUsableSecret,
} from "@/lib/auth";
import { leagueCodeProblem, saveLeagueCode } from "@/lib/league-code";
import {
  PasswordChangeError,
  adminPasswordMatches,
  changeAdminPassword,
  fetchAdminPasswordHash,
  sessionVersion,
} from "@/lib/admin-password";
import { refreshSessionVersion } from "@/lib/admin/session-version";
import { allowWithinLimit, purposeKey } from "@/lib/admin/rate-limit";
import { PlannedError, clearPlannedLists, markPlannedGameChecked } from "@/lib/planned/store";
import { parsePointsSetting } from "@/lib/points-scope";
import { refreshPublicData } from "@/lib/public-data";
import { savePointsSetting } from "@/lib/site-settings";
import {
  confirmUnitAlias,
  mergeUnits,
  moveUnitAlias,
  renameUnit,
  setUnitHeroes,
  splitUnitAlias,
} from "@/lib/units/admin";
import { confirmAlias } from "@/lib/unit-data/queries";
import { refreshUnitData } from "@/lib/unit-data/refresh";
import { getUnitDataSource } from "@/lib/unit-data/sources";

export type ActionResult = { ok: true; id: number } | { ok: false; errors: string[] };

const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;
const SCREENSHOT_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Clears the cached public data and refreshes every page, so changes show at once. */
const refreshSite = () => {
  refreshPublicData();
  revalidatePath("/", "layout");
};

const positiveId = (value: unknown) =>
  typeof value === "string" && /^\d{1,9}$/.test(value) ? Number(value) : null;

export async function login(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const password = formData.get("password");
  const secret = process.env.SESSION_SECRET;
  if (typeof password !== "string" || !isUsableSecret(secret)) {
    redirect("/admin?error=1");
  }

  const key = clientKey(await clientIp(), secret);
  const allowed = await withDb((db) => allowLoginAttempt(db, key));
  if (!allowed) redirect("/admin?error=locked");
  const stored = await withDb((db) => fetchAdminPasswordHash(db));
  if (!adminPasswordMatches(password, stored, process.env.ADMIN_PASSWORD)) {
    redirect("/admin?error=1");
  }
  await withDb((db) => clearLoginAttempts(db, key));

  const store = await cookies();
  store.set(SESSION_COOKIE, createSessionToken(secret, sessionVersion(stored)), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect("/admin");
}

export async function logout(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/admin");
}

/** Runs only when an admin presses the button. It is never scheduled. */
export async function refreshUnitsAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));

  let outcome: "updated" | "current" | "failed";
  try {
    const result = await withDb(async (db) => {
      const refreshed = await refreshUnitData(db, getUnitDataSource());
      await db.insert(schema.auditLog).values({
        who: ADMIN_ACTOR,
        action: "refresh_unit_data",
        entity: `unit_data:${refreshed.commitHash}`,
        before: null,
        after: { status: refreshed.status },
      });
      return refreshed;
    });
    outcome = result.status === "updated" ? "updated" : "current";
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Unit refresh failed");
    outcome = "failed";
  }

  refreshSite();
  redirect(`/admin?units=${outcome}`);
}

/**
 * Clears the cached public data. Admin saves already do this. It's for changes made
 * outside the site, such as `pnpm seed` or `pnpm units:sync` against live.
 */
export async function refreshSiteDataAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  await withDb((db) =>
    db.insert(schema.auditLog).values({
      who: ADMIN_ACTOR,
      action: "refresh_site_data",
      entity: "site",
      before: null,
      after: null,
    }),
  );
  refreshSite();
  redirect("/admin?cache=cleared");
}

/** Sets or changes the league code. Every phone has to enter the new one. */
export async function setLeagueCodeAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const code = formData.get("code");
  if (typeof code !== "string" || leagueCodeProblem(code)) redirect("/admin?code=invalid");
  await withDb((db) => saveLeagueCode(db, code, ADMIN_ACTOR, process.env.SESSION_SECRET));
  redirect("/admin?code=saved");
}

/**
 * Changes the admin password after checking the current one. Every other
 * device is signed out; this one gets a new session.
 */
export async function changePasswordAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const secret = process.env.SESSION_SECRET;
  const [current, next, confirm] = ["current", "next", "confirm"].map((field) => formData.get(field));
  if (!isUsableSecret(secret) || typeof current !== "string" || typeof next !== "string" || typeof confirm !== "string") {
    redirect("/admin?password=invalid");
  }
  const allowed = await withDb((db) => allowWithinLimit(db, purposeKey("password", "admin", secret), 5));
  if (!allowed) redirect("/admin?password=locked");
  let version: string;
  try {
    version = await withDb((db) => changeAdminPassword(db, { current, next, confirm }, ADMIN_ACTOR, process.env.ADMIN_PASSWORD));
  } catch (error) {
    if (!(error instanceof PasswordChangeError)) throw error;
    redirect(`/admin?password=${encodeURIComponent(error.message)}`);
  }
  refreshSessionVersion();
  (await cookies()).set(SESSION_COOKIE, createSessionToken(secret, version), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect("/admin?password=changed");
}

/** Empties a planned game's lists, players and battleplan, keeping its date. */
export async function clearPlannedListsAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const id = positiveId(formData.get("plannedId"));
  if (id === null) throw new Error("Invalid planned game");
  const back = formData.get("back") === "admin" ? "/admin" : `/aos/upcoming/${id}`;
  try {
    await withDb((db) => clearPlannedLists(db, id, ADMIN_ACTOR));
  } catch (error) {
    if (!(error instanceof PlannedError)) throw error;
    redirect(`${back}?cleared=failed`);
  }
  refreshSite();
  redirect(`${back}?cleared=1`);
}

/** Marks a game recorded from a planned game as checked by an admin. */
export async function markPlannedCheckedAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const gameId = positiveId(formData.get("gameId"));
  if (gameId === null) throw new Error("Invalid game");
  await withDb((db) => markPlannedGameChecked(db, gameId, ADMIN_ACTOR));
  revalidatePath("/aos/needs-attention");
  redirect("/aos/needs-attention");
}

/** Changes which points levels stats use by default. Only ever run by an admin. */
export async function setPointsDefaultAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const value = parsePointsSetting(formData.get("value"));
  if (!value) throw new Error("Invalid points setting");
  await withDb((db) => savePointsSetting(db, value, ADMIN_ACTOR));
  refreshSite();
  redirect("/admin?settings=saved");
}

/** Runs a unit change and returns to the units page with what happened. */
async function unitChange(work: () => Promise<string>): Promise<never> {
  let target: string;
  try {
    const done = await work();
    refreshSite();
    target = `/admin/units?done=${encodeURIComponent(done)}`;
  } catch (error) {
    if (!(error instanceof AdminInputError)) throw error;
    target = `/admin/units?error=${encodeURIComponent(error.messages.join(" "))}`;
  }
  redirect(target);
}

/** Confirms, moves or separates one written spelling of a unit. */
export async function unitNameAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const aliasId = positiveId(formData.get("aliasId"));
  const op = formData.get("op");
  if (aliasId === null) throw new Error("Invalid unit name update");
  await unitChange(async () => {
    if (op === "confirm") {
      await withDb((db) => confirmUnitAlias(db, aliasId, ADMIN_ACTOR));
      return "Name confirmed.";
    }
    if (op === "split") {
      await withDb((db) => splitUnitAlias(db, aliasId, ADMIN_ACTOR));
      return "Name made into its own unit.";
    }
    const unitId = positiveId(formData.get("unitId"));
    if (op !== "move" || unitId === null) throw new Error("Invalid unit name update");
    await withDb((db) => moveUnitAlias(db, aliasId, unitId, ADMIN_ACTOR));
    return "Name moved.";
  });
}

/** Renames a unit or merges it into another. */
export async function unitAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const unitId = positiveId(formData.get("unitId"));
  const op = formData.get("op");
  if (unitId === null) throw new Error("Invalid unit update");
  await unitChange(async () => {
    if (op === "rename") {
      const name = formData.get("name");
      if (typeof name !== "string") throw new Error("Invalid unit update");
      await withDb((db) => renameUnit(db, unitId, name, ADMIN_ACTOR));
      return "Unit renamed.";
    }
    const intoId = positiveId(formData.get("intoId"));
    if (op !== "merge" || intoId === null) throw new Error("Invalid unit update");
    await withDb((db) => mergeUnits(db, unitId, intoId, ADMIN_ACTOR));
    return "Units merged.";
  });
}

/** Saves hero flags for the units on the form. */
export async function unitHeroesAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const values = new Map<number, boolean | null>();
  for (const [key, value] of formData.entries()) {
    const match = /^hero-(\d{1,9})$/.exec(key);
    if (!match) continue;
    if (value !== "hero" && value !== "unit" && value !== "") throw new Error("Invalid hero flag");
    values.set(Number(match[1]), value === "" ? null : value === "hero");
  }
  await unitChange(async () => {
    const changed = await withDb((db) => setUnitHeroes(db, values, ADMIN_ACTOR));
    return `${changed} hero ${changed === 1 ? "flag" : "flags"} saved.`;
  });
}

export async function confirmAliasAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));

  const rawId = formData.get("aliasId");
  const target = formData.get("targetSourceId");
  if (typeof rawId !== "string" || !/^\d{1,9}$/.test(rawId) || typeof target !== "string" || !target) {
    throw new Error("Invalid alias update");
  }
  await withDb((db) => confirmAlias(db, Number(rawId), target, ADMIN_ACTOR));
  refreshSite();
  redirect("/admin");
}

export async function saveGameAction(
  csrf: string,
  rawInput: unknown,
  status: SaveStatus,
  gameId?: number,
): Promise<ActionResult> {
  await requireAdminAction(csrf);
  if (status !== "draft" && status !== "confirmed") return { ok: false, errors: ["Invalid status."] };
  if (gameId !== undefined && (!Number.isSafeInteger(gameId) || gameId < 1)) {
    return { ok: false, errors: ["Invalid game."] };
  }
  try {
    const input = parseGameInput(rawInput);
    const id = await withDb((db) => saveGame(db, { gameId, input, status, who: ADMIN_ACTOR }));
    refreshSite();
    return { ok: true, id };
  } catch (error) {
    if (error instanceof AdminInputError) return { ok: false, errors: error.messages };
    console.error(error instanceof Error ? error.message : "Game save failed");
    return { ok: false, errors: ["The game couldn't be saved. Your draft is still on this device."] };
  }
}

export async function saveListAction(
  csrf: string,
  listId: number,
  text: string,
  pointsOverride: boolean,
  tacticCardIds: number[],
): Promise<ActionResult> {
  await requireAdminAction(csrf);
  if (
    !Number.isSafeInteger(listId) ||
    typeof text !== "string" ||
    text.length > 20_000 ||
    !Array.isArray(tacticCardIds) ||
    tacticCardIds.length > 10 ||
    !tacticCardIds.every((id) => Number.isSafeInteger(id))
  ) {
    return { ok: false, errors: ["Invalid list."] };
  }
  try {
    await withDb((db) =>
      saveList(db, {
        listId,
        text,
        pointsOverride: pointsOverride === true,
        tacticCardIds,
        who: ADMIN_ACTOR,
      }),
    );
    refreshSite();
    return { ok: true, id: listId };
  } catch (error) {
    if (error instanceof AdminInputError) return { ok: false, errors: error.messages };
    console.error(error instanceof Error ? error.message : "List save failed");
    return { ok: false, errors: ["The list couldn't be saved."] };
  }
}

export async function setGameDeletedAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const gameId = positiveId(formData.get("gameId"));
  const deleted = formData.get("deleted");
  if (gameId === null || (deleted !== "true" && deleted !== "false")) {
    throw new Error("Invalid game update");
  }
  await withDb((db) =>
    setGameDeleted(db, { gameId, deleted: deleted === "true", who: ADMIN_ACTOR }),
  );
  refreshSite();
  redirect(deleted === "true" ? "/admin/games?status=deleted" : "/admin/games");
}

/** A short-lived token that lets the browser upload one image straight to Blob. */
export async function createScreenshotUpload(
  csrf: string,
  contentType: string,
  size: number,
): Promise<{ ok: true; token: string; pathname: string } | { ok: false; error: string }> {
  await requireAdminAction(csrf);
  const extension = SCREENSHOT_TYPES[contentType];
  if (!extension) return { ok: false, error: "Use a PNG, JPEG or WebP image." };
  if (!Number.isFinite(size) || size <= 0 || size > MAX_SCREENSHOT_BYTES) {
    return { ok: false, error: "Images must be under 10 MB." };
  }
  const readWrite = process.env.BLOB_READ_WRITE_TOKEN;
  if (!readWrite) {
    return { ok: false, error: "Screenshot storage isn't connected yet (BLOB_READ_WRITE_TOKEN)." };
  }
  const pathname = `screenshots/${randomUUID()}.${extension}`;
  const token = await generateClientTokenFromReadWriteToken({
    token: readWrite,
    pathname,
    allowedContentTypes: [contentType],
    maximumSizeInBytes: MAX_SCREENSHOT_BYTES,
    validUntil: Date.now() + 10 * 60 * 1000,
  });
  return { ok: true, token, pathname };
}
