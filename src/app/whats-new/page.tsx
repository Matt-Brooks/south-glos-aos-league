import type { Metadata } from "next";
import Link from "next/link";
import { formatDate } from "@/lib/format";
import { RELEASES } from "@/lib/whats-new";

export const metadata: Metadata = { title: "What's new" };

export default function WhatsNewPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">
      <h1 className="page-title">What&apos;s new</h1>
      {RELEASES.length === 0 ? (
        <p className="text-sm text-muted">No updates yet.</p>
      ) : (
        <ol className="space-y-4" data-testid="releases">
          {RELEASES.map((release) => (
            <li key={release.id} className="plate space-y-3 p-card">
              <div>
                <h2 className="font-display text-heading font-semibold tracking-wide uppercase">{release.title}</h2>
                <p className="text-xs text-muted">{formatDate(release.id.slice(0, 10))}</p>
              </div>
              <ul className="space-y-2">
                {release.items.map((item) => (
                  <li key={item.title} className="text-sm">
                    <span className="font-semibold">{item.title}: </span>
                    <span>{item.text}</span>
                    {item.href && (
                      <>
                        {" "}
                        <Link href={item.href} className="underline underline-offset-2">
                          Take a look
                        </Link>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
