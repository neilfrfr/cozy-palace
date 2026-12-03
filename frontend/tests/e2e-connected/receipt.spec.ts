import { test, expect } from "@playwright/test";
const adminEmail = process.env.TEST_ADMIN_EMAIL,
  adminPassword = process.env.TEST_ADMIN_PASSWORD,
  customerEmail = process.env.TEST_CUSTOMER_EMAIL,
  customerPassword = process.env.TEST_CUSTOMER_PASSWORD;

test("a desk payment gets a printable receipt that only staff and the booking's guest can open", async ({
  browser,
}) => {
  test.skip(
    !adminEmail || !adminPassword,
    "Requires a disposable administrator.",
  );
  const staff = await (await browser.newContext()).newPage();
  await staff.goto("/staff/login");
  await staff.getByLabel("Email address").fill(adminEmail!);
  await staff.getByLabel("Password", { exact: true }).fill(adminPassword!);
  await staff.getByRole("button", { name: "Log in", exact: true }).click();
  await staff.waitForURL((u) => !u.pathname.endsWith("/login"));

  // One night on a date no other run picks: earlier runs' paid bookings stay in the database.
  const day = new Date(
    Date.UTC(2031, 0, 1) + (Math.floor(Date.now() / 1000) % 10000) * 86400000,
  );
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const checkIn = iso(day),
    checkOut = iso(new Date(day.getTime() + 86400000));
  const guestName = `Receipt guest ${Date.now()}`;
  await staff.goto("/staff/reservations/new");
  await staff.getByLabel("Guest full name", { exact: true }).fill(guestName);
  await staff
    .getByLabel("Guest email", { exact: true })
    .fill("receipt@example.test");
  await staff.getByRole("textbox", { name: "Guest phone" }).fill("9171234567");
  await staff.getByLabel("Check-in", { exact: true }).fill(checkIn);
  await staff.getByLabel("Check-out", { exact: true }).fill(checkOut);
  await staff.getByLabel("Guests", { exact: true }).fill("2");
  await staff
    .getByRole("button", { name: "Review booking", exact: true })
    .click();
  await staff
    .getByRole("button", { name: "Confirm guest booking", exact: true })
    .click();
  await expect(staff).toHaveURL(/\/staff\/reservations\/[0-9a-f-]+$/);
  const reference = await staff.getByRole("heading", { level: 1 }).innerText();

  await staff.getByLabel("Amount").fill("500");
  await staff
    .getByLabel("Payment Reference (optional)")
    .last()
    .fill("OR-TEST-1");
  await staff
    .getByRole("button", { name: "Record payment", exact: true })
    .click();
  await staff
    .getByRole("alertdialog")
    .getByRole("button", { name: "Record payment", exact: true })
    .click();
  await staff.getByRole("link", { name: /^Receipt: ₱500\.00/ }).click();

  await expect(staff).toHaveURL(/\/receipts\/[0-9a-f-]+$/);
  const receiptUrl = staff.url();
  const sheet = staff.locator(".receipt-sheet");
  await expect(
    sheet.getByRole("heading", { name: "Acknowledgement receipt" }),
  ).toBeVisible();
  await expect(sheet.locator(".receipt-number")).toHaveText(
    /^RC-\d{8}-[0-9A-F]{6}$/,
  );
  for (const [label, value] of [
    ["Booking number", reference],
    ["Guest", guestName],
    ["Payment method", "Cash at the front desk"],
    ["Payment reference", "OR-TEST-1"],
    ["Amount paid", "₱500.00"],
    ["Paid to date", "₱500.00"],
  ])
    await expect(
      sheet
        .locator("div", { has: staff.getByText(label, { exact: true }) })
        .locator("dd"),
    ).toHaveText(value);
  await expect(
    staff.getByRole("button", { name: "Print or save as PDF" }),
  ).toBeVisible();

  // The ledger links to the same receipt.
  await staff.goto("/staff/payments?q=" + encodeURIComponent(reference));
  await expect(
    staff.getByRole("link", { name: `Receipt for ${reference}` }),
  ).toHaveAttribute("href", new URL(receiptUrl).pathname);

  if (customerEmail && customerPassword) {
    const customer = await (await browser.newContext()).newPage();
    await customer.goto("/login");
    await customer.getByLabel("Email address").fill(customerEmail);
    await customer
      .getByLabel("Password", { exact: true })
      .fill(customerPassword);
    await customer.getByLabel("I agree to the Terms and Conditions").check();
    await customer.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(customer).toHaveURL(/^https?:\/\/[^/]+\/$/);
    // Someone else's booking: RLS hides the payment, so the page is not found.
    await customer.goto(receiptUrl);
    await expect(
      customer.getByRole("heading", { name: "We couldn’t find that page." }),
    ).toBeVisible();
    await expect(customer.getByText(guestName)).toHaveCount(0);
  }
});
