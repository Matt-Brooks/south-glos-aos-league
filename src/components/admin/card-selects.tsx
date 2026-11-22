import type { ReferenceCard } from "@/lib/reference/resolve";

const field = "w-full rounded border border-black/20 bg-background px-2 py-2 text-base dark:border-white/25";

/** Two dropdowns of this handbook's cards. The other slot's card is disabled. */
export function CardSelects({
  label,
  cards,
  value,
  onChange,
}: {
  label: string;
  cards: ReferenceCard[];
  value: number[];
  onChange: (ids: number[]) => void;
}) {
  const setSlot = (slot: number, id: number | null) => {
    const next: (number | null)[] = [value[0] ?? null, value[1] ?? null];
    next[slot] = id;
    onChange(next.filter((item): item is number => item !== null));
  };
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {[0, 1].map((slot) => (
        <label key={slot} className="block text-sm">
          <span className="mb-1 block font-medium">{label} tactic card {slot + 1}</span>
          <select
            value={value[slot] ?? ""}
            onChange={(event) => setSlot(slot, event.target.value ? Number(event.target.value) : null)}
            className={field}
          >
            <option value="">Choose a card</option>
            {cards.map((card) => (
              <option key={card.id} value={card.id} disabled={value[1 - slot] === card.id}>
                {card.name}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
