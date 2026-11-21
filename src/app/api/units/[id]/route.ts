import { NextResponse } from "next/server";
import { withDb } from "@/db";
import { fetchUnitCard } from "@/lib/unit-data/queries";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const card = await withDb((db) => fetchUnitCard(db, Number(id)));
    if (!card) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(card, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
}
