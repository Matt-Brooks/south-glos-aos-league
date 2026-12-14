import { llmsTxt } from "@/lib/public-api/about";

export const dynamic = "force-dynamic";

/** A plain-text guide to the public API for AI assistants. */
export function GET(request: Request) {
  return new Response(llmsTxt(new URL(request.url).origin), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, s-maxage=3600",
    },
  });
}
