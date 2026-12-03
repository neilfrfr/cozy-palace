import { expect, test } from "vitest";
import { formatLabel, normalizeReference, referenceMatches, referenceSearch } from "@/lib/format";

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

test("referenceSearch: a full number is one booking, a short one every booking with that number", () => {
  const short = "reference.eq.T-70,reference.like.R-________-70";
  expect(referenceSearch("R-70")).toBe(short);
  expect(referenceSearch("070")).toBe(short);
  expect(referenceSearch("t70")).toBe(short);
  expect(referenceSearch("R-20261125-70")).toBe("reference.eq.R-20261125-70");
  expect(referenceSearch("r-2026-11-25-070")).toBe("reference.eq.R-20261125-70");
  expect(referenceSearch("1125-70")).toBe("reference.ilike.*1125-70*");
  expect(referenceSearch("20261125")).toBe("reference.ilike.*20261125*");
  expect(referenceSearch("a,b)*")).toBe("reference.ilike.*AB*");
});

test("referenceMatches follows the same rule for on-page filters", () => {
  expect(referenceMatches("R-20261125-7", "R-20261125-7")).toBe(true);
  expect(referenceMatches("R-20261125-70", "R-20261125-7")).toBe(false);
  expect(referenceMatches("R-20261125-7", "7")).toBe(true);
  expect(referenceMatches("R-20261201-7", "r-7")).toBe(true);
  expect(referenceMatches("R-20261125-17", "7")).toBe(false);
  expect(referenceMatches("T-7", "7")).toBe(true);
  expect(referenceMatches("R-20261125-7", "20261125")).toBe(true);
  expect(referenceMatches("R-20261125-7", "1125-7")).toBe(true);
  expect(referenceMatches(null, "7")).toBe(false);
});
