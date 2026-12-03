import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { beforeAll, afterAll, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { pgliteMigrations } from "./migrations";
let db: PGlite;
const customer = "f0000000-0000-4000-8000-000000000001";
const room = "10000000-0000-4000-8000-000000000001";
let n = 0;
const key = () => `f1000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const day = (d: number) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
async function as(role: string, user: string | null, sql: string, args: unknown[] = []) {
  await db.exec(`set role ${role}`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ""]);
  try {
    return await db.query(sql, args);
  } finally {
    await db.exec("reset role");
  }
}
type Found = {
  reference: string;
  status: string;
  stay: { room: string; check_in: string };
  history: { action: string }[];
} | null;
const find = async (first: string, last: string, reference: string, ip = "198.51.100.1") =>
  (
    (await as("service_role", null, "select find_guest_booking($1,$2,$3,$4) as f", [first, last, reference, ip]))
      .rows[0] as { f: Found }
  ).f;
let reference: string;
beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(
    `create role anon nologin;create role service_role nologin;create role authenticated nologin;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`,
  );
  for (const f of pgliteMigrations())
    await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  await db.query("insert into auth.users(id,email) values ($1,'member@example.test')", [customer]);
  const { b } = (
    await as(
      "service_role",
      null,
      "select book_as_guest($1,$2::date,$3::date,2,'Juan  Santos Dela Cruz','juan@example.test','+639171234567',$4,'203.0.113.5') as b",
      [room, day(50), day(52), key()],
    )
  ).rows[0] as { b: { reference: string } };
  reference = b.reference;
}, 60000);
afterAll(async () => {
  await db?.close();
});
it("finds a guest booking only when first name, last name and reference all match", async () => {
  const found = await find(" juan ", "dela cruz", reference.toLowerCase());
  expect(found).toMatchObject({ reference, status: "pending", stay: { check_in: day(50) } });
  expect(found!.stay.room).toMatch(/Room/);
  expect(found!.history.length).toBeGreaterThan(0);
  expect(JSON.stringify(found)).not.toMatch(/juan@example|\+63917/);
  expect(await find("Juan", "Santos Dela Cruz", reference)).not.toBeNull();
  expect(await find("Juan", "Cruz", reference)).not.toBeNull();
  expect(await find("Pedro", "Dela Cruz", reference)).toBeNull();
  expect(await find("Juan", "Reyes", reference)).toBeNull();
  expect(await find("Ju", "Cruz", reference)).toBeNull();
  expect(await find("Juan", "Dela Cruz", "CP-000000000000")).toBeNull();
});
it("never finds account holders' bookings, and only the server may call it", async () => {
  const { r } = (
    await as("authenticated", customer, "select create_reservation($1,$2::date,$3::date,2,$4) as r", [
      room,
      day(80),
      day(81),
      key(),
    ])
  ).rows[0] as { r: { reference: string } };
  expect(await find("Guest", "Guest", r.reference)).toBeNull();
  await expect(
    as("authenticated", customer, "select find_guest_booking('Juan','Dela Cruz',$1,'1.1.1.1')", [reference]),
  ).rejects.toThrow();
  await expect(as("anon", null, "select find_guest_booking('Juan','Dela Cruz',$1,'1.1.1.1')", [reference])).rejects.toThrow();
});
it("limits each IP address to 10 lookups an hour", async () => {
  for (let i = 0; i < 10; i++) await find("Juan", "Wrong", reference, "192.0.2.77");
  await expect(find("Juan", "Dela Cruz", reference, "192.0.2.77")).rejects.toThrow("RATE_LIMITED");
  expect(await find("Juan", "Dela Cruz", reference, "192.0.2.78")).not.toBeNull();
  await expect(find("", "Dela Cruz", reference)).rejects.toThrow("INVALID_INPUT");
});
it("room bookings read R-YYYYMMDD-N, found by the full number, an older R-N, or the bare number", async () => {
  const manilaDay = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10).replaceAll("-", "");
  const m = /^R-(\d{8})-(\d+)$/.exec(reference)!;
  expect(m?.[1]).toBe(manilaDay);
  const ip = (i: number) => `198.51.100.${100 + i}`;
  for (const [i, typed] of [reference, `R-${m[2]}`, m[2], `0${m[2]}`, `${m[1]}-${m[2]}`, `R-${m[1]}-00${m[2]}`].entries())
    expect((await find("Juan", "Dela Cruz", typed, ip(i)))?.reference).toBe(reference);
  expect(await find("Juan", "Dela Cruz", `R-20200101-${m[2]}`, ip(7))).toBeNull();
  expect(await find("Juan", "Dela Cruz", "0", ip(8))).toBeNull();
});
it("room numbers restart each day; a number without its date must match exactly one booking", async () => {
  const guestBooking = async (name: string, ip: string) =>
    ((await as("service_role", null, "select book_as_guest($1,$2::date,$3::date,2,$4,'daily@example.test','+639171234567',$5,$6) as b",
      [room, day(70 + Number(ip.split(".")[3]) % 50), day(71 + Number(ip.split(".")[3]) % 50), name, key(), ip])).rows[0] as { b: { reference: string } }).b.reference;
  const a = await guestBooking("Ana Reyes", "203.0.113.21");
  // Another day's counter never moves today's numbers.
  await db.query("insert into private.daily_reference_counters values('2020-01-01',50)");
  const b = await guestBooking("Ben Cruz", "203.0.113.22");
  const [, today, na] = a.split("-");
  expect(b).toBe(`R-${today}-${Number(na) + 1}`);
  const nb = b.split("-")[2];
  // Ben's number on an earlier day too: the bare number now matches two bookings.
  await db.query("update reservations set reference=$2 where reference=$1", [a, `R-20200101-${nb}`]);
  expect(await find("Ben", "Cruz", nb, "198.51.100.150")).toBeNull();
  expect(await find("Ben", "Cruz", `R-${nb}`, "198.51.100.151")).toBeNull();
  expect((await find("Ben", "Cruz", b, "198.51.100.152"))?.reference).toBe(b);
  expect((await find("Ana", "Reyes", `R-20200101-${nb}`, "198.51.100.153"))?.reference).toBe(`R-20200101-${nb}`);
});
it("renumbering gives past room bookings 1, 2, 3... per Manila booking day, oldest first", async () => {
  const sql = readFileSync("supabase/migrations/20261203130000_daily_booking_numbers.sql", "utf8");
  const renumber = sql.slice(sql.indexOf("update public.reservations set reference='TMP-'"), sql.indexOf("insert into private.daily_reference_counters(day,last)"));
  const rows = (await db.query("select id from reservations where kind='hotel' order by created_at limit 3")).rows as { id: string }[];
  // Two on Manila 2026-12-01 (one just after midnight), one on 2026-12-02.
  const times = ["2026-11-30 18:00:00+00", "2026-11-30 16:30:00+00", "2026-12-02 01:00:00+00"];
  for (const [i, r] of rows.entries()) await db.query("update reservations set created_at=$2 where id=$1", [r.id, times[i]]);
  await db.exec(renumber);
  const refs = (await db.query("select reference from reservations where id=any($1) order by created_at", [rows.map((r) => r.id)])).rows.map((r) => (r as { reference: string }).reference);
  expect(refs).toEqual(["R-20261201-1", "R-20261201-2", "R-20261202-1"]);
  reference = (await db.query("select reference from reservations where guest_full_name='Juan  Santos Dela Cruz'")).rows[0].reference as string;
});
it("the backfill dates older R-N and CP- room bookings by their Manila booking day", async () => {
  const { b } = (
    await as(
      "service_role",
      null,
      "select book_as_guest($1,$2::date,$3::date,2,'Old Booking','old@example.test','+639171234567',$4,'203.0.113.6') as b",
      [room, day(60), day(61), key()],
    )
  ).rows[0] as { b: { reference: string } };
  // 2026-11-30 17:30 UTC is 2026-12-01 01:30 in Manila.
  await db.query(
    "update reservations set reference=$2, created_at='2026-11-30 17:30:00+00' where reference=$1",
    [b.reference, "R-" + b.reference.split("-")[2]],
  );
  await db.query("update reservations set reference='CP-0123456789AB', created_at='2026-10-20 03:00:00+00' where reference=$1", [reference]);
  await db.exec(readFileSync("supabase/migrations/20261203110000_backfill_dated_booking_numbers.sql", "utf8"));
  const refs = (await db.query("select reference from reservations where guest_full_name in('Old Booking','Juan  Santos Dela Cruz') order by guest_full_name desc")).rows as { reference: string }[];
  expect(refs[0].reference).toBe(b.reference.replace(/R-\d{8}-/, "R-20261201-"));
  expect(refs[1].reference).toMatch(/^R-20261020-\d+$/);
  reference = refs[1].reference;
});
