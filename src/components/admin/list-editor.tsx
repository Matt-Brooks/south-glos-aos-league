"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { saveListAction } from "@/app/admin/actions";
import { parseList } from "@/lib/list-parser";
import {
  cardProblems,
  matchPastedNames,
  type ReferenceOptions,
} from "@/lib/reference/resolve";
import { CardSelects } from "./card-selects";
import { ListPreview } from "./list-preview";

export function ListEditor({
  csrf,
  listId,
  initialText,
  handbookYear,
  initialCardIds,
  reference,
}: {
  csrf: string;
  listId: number;
  initialText: string;
  handbookYear: string | null;
  initialCardIds: number[];
  reference: ReferenceOptions;
}) {
  const router = useRouter();
  const [text, setText] = useState(initialText);
  const [cardIds, setCardIds] = useState(initialCardIds);
  const [override, setOverride] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const result = useMemo(() => parseList(text), [text]);
  const names = result.ok ? matchPastedNames(result.list, handbookYear, reference) : null;
  const allowNone = initialCardIds.length === 0 && result.ok && result.list.tactics.length === 0;
  const problems = cardProblems("This list", cardIds, handbookYear, reference, allowNone);
  const blocked =
    !result.ok || !result.list.faction || (!result.pointsMatch && !override) || problems.length > 0;

  const save = () =>
    start(async () => {
      setSaved(false);
      const outcome = await saveListAction(csrf, listId, text, override, cardIds);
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
      <ListPreview result={result} override={override} onOverride={setOverride} names={names} />
      <CardSelects
        label="List"
        cards={reference.cards.filter((card) => card.handbookYear === handbookYear)}
        value={cardIds}
        onChange={(ids) => {
          setCardIds(ids);
          setSaved(false);
        }}
      />
      {allowNone && cardIds.length === 0 && (
        <p className="text-xs text-foreground/70">This list has no recorded cards, so it can stay without them.</p>
      )}
      {problems.map((problem) => (
        <p key={problem} className="text-sm text-red-700 dark:text-red-400">{problem}</p>
      ))}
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
