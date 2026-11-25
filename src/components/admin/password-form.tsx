"use client";

import { useState } from "react";
import { changePasswordAction } from "@/app/admin/actions";
import { ADMIN_PASSWORD_MIN } from "@/lib/admin-password-rules";
import { CsrfField } from "./admin-nav";

const field = "w-full rounded-control border border-line-strong bg-surface px-2 py-1.5";

/**
 * Changes the admin password: the current one, then the new one twice. The
 * button only works once both match, and asks for confirmation first.
 */
export function PasswordForm({ csrf }: { csrf: string }) {
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const tooShort = next.length > 0 && next.length < ADMIN_PASSWORD_MIN;
  const mismatch = confirm.length > 0 && next !== confirm;
  const ready = next.length >= ADMIN_PASSWORD_MIN && next === confirm;
  return (
    <form
      action={changePasswordAction}
      className="space-y-2"
      data-testid="password-form"
      onSubmit={(event) => {
        if (!ready || !window.confirm("Change the admin password? Every other device will be signed out.")) {
          event.preventDefault();
        }
      }}
    >
      <CsrfField token={csrf} />
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Current password</span>
        <input type="password" name="current" required autoComplete="current-password" className={field} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">New password</span>
        <input
          type="password"
          name="next"
          required
          minLength={ADMIN_PASSWORD_MIN}
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          className={field}
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">New password again</span>
        <input
          type="password"
          name="confirm"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          className={field}
        />
      </label>
      {tooShort && <p className="text-xs text-muted">Use at least {ADMIN_PASSWORD_MIN} characters.</p>}
      {mismatch && (
        <p role="alert" className="text-xs text-loss" data-testid="password-mismatch">
          The two new passwords don&apos;t match.
        </p>
      )}
      <button type="submit" disabled={!ready} className="rounded-control border border-line-strong px-3 py-1.5 text-sm disabled:opacity-50">
        Change password
      </button>
    </form>
  );
}
