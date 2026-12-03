import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/supabase/config";
import { safeRedirect } from "@/lib/auth/redirect";
import type { EmailOtpType } from "@supabase/supabase-js";
export async function GET(request: NextRequest) {
  const p = new URL(request.url).searchParams;
  const type = p.get("type");
  // Reset and invite links are checked only when the new password is sent, so opening one signs no one in
  // (and a mail scanner that opens it first can't spend it).
  const tokenHash = p.get("token_hash");
  if (tokenHash && (type === "recovery" || type === "invite")) {
    const to = new URL("/account/password", request.url);
    to.search = new URLSearchParams({ token_hash: tokenHash, type }).toString();
    return NextResponse.redirect(to);
  }
  if (isConfigured()) {
    const db = await createClient();
    let verified = false;
    if (
      p.get("token_hash") &&
      ["email", "signup"].includes(type || "")
    ) {
      const { error } = await db.auth.verifyOtp({
        token_hash: p.get("token_hash")!,
        type: type as EmailOtpType,
      });
      verified = !error;
    } else if (p.get("code")) {
      const { error } = await db.auth.exchangeCodeForSession(p.get("code")!);
      verified = !error;
    }
    if (verified) {
      await db.rpc("accept_staff_invitation");
      await db.rpc("log_sign_in"); // no-op for customers
      const next = safeRedirect(
        p.get("next") ||
          (type === "recovery" ? "/account/password?reset=1" : "/reservations"),
      );
      return NextResponse.redirect(new URL(next, request.url));
    }
  }
  return NextResponse.redirect(
    new URL("/login?notice=invalid-link", request.url),
  );
}
