"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withDb } from "@/db";
import * as schema from "@/db/schema";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  isUsableSecret,
  passwordMatches,
} from "@/lib/auth";
import { isAdmin } from "@/lib/session";
import { confirmAlias } from "@/lib/unit-data/queries";
import { refreshUnitData } from "@/lib/unit-data/refresh";
import { getUnitDataSource } from "@/lib/unit-data/sources";

export async function login(formData: FormData): Promise<void> {
  const password = formData.get("password");
  const secret = process.env.SESSION_SECRET;
  if (
    typeof password !== "string" ||
    !isUsableSecret(secret) ||
    !passwordMatches(password, process.env.ADMIN_PASSWORD)
  ) {
    redirect("/admin?error=1");
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, createSessionToken(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect("/admin");
}

export async function logout(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/admin");
}

/** Runs only when an admin presses the button. It is never scheduled. */
export async function refreshUnitsAction(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");

  let outcome: "updated" | "current" | "failed";
  try {
    const result = await withDb(async (db) => {
      const refreshed = await refreshUnitData(db, getUnitDataSource());
      await db.insert(schema.auditLog).values({
        who: "admin",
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

  revalidatePath("/", "layout");
  redirect(`/admin?units=${outcome}`);
}

export async function confirmAliasAction(formData: FormData): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");

  const rawId = formData.get("aliasId");
  const target = formData.get("targetSourceId");
  if (typeof rawId !== "string" || !/^\d{1,9}$/.test(rawId) || typeof target !== "string" || !target) {
    throw new Error("Invalid alias update");
  }
  await withDb((db) => confirmAlias(db, Number(rawId), target, "admin"));
  revalidatePath("/", "layout");
  redirect("/admin");
}
