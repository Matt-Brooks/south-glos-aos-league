"use server";

import { randomUUID } from "node:crypto";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withDb } from "@/db";
import * as schema from "@/db/schema";
import { addBattleplans, removeBattleplan } from "@/lib/admin/battleplans";
import { HANDBOOK_YEARS, parseGameInput, type SaveStatus } from "@/lib/admin/game-input";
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
  passwordMatches,
} from "@/lib/auth";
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

/** Every public page reads from the database, so refresh them all. */
const refreshSite = () => revalidatePath("/", "layout");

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
  if (!passwordMatches(password, process.env.ADMIN_PASSWORD)) {
    redirect("/admin?error=1");
  }
  await withDb((db) => clearLoginAttempts(db, key));

  const store = await cookies();
  store.set(SESSION_COOKIE, createSessionToken(secret), {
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
): Promise<ActionResult> {
  await requireAdminAction(csrf);
  if (!Number.isSafeInteger(listId) || typeof text !== "string" || text.length > 20_000) {
    return { ok: false, errors: ["Invalid list."] };
  }
  try {
    await withDb((db) =>
      saveList(db, { listId, text, pointsOverride: pointsOverride === true, who: ADMIN_ACTOR }),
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

export async function addBattleplansAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const year = formData.get("year");
  const text = formData.get("plans");
  if (
    typeof year !== "string" ||
    !HANDBOOK_YEARS.includes(year as (typeof HANDBOOK_YEARS)[number]) ||
    typeof text !== "string" ||
    text.length > 5000
  ) {
    redirect("/admin/battleplans?error=invalid");
  }
  let target: string;
  try {
    const { added, skipped } = await withDb((db) =>
      addBattleplans(db, { year, text, who: ADMIN_ACTOR }),
    );
    refreshSite();
    target = `/admin/battleplans?added=${added.length}&skipped=${skipped.length}`;
  } catch (error) {
    if (!(error instanceof AdminInputError)) throw error;
    target = "/admin/battleplans?error=invalid";
  }
  redirect(target);
}

export async function removeBattleplanAction(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));
  const id = positiveId(formData.get("id"));
  if (id === null) redirect("/admin/battleplans?error=invalid");
  let target = "/admin/battleplans";
  try {
    await withDb((db) => removeBattleplan(db, { id, who: ADMIN_ACTOR }));
    refreshSite();
  } catch (error) {
    if (!(error instanceof AdminInputError)) throw error;
    target = "/admin/battleplans?error=used";
  }
  redirect(target);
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
