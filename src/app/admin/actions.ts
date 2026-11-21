"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  isUsableSecret,
  passwordMatches,
} from "@/lib/auth";

export async function login(formData: FormData): Promise<void> {
  const password = formData.get("password");
  const secret = process.env.SESSION_SECRET;
  if (
    typeof password !== "string" ||
    !isUsableSecret(secret) ||
    !passwordMatches(password, process.env.ADMIN_PASSWORD)
  ) {
    redirect("/admin?error=1");
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, createSessionToken(secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  redirect("/admin");
}

export async function logout(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/admin");
}
