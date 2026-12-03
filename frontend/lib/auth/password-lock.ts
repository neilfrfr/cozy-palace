/**
 * A reset or invite link signs the person in. Until they choose a password, that session may only open the
 * password page: the cookie holds the user and the moment the link signed them in, so it stops matching
 * (and is dropped) after they sign out or sign in again.
 */
export const PASSWORD_LOCK = "cp_set_password";
type Claims = { sub?: string; amr?: (string | { timestamp?: number })[] } | null | undefined;
export function lockValue(claims: Claims) {
  const first = claims?.amr?.[0];
  const at = typeof first === "object" ? first.timestamp : undefined;
  return claims?.sub && at ? `${claims.sub}.${at}` : null;
}
export const allowedWhileLocked = (path: string) => path === "/account/password" || path.startsWith("/auth/");
