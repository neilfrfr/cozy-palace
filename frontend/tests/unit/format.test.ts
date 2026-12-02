import { expect, test } from "vitest";
import { formatLabel, normalizeReference } from "@/lib/format";

test("formatLabel turns stored values into display labels", () => {
  expect(formatLabel("checked_in")).toBe("Checked in");
  expect(formatLabel("guest_booking_created")).toBe("Guest booking created");
  expect(formatLabel("staff")).toBe("Staff");
  expect(formatLabel("")).toBe("");
});

test("normalizeReference reads R-/T- bookings and numbered orders, and keeps old codes", () => {
  expect(normalizeReference("42")).toBe("42");
  expect(normalizeReference(" #0042 ")).toBe("42");
  expect(normalizeReference("0")).toBe("0");
  expect(normalizeReference("r42")).toBe("R-42");
  expect(normalizeReference(" #R-0042 ")).toBe("R-42");
  expect(normalizeReference("r-2026-12-03-0018")).toBe("R-20261203-18");
  expect(normalizeReference("R-20261203-18")).toBe("R-20261203-18");
  expect(normalizeReference(" 20261203-0018 ")).toBe("R-20261203-18");
  expect(normalizeReference("20261203")).toBe("20261203");
  expect(normalizeReference("t 7")).toBe("T-7");
  expect(normalizeReference("cp-819c8bcd0f05")).toBe("CP-819C8BCD0F05");
  expect(normalizeReference("OR-ABC")).toBe("OR-ABC");
  expect(normalizeReference("")).toBe("");
});
