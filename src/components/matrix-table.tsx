import Link from "next/link";
import { SampleSize } from "@/components/sample-size";
import type { Matrix } from "@/lib/stats/matrix";

/** A row-versus-column record grid that scrolls sideways on small screens. */
export function MatrixTable({
  matrix,
  corner,
  rowHref,
  cellHref,
  verticalHeadings = false,
  testId,
}: {
  matrix: Matrix;
  corner: string;
  rowHref: (label: string) => string;
  cellHref?: (row: string, column: string) => string;
  verticalHeadings?: boolean;
  testId: string;
}) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${corner} record grid`} data-testid={testId}>
      <table className="text-sm">
        <thead>
          <tr className="border-b border-black/20 dark:border-white/25">
            <th scope="col" className="sticky left-0 z-10 bg-background p-2 text-left align-bottom text-xs font-semibold">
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
            <tr key={row} className="border-b border-black/10 dark:border-white/15">
              <th scope="row" className="sticky left-0 z-10 max-w-32 bg-background p-2 text-left text-xs font-medium break-words">
                <Link href={rowHref(row)} className="underline underline-offset-2">
                  {row}
                </Link>
              </th>
              {matrix.labels.map((column) => {
                const cell = matrix.cells[row][column];
                if (row === column) {
                  return (
                    <td key={column} className="bg-black/[.04] p-2 text-center text-xs text-foreground/70 dark:bg-white/[.07]">
                      {cell.n > 0 ? `${cell.n} mirror` : ""}
                    </td>
                  );
                }
                if (cell.n === 0) {
                  return (
                    <td key={column} className="p-2 text-center text-foreground/40">
                      <span aria-label="No games">–</span>
                    </td>
                  );
                }
                const record = `${cell.wins}-${cell.losses}-${cell.ties}`;
                return (
                  <td key={column} data-testid={`cell-${row}-${column}`} className="p-2 text-center whitespace-nowrap tabular-nums">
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
