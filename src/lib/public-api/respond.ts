import { NextResponse } from "next/server";

/** Public, cacheable and readable from any site, as the API needs no sign-in. */
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
};

export function apiJson(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: HEADERS });
}

export const apiNotFound = () => apiJson({ error: "Not found" }, 404);

/** Runs a handler, answering 503 rather than an error page if the data can't be loaded. */
export async function apiRoute(handler: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await handler();
  } catch {
    console.error("Public API request failed");
    return NextResponse.json({ error: "Unavailable" }, { status: 503, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
  }
}
