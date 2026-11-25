/** site_settings rows that hold secrets. They're never exported or backed up. */
export const LEAGUE_CODE_HASH = "league_code_hash";
/** The league code itself, encrypted with SESSION_SECRET so /admin can show it. */
export const LEAGUE_CODE_SEALED = "league_code_sealed";
/** Set once an admin changes the password. It then replaces ADMIN_PASSWORD. */
export const ADMIN_PASSWORD_HASH = "admin_password_hash";

export const SECRET_SETTINGS: ReadonlySet<string> = new Set([LEAGUE_CODE_HASH, LEAGUE_CODE_SEALED, ADMIN_PASSWORD_HASH]);
