import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isConfigured, config as authConfig } from "@/lib/supabase/config";
import { PASSWORD_LOCK, allowedWhileLocked, lockValue } from "@/lib/auth/password-lock";
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!isConfigured()) return response;
  const { url, key } = authConfig();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (values, headers) => {
        values.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        values.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        if (headers)
          Object.entries(headers).forEach(([name, value]) =>
            response.headers.set(name, value),
          );
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const lock = request.cookies.get(PASSWORD_LOCK)?.value;
  if (lock && lock !== lockValue(data?.claims)) response.cookies.delete(PASSWORD_LOCK);
  else if (lock && !allowedWhileLocked(request.nextUrl.pathname)) {
    // Keep any refreshed session cookies on the redirect.
    const cookies = response.cookies.getAll();
    response = NextResponse.redirect(new URL("/account/password?reset=1", request.url));
    cookies.forEach((c) => response.cookies.set(c));
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)",
  ],
};
