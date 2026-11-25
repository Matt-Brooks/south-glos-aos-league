"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";

/** Toggles the points scope by moving to the matching URL, so the choice can be shared. */
export function PointsScopeCheckbox({
  checked,
  allHref,
  fullHref,
}: {
  checked: boolean;
  allHref: string;
  fullHref: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(checked);

  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        data-testid="points-scope-toggle"
        checked={shown}
        onChange={(event) => {
          const next = event.target.checked;
          startTransition(() => {
            setShown(next);
            router.push(next ? allHref : fullHref, { scroll: false });
          });
        }}
        className="size-4 accent-ember"
      />
      Include all points levels
      <span
        aria-hidden="true"
        className={`inline-block size-1.5 rounded-full bg-current ${
          pending ? "animate-pulse motion-reduce:animate-none" : "invisible"
        }`}
      />
      {pending && <span role="status" className="sr-only">Loading</span>}
    </label>
  );
}
