import { beforeEach, it, expect, vi } from "vitest";
const db = vi.hoisted(() => ({
  auth: {
    signUp: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    resend: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
    verifyOtp: vi.fn(),
  },
  rpc: vi.fn(),
}));
const role = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/authorize", () => ({
  requireIdentity: async () => ({ db, userId: "u1" }),
  readRole: role,
}));
vi.mock("server-only", () => ({}));
const pwned = vi.hoisted(() => vi.fn());
vi.mock("@/lib/accounts/pwned", () => ({
  isPwned: pwned,
  pwnedMessage: "breached",
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("@/lib/supabase/config", () => ({ isConfigured: () => true }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error("REDIRECT:" + url);
  },
}));
import {
  registerAction,
  emailAction,
  passwordAction,
} from "@/app/register/actions";
import { siteOrigin } from "@/lib/accounts/site-url";
const initial = { message: "", success: false };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SITE_URL", "https://cozy.example");
  db.auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
  db.auth.resetPasswordForEmail.mockResolvedValue({ error: null });
  db.auth.resend.mockResolvedValue({ error: null });
  pwned.mockResolvedValue(false);
});
it("signup sends only validated customer metadata and a same-site callback", async () => {
  const f = new FormData();
  for (const [k, v] of Object.entries({
    fullName: "Guest",
    email: " GUEST@example.test ",
    password: "A-long-password-123",
    confirmPassword: "A-long-password-123",
    role: "admin",
    next: "https://evil.test",
  }))
    f.set(k, v);
  const state = await registerAction(initial, f);
  expect(state.success).toBe(true);
  const input = db.auth.signUp.mock.calls[0][0];
  expect(input.options.data).toEqual({ full_name: "Guest" });
  expect(input.email).toBe("guest@example.test");
  expect(input.options.emailRedirectTo).toBe(
    "https://cozy.example/auth/confirm?next=%2Freservations",
  );
  expect(db.rpc).not.toHaveBeenCalled();
});
it("signup tells the guest when the email is already registered", async () => {
  const f = new FormData();
  for (const [k, v] of Object.entries({
    fullName: "Guest",
    email: "guest@example.test",
    password: "A-long-password-123",
    confirmPassword: "A-long-password-123",
  }))
    f.set(k, v);
  // Confirmation on: placeholder user with no identities.
  db.auth.signUp.mockResolvedValueOnce({
    data: { user: { identities: [] }, session: null },
    error: null,
  });
  const taken = await registerAction(initial, f);
  expect(taken.success).toBe(false);
  expect(taken.message).toMatch(/already exists/);
  // Confirmation off: explicit error code.
  db.auth.signUp.mockResolvedValueOnce({
    data: { user: null, session: null },
    error: { code: "user_already_exists" },
  });
  expect((await registerAction(initial, f)).message).toMatch(/already exists/);
  // A fresh user still succeeds.
  db.auth.signUp.mockResolvedValueOnce({
    data: { user: { identities: [{}] }, session: null },
    error: null,
  });
  expect((await registerAction(initial, f)).success).toBe(true);
});
it("recovery uses the configured origin and the password page", async () => {
  const f = new FormData();
  f.set("email", "guest@example.test");
  f.set("mode", "recover");
  await emailAction(initial, f);
  expect(db.auth.resetPasswordForEmail).toHaveBeenCalledWith(
    "guest@example.test",
    {
      redirectTo:
        "https://cozy.example/auth/confirm?next=%2Faccount%2Fpassword%3Freset%3D1",
    },
  );
});
it("invalid form input never reaches authentication", async () => {
  const state = await registerAction(initial, new FormData());
  expect(state.success).toBe(false);
  expect(db.auth.signUp).not.toHaveBeenCalled();
});
it("rejects unsafe email-link origins", () => {
  vi.stubEnv("SITE_URL", "https://user:password@evil.test");
  expect(siteOrigin()).toBeNull();
  vi.stubEnv("SITE_URL", "http://public.example");
  expect(siteOrigin()).toBeNull();
});
it("password change sends the current password and explains when it is missing", async () => {
  const f = new FormData();
  f.set("password", "A-new-password-123");
  f.set("confirmPassword", "A-new-password-123");
  f.set("currentPassword", "");
  db.auth.updateUser.mockResolvedValueOnce({
    error: { code: "current_password_required" },
  });
  expect(await passwordAction(initial, f)).toEqual({
    message: "Enter your current password.",
    success: false,
  });
  expect(db.auth.updateUser).toHaveBeenLastCalledWith({
    password: "A-new-password-123",
    current_password: undefined,
  });
  f.set("currentPassword", "Old-password-1");
  db.auth.updateUser.mockResolvedValueOnce({ error: null });
  expect((await passwordAction(initial, f)).success).toBe(true);
  expect(db.auth.updateUser).toHaveBeenLastCalledWith({
    password: "A-new-password-123",
    current_password: "Old-password-1",
  });
});

