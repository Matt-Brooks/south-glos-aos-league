import { NextResponse } from "next/server";
import { APP_ICON_SIZES, logoIconResponse } from "@/lib/design/logo-image";

export function generateStaticParams() {
  return APP_ICON_SIZES.map((size) => ({ size: String(size) }));
}
export const dynamicParams = false;

/** PNG app icons for the web app manifest (Android and desktop installs). */
export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!APP_ICON_SIZES.some((s) => s === size)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return logoIconResponse(size);
}
