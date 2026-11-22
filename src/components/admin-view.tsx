/** Marks a page that is showing details only admins can see. */
export function AdminView({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p
      data-testid="admin-view"
      className="inline-block rounded border border-foreground px-1.5 py-0.5 text-xs font-medium"
    >
      Admin view
    </p>
  );
}
