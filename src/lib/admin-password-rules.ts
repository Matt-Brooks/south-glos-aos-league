/** Rules for a new admin password. Safe to use in the browser. */
export const ADMIN_PASSWORD_MIN = 12;
export const ADMIN_PASSWORD_MAX = 200;

export function newPasswordProblem(next: string, confirm: string): string | null {
  if (next.length < ADMIN_PASSWORD_MIN) return `Use at least ${ADMIN_PASSWORD_MIN} characters.`;
  if (next.length > ADMIN_PASSWORD_MAX) return `Use at most ${ADMIN_PASSWORD_MAX} characters.`;
  if (next !== confirm) return "The two new passwords don't match.";
  return null;
}
