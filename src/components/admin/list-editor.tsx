"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveListAction } from "@/app/admin/actions";
import { parseList } from "@/lib/list-parser";
import { ListPreview } from "./list-preview";

export function ListEditor({
  csrf,
  listId,
  initialText,
}: {
  csrf: string;
  listId: number;
  initialText: string;
}) {
  const router = useRouter();
  const [text, setText] = useState(initialText);
  const [override, setOverride] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const result = useMemo(() => parseList(text), [text]);
  const blocked = !result.ok || !result.list.faction || (!result.pointsMatch && !override);

  const save = () =>
    start(async () => {
      setSaved(false);
      const outcome = await saveListAction(csrf, listId, text, override);
      if (outcome.ok) {
        setErrors([]);
        setSaved(true);
        router.refresh();
      } else {
        setErrors(outcome.errors);
      }
    });

  return (
    <div className="space-y-3">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">List text</span>
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setSaved(false);
          }}
          rows={14}
          className="w-full rounded border border-black/20 bg-background px-2 py-1.5 font-mono text-base sm:text-sm dark:border-white/25"
        />
      </label>
      <ListPreview result={result} override={override} onOverride={setOverride} />
      {errors.map((error) => (
        <p key={error} role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ))}
      {saved && <p role="status" className="text-sm">List saved.</p>}
      <button
        type="button"
        onClick={save}
        disabled={blocked || pending}
        className="min-h-11 rounded bg-foreground px-4 text-sm font-medium text-background disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save list"}
      </button>
    </div>
  );
}