it("after a reset link, signs out and sends guests and staff to their own login", async () => {
  const f = new FormData();
  f.set("password", "A-new-password-123");
  f.set("confirmPassword", "A-new-password-123");
  f.set("reset", "1");
  db.auth.updateUser.mockResolvedValue({ error: null });
  role.mockResolvedValueOnce("customer");
  await expect(passwordAction(initial, f)).rejects.toThrow("REDIRECT:/login?notice=password-updated");
  expect(db.auth.signOut).toHaveBeenCalledTimes(1);
  role.mockResolvedValueOnce("staff");
  await expect(passwordAction(initial, f)).rejects.toThrow("REDIRECT:/staff/login?notice=password-updated");
  // A failed update keeps the guest on the form.
  db.auth.updateUser.mockResolvedValueOnce({ error: { code: "weak_password" } });
  expect((await passwordAction(initial, f)).success).toBe(false);
  expect(db.auth.signOut).toHaveBeenCalledTimes(2);
});

it("a reset or invite link signs in only when the new password is sent, then signs out", async () => {
  const f = new FormData();
  f.set("password", "A-new-password-123");
  f.set("confirmPassword", "A-new-password-123");
  f.set("token_hash", "hash-1");
  f.set("type", "recovery");
  db.auth.verifyOtp.mockResolvedValue({ data: { user: { id: "u9" } }, error: null });
  db.auth.updateUser.mockResolvedValue({ error: null });
  role.mockResolvedValue("customer");
  await expect(passwordAction(initial, f)).rejects.toThrow("REDIRECT:/login?notice=password-updated");
  expect(db.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: "hash-1", type: "recovery" });
  expect(role).toHaveBeenCalledWith(db, "u9");
  expect(db.auth.signOut).toHaveBeenCalledTimes(1);
  expect(db.rpc).not.toHaveBeenCalled();
  // An invite also switches on staff access.
  f.set("type", "invite");
  role.mockResolvedValue("staff");
  await expect(passwordAction(initial, f)).rejects.toThrow("REDIRECT:/staff/login?notice=password-updated");
  expect(db.rpc).toHaveBeenCalledWith("accept_staff_invitation");
});

it("a link is not spent by a typo, and a spent or failed link explains what to do", async () => {
  const f = new FormData();
  f.set("password", "A-new-password-123");
  f.set("confirmPassword", "A-different-password");
  f.set("token_hash", "hash-1");
  f.set("type", "recovery");
  expect((await passwordAction(initial, f)).success).toBe(false);
  expect(db.auth.verifyOtp).not.toHaveBeenCalled();
  f.set("confirmPassword", "A-new-password-123");
  db.auth.verifyOtp.mockResolvedValueOnce({ data: { user: null }, error: { code: "otp_expired" } });
  expect((await passwordAction(initial, f)).message).toMatch(/expired or was already used/);
  expect(db.auth.updateUser).not.toHaveBeenCalled();
  // The link checked out but the password was refused: its session is ended, not left behind.
  db.auth.verifyOtp.mockResolvedValueOnce({ data: { user: { id: "u9" } }, error: null });
  db.auth.updateUser.mockResolvedValueOnce({ error: { code: "same_password" } });
  const r = await passwordAction(initial, f);
  expect(r.message).toMatch(/different from your old one.*request a new one/);
  expect(db.auth.signOut).toHaveBeenCalledTimes(1);
});

it("refuses a breached password on sign-up and password change", async () => {
  pwned.mockResolvedValue(true);
  const f = new FormData();
  for (const [k, v] of Object.entries({
    fullName: "Guest",
    email: "guest@example.test",
    password: "password123",
    confirmPassword: "password123",
  }))
    f.set(k, v);
  expect(await registerAction(initial, f)).toEqual({
    message: "breached",
    success: false,
  });
  expect(db.auth.signUp).not.toHaveBeenCalled();
  expect(await passwordAction(initial, f)).toEqual({
    message: "breached",
    success: false,
  });
  expect(db.auth.updateUser).not.toHaveBeenCalled();
});
