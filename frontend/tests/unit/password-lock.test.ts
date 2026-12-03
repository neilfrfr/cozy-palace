import { expect, test } from "vitest";
import { allowedWhileLocked, lockValue } from "@/lib/auth/password-lock";

test("the lock belongs to one link session and only allows the password page", () => {
  expect(lockValue({ sub: "u1", amr: [{ timestamp: 1700 }] })).toBe("u1.1700");
  expect(lockValue({ sub: "u1" })).toBeNull();
  expect(lockValue({ sub: "u1", amr: ["pwd"] })).toBeNull();
  expect(lockValue(null)).toBeNull();
  expect(allowedWhileLocked("/account/password")).toBe(true);
  expect(allowedWhileLocked("/auth/confirm")).toBe(true);
  expect(allowedWhileLocked("/reservations")).toBe(false);
  expect(allowedWhileLocked("/account/notifications")).toBe(false);
  expect(allowedWhileLocked("/")).toBe(false);
});
