"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { withDb } from "@/db";
import { setListRulesSource } from "@/lib/rules-override";
import { isAdmin } from "@/lib/session";

const positiveId = (value: FormDataEntryValue | null) => {
  const text = typeof value === "string" ? value : "";
  return /^\d{1,9}$/.test(text) ? Number(text) : null;
};

export async function overrideRulesSource(formData: FormData): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");

  const gameId = positiveId(formData.get("gameId"));
  const playerId = positiveId(formData.get("playerId"));
  const rulesSource = formData.get("rulesSource");
  if (
    gameId === null ||
    playerId === null ||
    (rulesSource !== "index" && rulesSource !== "battletome")
  ) {
    throw new Error("Invalid rules source update");
  }

  await withDb((db) =>
    setListRulesSource(db, { gameId, playerId, rulesSource, who: "admin" }),
  );

  revalidatePath("/games");
  revalidatePath(`/games/${gameId}`);
  revalidatePath("/insights");
}
