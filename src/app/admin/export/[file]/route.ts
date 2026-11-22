import { NextResponse } from "next/server";
import { withDb } from "@/db";
import { exportAllJson, exportTableCsv, isExportTable } from "@/lib/admin/export";
import { isAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

const download = (body: string, type: string, filename: string) =>
  new NextResponse(body, {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const { file } = await params;
  if (file === "all.json") {
    const data = await withDb((db) => exportAllJson(db));
    return download(JSON.stringify(data, null, 2), "application/json", "aos-league-export.json");
  }
  const table = file.endsWith(".csv") ? file.slice(0, -4) : "";
  if (!isExportTable(table)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const csv = await withDb((db) => exportTableCsv(db, table));
  return download(csv, "text/csv", `aos-league-${table}.csv`);
}
