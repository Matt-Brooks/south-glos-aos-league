import Link from "next/link";
import { SampleSize } from "@/components/sample-size";
import type { Matrix } from "@/lib/stats/matrix";

/** Tints a cell towards win or loss. Light enough to keep text at AA contrast. */
function cellTint(wins: number, losses: number) {
  const decided = wins + losses;
  if (decided === 0) return undefined;
  const lead = (wins - losses) / decided;
  const colour = lead >= 0 ? "var(--color-win)" : "var(--color-loss)";
  return { background: `color-mix(in srgb, ${colour} ${Math.round(Math.abs(lead) * 16)}%, var(--color-surface))` };
}

/** A row-versus-column record grid that scrolls sideways on small screens. */
export function MatrixTable({
  matrix,
  corner,
  rowHref,
  cellHref,
  verticalHeadings = false,
  rowAccent,
  testId,
}: {
  matrix: Matrix;
  corner: string;
  rowHref: (label: string) => string;
  cellHref?: (row: string, column: string) => string;
  verticalHeadings?: boolean;
  /** A colour for the marker beside each row's name, such as its faction. */
  rowAccent?: (label: string) => string;
  testId: string;
}) {
  return (
    <div className="plate w-fit max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label={`${corner} record grid`} data-testid={testId}>
      <table className="text-sm">
        <thead>
          <tr className="border-b border-line-strong">
            <th scope="col" className="sticky left-0 z-10 bg-surface p-2 text-left align-bottom text-xs font-semibold">
              {corner}
            </th>
            {matrix.labels.map((label) => (
              <th key={label} scope="col" className="p-2 text-center align-bottom text-xs font-semibold">
                <span className={verticalHeadings ? "inline-block max-h-40 [writing-mode:vertical-rl]" : ""}>
                  {label}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.labels.map((row) => (
            <tr key={row} className="border-b border-line">
              <th scope="row" className="sticky left-0 z-10 max-w-32 bg-surface p-2 text-left text-xs font-medium break-words">
                {rowAccent && <span aria-hidden="true" className="mr-1.5 inline-block size-2 rotate-45 rounded-[1px] align-middle" style={{ background: rowAccent(row) }} />}
                <Link href={rowHref(row)} className="underline underline-offset-2">
                  {row}
                </Link>
              </th>
              {matrix.labels.map((column) => {
                const cell = matrix.cells[row][column];
                if (row === column) {
                  return (
                    <td key={column} className="bg-raised p-2 text-center text-xs text-muted">
                      {cell.n > 0 ? `${cell.n} mirror` : ""}
                    </td>
                  );
                }
                if (cell.n === 0) {
                  return (
                    <td key={column} className="p-2 text-center text-muted">
                      <span aria-label="No games">–</span>
                    </td>
                  );
                }
                const record = `${cell.wins}-${cell.losses}-${cell.ties}`;
                return (
                  <td key={column} data-testid={`cell-${row}-${column}`} className="p-2 text-center whitespace-nowrap tabular-nums" style={cellTint(cell.wins, cell.losses)}>
                    {cellHref ? (
                      <Link
                        href={cellHref(row, column)}
                        aria-label={`${row} v ${column}: ${record}. View games`}
                        className="font-medium underline underline-offset-2"
                      >
                        {record}
                      </Link>
                    ) : (
                      <span className="font-medium">{record}</span>
                    )}
                    <span className="block">
                      <SampleSize n={cell.n} compact />
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
