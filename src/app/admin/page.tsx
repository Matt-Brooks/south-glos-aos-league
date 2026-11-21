import type { Metadata } from "next";
import Link from "next/link";
import { isAdmin } from "@/lib/session";
import { login, logout } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false },
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const admin = await isAdmin();

  return (
    <main className="mx-auto max-w-sm space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Admin</h1>
      {admin ? (
        <>
          <p className="text-sm">
            You are signed in. Open a game from the{" "}
            <Link href="/games" className="underline underline-offset-2">
              games browser
            </Link>{" "}
            to set the rules source on a list.
          </p>
          <form action={logout}>
            <button
              type="submit"
              className="rounded border border-black/20 px-3 py-1.5 text-sm dark:border-white/25"
            >
              Sign out
            </button>
          </form>
        </>
      ) : (
        <form action={login} className="space-y-3">
          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              That password didn&apos;t work.
            </p>
          )}
          <label className="block text-sm">
            <span className="mb-1 block">Password</span>
            <input
              type="password"
              name="password"
              required
              autoComplete="current-password"
              className="w-full rounded border border-black/20 bg-background px-2 py-1.5 dark:border-white/25"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-foreground px-3 py-1.5 text-sm font-medium text-background"
          >
            Sign in
          </button>
        </form>
      )}
    </main>
  );
}
