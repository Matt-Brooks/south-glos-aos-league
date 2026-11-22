"use client";

import { useLinkStatus } from "next/link";

/** Place inside a Link. Shows that its page is loading. */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return (
    <>
      <span
        aria-hidden="true"
        data-testid={pending ? "link-pending" : undefined}
        className={`ml-1 inline-block size-1.5 rounded-full bg-current align-middle ${
          pending ? "animate-pulse motion-reduce:animate-none" : "invisible"
        }`}
      />
      {pending && <span role="status" className="sr-only">Loading</span>}
    </>
  );
}
