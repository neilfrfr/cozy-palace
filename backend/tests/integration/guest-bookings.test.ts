import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { readFileSync } from "node:fs";
import { pgliteMigrations } from "./migrations";
import { beforeAll, afterAll, it, expect } from "vitest";
let db: PGlite;
let n = 0;
const customer = "d0000000-0000-4000-8000-000000000001",
  staff = "d0000000-0000-4000-8000-000000000002",
  admin = "d0000000-0000-4000-8000-000000000003",
  room = "10000000-0000-4000-8000-000000000001";
const key = () => `e0000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
async function as(user: string, sql: string, args: unknown[] = []) {
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  try {
    return await db.query(sql, args);
  } finally {
    await db.exec("reset role");
  }
}
async function guest(
  user = staff,
  start = "2027-05-01",
  end = "2027-05-03",
  k = key(),
  name = "Walk-in Guest",
  email: string | null = null,
  phone: string | null = null,
  guests = 2,
) {
  return (
    await as(
      user,
      "select create_guest_reservation($1,$2::date,$3::date,$4,$5,$6,$7,$8) as r",
      [room, start, end, guests, name, email, phone, k],
    )
  ).rows[0] as {
    r: {
      id: string;
      version: number;
      customer_id: null;
      created_by: string;
      status: string;
      booking_source: string;
      total: string;
      guest_full_name: string;
    };
  };
}
beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(
    "create role anon nologin;create role service_role nologin;create role authenticated nologin;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;",
  );
  for (const f of pgliteMigrations())
    await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
  await db.exec(readFileSync("supabase/seed.sql", "utf8"));
  await db.query(
    "insert into auth.users(id,email) values($1,'guest@example.test'),($2,'staff@example.test'),($3,'admin@example.test')",
    [customer, staff, admin],
  );
  await db.query(
    "insert into staff_roles(user_id,role) values($1,'staff'),($2,'admin')",
    [staff, admin],
  );
}, 60000);
afterAll(async () => {
  await db?.close();
});
it("employees cannot use personal booking RPCs", async () => {
  for (const u of [staff, admin])
    await expect(
      as(u, "select create_reservation($1,'2027-05-01','2027-05-03',2,$2)", [
        room,
        key(),
      ]),
    ).rejects.toThrow("FORBIDDEN");
});
it("guest bookings preserve guest identity, price, actor, inventory and audit", async () => {
  const { r } = await guest();
  expect(r).toMatchObject({
    customer_id: null,
    created_by: staff,
    status: "confirmed",
    booking_source: "staff_guest",
  });
  expect(Number(r.total)).toBe(6400);
  expect(
    (
      await db.query(
        "select blocks_inventory from room_bookings where reservation_id=$1",
        [r.id],
      )
    ).rows[0],
  ).toEqual({ blocks_inventory: true });
  expect(
    (
      await db.query("select actor_id from audit_logs where record_id=$1", [
        r.id,
      ])
    ).rows[0],
  ).toEqual({ actor_id: staff });
  expect(
    (await db.query("select count(*)::int as n from auth.users")).rows[0],
  ).toEqual({ n: 3 });
  await expect(guest(admin)).rejects.toThrow("AVAILABILITY_CONFLICT");
});
it("null owner never grants customer read/update/delete/transition access", async () => {
  await expect(guest(customer)).rejects.toThrow("FORBIDDEN");
  const { r } = await guest(staff, "2027-05-04", "2027-05-06");
  expect(
    (await as(customer, "select * from reservations where id=$1", [r.id])).rows,
  ).toHaveLength(0);
  for (const sql of [
    "select update_reservation($1,1,'10000000-0000-4000-8000-000000000001','2027-05-07','2027-05-08',1)",
    "select delete_draft($1,1)",
    "select transition_reservation($1,1,'cancelled')",
  ])
    await expect(as(customer, sql, [r.id])).rejects.toThrow("FORBIDDEN");
});
it("guest idempotency includes guest details", async () => {
  const k = key();
  const a = await guest(staff, "2027-05-08", "2027-05-09", k);
  expect((await guest(staff, "2027-05-08", "2027-05-09", k)).r.id).toBe(a.r.id);
  await expect(
    guest(staff, "2027-05-08", "2027-05-09", k, "Other"),
  ).rejects.toThrow("IDEMPOTENCY_CONFLICT");
});
it("same-day guests can check in while future guests cannot", async () => {
  const d = (
    await db.query<{ s: string; e: string }>(
      "select ((now() at time zone 'Asia/Manila')::date)::text s,((now() at time zone 'Asia/Manila')::date+1)::text e",
    )
  ).rows[0];
  const { r } = await guest(staff, d.s, d.e);
  await as(staff, "select transition_reservation($1,1,'checked_in')", [r.id]);
  await as(staff, "select transition_reservation($1,2,'completed')", [r.id]);
  const f = await guest(staff, "2027-05-10", "2027-05-11");
  await expect(
    as(staff, "select transition_reservation($1,1,'checked_in')", [f.r.id]),
  ).rejects.toThrow("POLICY_RESTRICTED");
});
it("guest data and allocation validation reject atomically", async () => {
  for (const [name, email, phone] of [
    ["", null, null],
    ["x".repeat(101), null, null],
    ["Guest", "bad", null],
    ["Guest", null, "1".repeat(33)],
  ] as const)
    await expect(
      guest(staff, "2027-06-01", "2027-06-02", key(), name, email, phone),
    ).rejects.toThrow("INVALID_INPUT");
  await expect(guest(staff, "2020-01-01", "2020-01-02")).rejects.toThrow(
    "INVALID_INPUT",
  );
  await expect(
    guest(staff, "2027-06-01", "2027-06-02", key(), "Guest", null, null, 4),
  ).rejects.toThrow("CAPACITY_EXCEEDED");
  await db.query(
    "update rooms set operational_state='out_of_service' where id=$1",
    [room],
  );
  await expect(guest(staff, "2027-06-01", "2027-06-02")).rejects.toThrow(
    "RESOURCE_UNAVAILABLE",
  );
  await db.query("update rooms set operational_state='available' where id=$1", [
    room,
  ]);
});
it("guest edit uses versions and preserves cancellation history", async () => {
  const { r } = await guest(staff, "2027-06-04", "2027-06-05");
  const sql =
    "select update_guest_reservation($1,$2,$3,'2027-06-05','2027-06-07',2,'Updated Guest',null,null) as r";
  const changed = (await as(staff, sql, [r.id, 1, room])).rows[0] as {
    r: { version: number; customer_id: null; guest_full_name: string };
  };
  expect(changed.r).toMatchObject({
    version: 2,
    customer_id: null,
    guest_full_name: "Updated Guest",
  });
  await expect(as(staff, sql, [r.id, 1, room])).rejects.toThrow(
    "VERSION_CONFLICT",
  );
  await as(staff, "select transition_reservation($1,2,'cancelled')", [r.id]);
  expect(
    (await as(staff, "select status from reservations where id=$1", [r.id]))
      .rows[0],
  ).toEqual({ status: "cancelled" });
});
it("private customer drafts stay private and operational transitions keep original owner", async () => {
  const row = (
    await as(
      customer,
      "select create_reservation($1,'2027-08-01','2027-08-03',2,$2) as r",
      [room, key()],
    )
  ).rows[0] as { r: { id: string } };
  expect(
    (await as(staff, "select * from reservations where id=$1", [row.r.id]))
      .rows,
  ).toHaveLength(0);
  await expect(
    as(staff, "select submit_reservation($1,1)", [row.r.id]),
  ).rejects.toThrow("FORBIDDEN");
  await as(customer, "select submit_reservation($1,1)", [row.r.id]);
  // Online room requests are confirmed only once paid.
  await db.query(
    "insert into payments(reservation_id,amount,status,amount_paid,paid_at) select id,total,'paid',total,now() from reservations where id=$1",
    [row.r.id],
  );
  await as(staff, "select transition_reservation($1,2,'confirmed')", [
    row.r.id,
  ]);
  expect(
    (
      await as(customer, "select customer_id from reservations where id=$1", [
        row.r.id,
      ])
    ).rows[0],
  ).toEqual({ customer_id: customer });
});
it("revoked role loses guest capability on the next request", async () => {
  await db.query("delete from staff_roles where user_id=$1", [staff]);
  await expect(guest(staff, "2027-09-01", "2027-09-02")).rejects.toThrow(
    "FORBIDDEN",
  );
});
it("operational search is literal and paginated counts cover all matches", async () => {
  await guest(admin, "2027-10-01", "2027-10-02", key(), "A,(B)%");
  const sql = "select operational_queue($1,null,null,null,$2,false) as r";
  const first = (await as(admin, sql, ["A,(B)%", 1])).rows[0] as {
    r: { count: number; rows: unknown[] };
  };
  const second = (await as(admin, sql, ["A,(B)%", 2])).rows[0] as {
    r: { count: number; rows: unknown[] };
  };
  expect(first.r.count).toBe(1);
  expect(first.r.rows).toHaveLength(1);
  expect(second.r.count).toBe(1);
  expect(second.r.rows).toHaveLength(0);
  await expect(as(customer, sql, ["", 1])).rejects.toThrow("FORBIDDEN");
});
it("operational search filters by arrival range, room type and payment state", async () => {
  const a = await guest(admin, "2027-11-03", "2027-11-04", key(), "Range Paid");
  await guest(admin, "2027-11-20", "2027-11-21", key(), "Range Later");
  // Paid in full: one paid payment covering the total.
  await db.query(
    "insert into payments(reservation_id,status,amount,amount_paid,paid_at) select id,'paid',total,total,now() from reservations where id=$1",
    [a.r.id],
  );
  const q = (args: unknown[]) =>
    as(admin, "select operational_queue('',$1::date,null,null,1,false,$2::date,$3::uuid,$4) as r", args).then(
      (x) => (x.rows[0] as { r: { count: number; rows: { guest_full_name: string; payment_state: string }[] } }).r,
    );
  const range = await q(["2027-11-01", "2027-11-10", null, null]);
  expect(range.rows.map((r) => [r.guest_full_name, r.payment_state])).toEqual([["Range Paid", "paid"]]);
  expect((await q(["2027-11-01", "2027-11-30", null, "unpaid"])).rows.map((r) => r.guest_full_name)).toEqual(["Range Later"]);
  const type = (await db.query<{ id: string }>("select room_type_id id from rooms where id=$1", [room])).rows[0].id;
  expect((await q(["2027-11-01", "2027-11-30", type, null])).count).toBe(2);
  expect((await q(["2027-11-01", "2027-11-30", "f0000000-0000-4000-8000-000000000000", null])).count).toBe(0);
  // Half refunded after cancelling: the payment stays 'paid' but the booking reads as refunded.
  const pay = (await db.query<{ id: string }>("select id from payments where reservation_id=$1", [a.r.id])).rows[0].id;
  await db.query("update reservations set status='cancelled' where id=$1", [a.r.id]);
  await db.query("insert into refunds(payment_id,amount,status,created_by) select id,amount_paid/2,'succeeded',$2 from payments where id=$1", [pay, admin]);
  expect((await q(["2027-11-01", "2027-11-10", null, "refunded"])).rows.map((r) => r.guest_full_name)).toEqual(["Range Paid"]);
  await expect(q(["2027-11-10", "2027-11-01", null, null])).rejects.toThrow("INVALID_INPUT");
  await expect(q([null, null, null, "free"])).rejects.toThrow("INVALID_INPUT");
});
it("rechecks employee authority after the locking boundary", async () => {
  // Inject a role revocation at the advisory-lock boundary in the real routine.
  // A dedicated hook avoids replacing PGlite's built-in lock implementation.
  const signature =
    "private.guest_booking(uuid,integer,uuid,date,date,integer,text,text,text,uuid)";
  const original = (
    await db.query<{ definition: string }>(
      "select pg_get_functiondef($1::regprocedure) as definition",
      [signature],
    )
  ).rows[0].definition;
  await db.exec(
    "create function public.test_revoke_at_lock(bigint) returns void language plpgsql volatile as $$begin delete from public.staff_roles where user_id=auth.uid();end$$",
  );
  await db.exec(
    original.replaceAll(
      "pg_advisory_xact_lock(",
      "public.test_revoke_at_lock(",
    ),
  );
  try {
    await expect(guest(admin, "2029-11-01", "2029-11-03")).rejects.toThrow(
      "FORBIDDEN",
    );
  } finally {
    await db.exec(original);
    await db.exec("drop function public.test_revoke_at_lock(bigint)");
  }
});
it("operational search: a short number finds that booking, a longer query still matches part of it", async () => {
  const { r } = await guest(admin, "2027-12-01", "2027-12-02", key(), "Number Search");
  const { reference } = (await db.query("select reference from reservations where id=$1", [r.id])).rows[0] as { reference: string };
  const [, date, n] = reference.split("-");
  const refs = async (q: string) =>
    ((await as(admin, "select operational_queue($1,null,null,null,1,false) as r", [q])).rows[0] as {
      r: { rows: { reference: string }[] };
    }).r.rows.map((x) => x.reference);
  expect(await refs(`R-${n}`)).toEqual([reference]);
  expect(await refs(n)).toEqual([reference]);
  expect(await refs(`${date.slice(4)}-${n}`)).toEqual([reference]);
  expect((await refs(date)).length).toBeGreaterThan(1);
  // The full number is that booking only, never R-...-40 when 4 was typed.
  await db.query("update reservations set reference=$2 where id=(select id from reservations where kind='hotel' and id<>$1 order by created_at limit 1)", [r.id, `${reference}0`]);
  expect(await refs(reference)).toEqual([reference]);
  // A short number lists every booking with that number, on any day.
  await db.query("update reservations set reference=$2 where id=(select id from reservations where kind='hotel' and id<>$1 order by created_at desc limit 1)", [r.id, `R-20200101-${n}`]);
  expect((await refs(`R-${n}`)).sort()).toEqual([reference, `R-20200101-${n}`].sort());
});
