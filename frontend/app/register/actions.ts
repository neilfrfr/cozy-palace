"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/supabase/config";
import { safeRedirect } from "@/lib/auth/redirect";
import {
  signupSchema,
  emailSchema,
  passwordSchema,
} from "@/lib/accounts/schema";
import { siteOrigin } from "@/lib/accounts/site-url";
import { readRole, requireIdentity } from "@/lib/auth/authorize";
import { authFailure, captchaToken } from "@/lib/auth/captcha";
import { isPwned, pwnedMessage } from "@/lib/accounts/pwned";
export type AccountState = { message: string; success: boolean };
const unavailable = {
  message: "Account services are not connected yet. Please try again later.",
  success: false,
};
export async function registerAction(
  _state: AccountState,
  form: FormData,
): Promise<AccountState> {
  const p = signupSchema.safeParse(
    Object.fromEntries(
      ["fullName", "email", "password", "confirmPassword"].map((k) => [
        k,
        form.get(k),
      ]),
    ),
  );
  if (!p.success)
    return {
      message:
        "Enter your name, a valid email, and matching passwords of 8–25 characters.",
      success: false,
    };
  const origin = siteOrigin();
  if (!isConfigured() || !origin) return unavailable;
  if (await isPwned(p.data.password))
    return { message: pwnedMessage, success: false };
  const db = await createClient();
  const next = safeRedirect(String(form.get("next") || ""));
  const { data, error } = await db.auth.signUp({
    email: p.data.email,
    password: p.data.password,
    options: {
      data: { full_name: p.data.fullName },
      emailRedirectTo:
        origin + "/auth/confirm?next=" + encodeURIComponent(next),
      captchaToken: captchaToken(form),
    },
  });
  // With email confirmation on, Supabase signals a taken email by returning a user with no identities.
  if (
    error?.code === "user_already_exists" ||
    error?.code === "email_exists" ||
    (!error && data.user?.identities?.length === 0)
  )
    return {
      message:
        "An account with this email already exists. Sign in instead, or use Forgot password if you can't remember it.",
      success: false,
    };
  if (error)
    return {
      message: authFailure(
        error,
        "We could not complete registration. Check your details or try again later.",
      ),
      success: false,
    };
  if (data.session) {
    await db.rpc("accept_staff_invitation");
    redirect(next);
  }
  return {
    message:
      "If registration is available for this email, a confirmation link has been sent. Check your inbox and spam folder before signing in.",
    success: true,
  };
}
export async function emailAction(
  _state: AccountState,
  form: FormData,
): Promise<AccountState> {
  const p = emailSchema.safeParse(form.get("email"));
  if (!p.success)
    return { message: "Enter a valid email address.", success: false };
  const origin = siteOrigin();
  if (!isConfigured() || !origin) return unavailable;
  const db = await createClient();
  const recovering = form.get("mode") === "recover";
  const redirectTo =
    origin +
    "/auth/confirm?next=" +
    encodeURIComponent(
      recovering ? "/account/password?reset=1" : "/reservations",
    );
  const token = captchaToken(form);
  const { error } = recovering
    ? await db.auth.resetPasswordForEmail(p.data, {
        redirectTo,
        captchaToken: token,
      })
    : await db.auth.resend({
        type: "signup",
        email: p.data,
        options: { emailRedirectTo: redirectTo, captchaToken: token },
      });
  // Other errors stay hidden so the form never reveals whether an account exists.
  if (error && (error.status === 429 || error.code === "captcha_failed"))
    return { message: authFailure(error), success: false };
  return {
    message:
      "If this account is eligible, an email link has been sent. Check your inbox and spam folder.",
    success: true,
  };
}
export async function passwordAction(
  _state: AccountState,
  form: FormData,
): Promise<AccountState> {
  const identity = await requireIdentity("/account/password");
  const p = passwordSchema.safeParse({
    password: form.get("password"),
    confirmPassword: form.get("confirmPassword"),
    currentPassword: form.get("currentPassword") || undefined,
  });
  if (!p.success)
    return {
      message: "Use matching passwords of 8–25 characters.",
      success: false,
    };
  if (await isPwned(p.data.password))
    return { message: pwnedMessage, success: false };
  const { error } = await identity.db.auth.updateUser({
    password: p.data.password,
    // Supabase checks it when "Require current password when updating" is on.
    current_password: p.data.currentPassword,
  });
  if (error)
    return {
      message:
        error.code === "current_password_required"
          ? "Enter your current password."
          : "We could not update your password. Check your current password, or request a fresh recovery link.",
      success: false,
    };
  if (form.get("reset") !== "1") return { message: "Your password has been updated.", success: true };
  // After a reset, sign in again with the new password; signing out also ends any other sessions.
  const staff = await readRole(identity.db, identity.userId).then((role) => role !== "customer", () => false);
  await identity.db.auth.signOut();
  redirect((staff ? "/staff/login" : "/login") + "?notice=password-updated");
}
