"use client";

import { useFormStatus } from "react-dom";

export function RefreshButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded bg-ember px-3 py-1.5 text-sm font-medium text-on-ember disabled:opacity-60"
    >
      {pending ? "Refreshing…" : "Refresh unit data"}
    </button>
  );
}
