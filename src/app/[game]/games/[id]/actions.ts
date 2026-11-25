"use server";

import { revalidatePath } from "next/cache";
import { withDb } from "@/db";
import { ADMIN_ACTOR, requireAdminAction } from "@/lib/admin/guard";
import { refreshPublicData } from "@/lib/public-data";
import { setListRulesSource } from "@/lib/rules-override";

const positiveId = (value: FormDataEntryValue | null) => {
  const text = typeof value === "string" ? value : "";
  return /^\d{1,9}$/.test(text) ? Number(text) : null;
};

export async function overrideRulesSource(formData: FormData): Promise<void> {
  await requireAdminAction(formData.get("csrf"));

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
    setListRulesSource(db, { gameId, playerId, rulesSource, who: ADMIN_ACTOR }),
  );

  refreshPublicData();
  revalidatePath("/", "layout");
}
