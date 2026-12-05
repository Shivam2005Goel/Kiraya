import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RENT_STATUSES } from "../../packages/shared/src/status.ts";
import { asRole, createTestDb, readSeed, setToday, type TestDb } from "./db.ts";

const TODAY = "2026-03-15";
const LANDLORD = "11111111-1111-1111-1111-111111111111";
const STRANGER = "22222222-2222-2222-2222-222222222222";

async function one<T>(db: TestDb, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  if (rows.length !== 1) throw new Error(`expected 1 row, got ${rows.length}: ${sql}`);
  return rows[0] as T;
}

/** Creates a tenant (₹10,000, due on the 10th) and its March 2026 cycle. Returns ids. */
async function tenantWithCycle(db: TestDb, overrides: { dueDay?: number; phone?: string } = {}) {
  const tenant = await one<{ id: string }>(
    db,
    `insert into tenants (name, phone, unit, monthly_rent_paise, due_day)
     values ('Test Tenant', $1, 'Flat 1', 1000000, $2) returning id`,
    [overrides.phone ?? "+919000000099", overrides.dueDay ?? 10],
  );
  await db.query("select create_rent_cycles('2026-03-01')");
  const cycle = await one<{ id: string }>(db, "select id from rent_cycles where tenant_id = $1", [tenant.id]);
  return { tenantId: tenant.id, cycleId: cycle.id };
}

async function cycle(db: TestDb, id: string) {
  return one<{ status: string; amount_paid_paise: string; due_date: string }>(
    db,
    "select status, amount_paid_paise::text, due_date::text from rent_cycles where id = $1",
    [id],
  );
}

async function pay(db: TestDb, ids: { tenantId: string; cycleId: string }, paise: number, rzpId: string) {
  await db.query(
    `insert into payments (rent_cycle_id, tenant_id, amount_paise, source, razorpay_payment_id)
     values ($1, $2, $3, 'razorpay', $4)`,
    [ids.cycleId, ids.tenantId, paise, rzpId],
  );
}

describe("schema", () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createTestDb({ today: TODAY });
  });
  afterEach(async () => {
    await db.close();
  });

  it("rent_status enum matches RENT_STATUSES in packages/shared", async () => {
    const { values } = await one<{ values: string[] }>(
      db,
      "select array_agg(v::text order by v) as values from unnest(enum_range(null::rent_status)) v",
    );
    expect(values).toEqual([...RENT_STATUSES]);
  });

  it("clamps due dates to the month end", async () => {
    const dates = await db.query<{ d: string }>(
      `select rent_due_date(p, 31)::text as d from (values ('2026-02-01'::date), ('2028-02-01'), ('2026-04-01'), ('2026-03-01')) v(p)`,
    );
    expect(dates.rows.map((r) => r.d)).toEqual(["2026-02-28", "2028-02-29", "2026-04-30", "2026-03-31"]);
  });

  it("create_rent_cycles is idempotent and skips archived and not-yet-moved-in tenants", async () => {
    await db.exec(`
      insert into tenants (name, phone, unit, monthly_rent_paise, due_day) values ('A', '+919000000001', '1', 100, 31);
      insert into tenants (name, phone, unit, monthly_rent_paise, due_day, archived_at) values ('B', '+919000000002', '2', 100, 5, now());
      insert into tenants (name, phone, unit, monthly_rent_paise, due_day, move_in_date) values ('C', '+919000000003', '3', 100, 5, '2026-04-10');
    `);
    expect((await one<{ n: number }>(db, "select create_rent_cycles('2026-02-14') as n")).n).toBe(1);
    expect((await one<{ n: number }>(db, "select create_rent_cycles('2026-02-01') as n")).n).toBe(0);
    const c = await one<{ period: string; due_date: string }>(db, "select period::text, due_date::text from rent_cycles");
    expect(c).toEqual({ period: "2026-02-01", due_date: "2026-02-28" });
  });
});

describe("status rules", () => {
  let db: TestDb;
  let ids: { tenantId: string; cycleId: string };
  beforeEach(async () => {
    db = await createTestDb({ today: "2026-03-05" }); // before the due date (10th)
    ids = await tenantWithCycle(db);
  });
  afterEach(async () => {
    await db.close();
  });

  it("is pending before the due date and overdue after it", async () => {
    expect((await cycle(db, ids.cycleId)).status).toBe("pending");
    await setToday(db, "2026-03-11");
    await db.query("select refresh_all_rent_cycles()");
    expect((await cycle(db, ids.cycleId)).status).toBe("overdue");
  });

  it("is partly paid before the due date, overdue after it, and paid when full", async () => {
    await pay(db, ids, 400000, "pay_1");
    expect(await cycle(db, ids.cycleId)).toMatchObject({ status: "partly_paid", amount_paid_paise: "400000" });

    await setToday(db, "2026-03-12");
    await db.query("select refresh_all_rent_cycles()");
    expect((await cycle(db, ids.cycleId)).status).toBe("overdue");

    await pay(db, ids, 600000, "pay_2");
    expect(await cycle(db, ids.cycleId)).toMatchObject({ status: "paid", amount_paid_paise: "1000000" });
  });

  it("rejects a duplicate Razorpay payment id", async () => {
    await pay(db, ids, 1000, "pay_dup");
    await expect(pay(db, ids, 1000, "pay_dup")).rejects.toThrow(/duplicate key/);
    expect((await cycle(db, ids.cycleId)).amount_paid_paise).toBe("1000");
  });

  it("ignores direct writes to amount_paid_paise and status", async () => {
    await db.query("update rent_cycles set amount_paid_paise = 1000000, status = 'paid' where id = $1", [ids.cycleId]);
    expect(await cycle(db, ids.cycleId)).toMatchObject({ status: "pending", amount_paid_paise: "0" });
  });

  it("a promise is kept when the promised amount arrives", async () => {
    await setToday(db, "2026-03-12");
    await pay(db, ids, 200000, "pay_a");
    await db.query(
      "insert into promises (tenant_id, rent_cycle_id, amount_paise, promised_date) values ($1, $2, 300000, '2026-03-14')",
      [ids.tenantId, ids.cycleId],
    );
    expect((await cycle(db, ids.cycleId)).status).toBe("promised");
    const { paid_before_paise } = await one<{ paid_before_paise: string }>(db, "select paid_before_paise::text from promises");
    expect(paid_before_paise).toBe("200000");

    await pay(db, ids, 300000, "pay_b");
    const p = await one<{ status: string; resolved_at: string | null }>(db, "select status, resolved_at from promises");
    expect(p.status).toBe("kept");
    expect(p.resolved_at).not.toBeNull();
    expect((await cycle(db, ids.cycleId)).status).toBe("overdue"); // still ₹5,000 short and past due
  });

  it("a promise is broken when its date passes without payment", async () => {
    await setToday(db, "2026-03-12");
    await db.query(
      "insert into promises (tenant_id, rent_cycle_id, amount_paise, promised_date) values ($1, $2, 1000000, '2026-03-14')",
      [ids.tenantId, ids.cycleId],
    );
    expect((await cycle(db, ids.cycleId)).status).toBe("promised");

    await setToday(db, "2026-03-15");
    await db.query("select refresh_all_rent_cycles()");
    expect((await one<{ status: string }>(db, "select status from promises")).status).toBe("broken");
    expect((await cycle(db, ids.cycleId)).status).toBe("overdue");
  });

  it("a new promise cancels the previous open one", async () => {
    for (const date of ["2026-03-20", "2026-03-25"]) {
      await db.query(
        "insert into promises (tenant_id, rent_cycle_id, amount_paise, promised_date) values ($1, $2, 1000000, $3)",
        [ids.tenantId, ids.cycleId, date],
      );
    }
    const rows = await db.query<{ promised_date: string; status: string }>(
      "select promised_date::text, status from promises order by promised_date",
    );
    expect(rows.rows).toEqual([
      { promised_date: "2026-03-20", status: "cancelled" },
      { promised_date: "2026-03-25", status: "open" },
    ]);
  });

  it("a payment claim or dispute means needs check until resolved; maintenance doesn't", async () => {
    await db.query(
      "insert into issues (tenant_id, rent_cycle_id, kind, description) values ($1, $2, 'maintenance', 'Tap leaking')",
      [ids.tenantId, ids.cycleId],
    );
    expect((await cycle(db, ids.cycleId)).status).toBe("pending");

    const claim = await one<{ id: string }>(
      db,
      "insert into issues (tenant_id, rent_cycle_id, kind, description) values ($1, $2, 'payment_claim', 'Says paid by UPI') returning id",
      [ids.tenantId, ids.cycleId],
    );
    expect(await cycle(db, ids.cycleId)).toMatchObject({ status: "needs_check", amount_paid_paise: "0" });

    await db.query("update issues set status = 'resolved' where id = $1", [claim.id]);
    expect((await cycle(db, ids.cycleId)).status).toBe("pending");
  });

  it("needs_check_reason forces needs check, but paid still wins", async () => {
    await db.query("update rent_cycles set needs_check_reason = 'Check deposit' where id = $1", [ids.cycleId]);
    expect((await cycle(db, ids.cycleId)).status).toBe("needs_check");
    await pay(db, ids, 1000000, "pay_full");
    expect((await cycle(db, ids.cycleId)).status).toBe("paid");
  });

  it("deleting a payment recomputes the cycle", async () => {
    await pay(db, ids, 1000000, "pay_x");
    await db.query("delete from payments");
    expect(await cycle(db, ids.cycleId)).toMatchObject({ status: "pending", amount_paid_paise: "0" });
  });

  it("compute_rent_cycle_status matches the stored status", async () => {
    await pay(db, ids, 1000, "pay_y");
    const { s } = await one<{ s: string }>(db, "select compute_rent_cycle_status($1)::text as s", [ids.cycleId]);
    expect(s).toBe((await cycle(db, ids.cycleId)).status);
  });

  it("rejects a payment whose tenant doesn't match the cycle", async () => {
    const other = await one<{ id: string }>(
      db,
      "insert into tenants (name, phone, unit, monthly_rent_paise, due_day) values ('O', '+919000000098', '2', 100, 1) returning id",
    );
    await expect(
      db.query(
        "insert into payments (rent_cycle_id, tenant_id, amount_paise, source, razorpay_payment_id) values ($1, $2, 100, 'razorpay', 'pay_z')",
        [ids.cycleId, other.id],
      ),
    ).rejects.toThrow(/foreign key/);
  });
});

describe("seed", () => {
  let db: TestDb;
  afterEach(async () => {
    await db.close();
  });

  // Early, middle and late in the month, so dates relative to today work everywhere.
  it.each(["2026-03-01", "2026-03-15", "2026-02-28"])("gives 20 tenants and every status at least twice (today = %s)", async (today) => {
    db = await createTestDb({ today, seed: true });
    expect((await one<{ n: number }>(db, "select count(*)::int as n from tenants where is_demo")).n).toBe(20);

    const counts = await db.query<{ status: string; n: number }>(
      `select status::text, count(*)::int as n from rent_cycles
        where period = date_trunc('month', kiraya_today())::date group by 1`,
    );
    const byStatus = Object.fromEntries(counts.rows.map((r) => [r.status, r.n]));
    for (const status of RENT_STATUSES) expect(byStatus[status] ?? 0, status).toBeGreaterThanOrEqual(2);

    const old = await one<{ n: number }>(
      db,
      "select count(*)::int as n from rent_cycles where period < date_trunc('month', kiraya_today())::date and status <> 'paid'",
    );
    expect(old.n).toBe(0);
  });

  it("is re-runnable and leaves real tenants alone", async () => {
    db = await createTestDb({ today: TODAY, seed: true });
    await db.query(
      "insert into tenants (name, phone, unit, monthly_rent_paise, due_day) values ('Real', '+919811111111', 'Shop 1', 100, 1)",
    );
    await db.exec(readSeed());
    const n = await one<{ demo: number; real: number }>(
      db,
      "select count(*) filter (where is_demo)::int as demo, count(*) filter (where not is_demo)::int as real from tenants",
    );
    expect(n).toEqual({ demo: 20, real: 1 });
  });
});

describe("row level security", () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createTestDb({ today: TODAY });
    await db.query("insert into auth.users (id) values ($1), ($2)", [LANDLORD, STRANGER]);
    await db.exec(readSeed());
  });
  afterEach(async () => {
    await db.close();
  });

  const tables = ["landlord", "tenants", "rent_cycles", "payments", "promises", "issues", "interactions"];

  it("anon can't read anything", async () => {
    for (const table of tables) {
      await expect(asRole(db, "anon", null, () => db.query(`select * from ${table}`)), table).rejects.toThrow(
        /permission denied/,
      );
    }
  });

  it("a signed-in user who isn't the landlord sees nothing", async () => {
    for (const table of tables) {
      const { rows } = await asRole(db, "authenticated", STRANGER, () => db.query(`select * from ${table}`));
      expect(rows, table).toHaveLength(0);
    }
  });

  it("the landlord sees everything", async () => {
    const n = await asRole(db, "authenticated", LANDLORD, () =>
      one<{ n: number }>(db, "select count(*)::int as n from tenants"),
    );
    expect(n.n).toBe(20);
    for (const table of tables) {
      const { rows } = await asRole(db, "authenticated", LANDLORD, () => db.query(`select * from ${table} limit 1`));
      expect(rows.length, table).toBe(1);
    }
  });

  it("the landlord can record manual payments but not Razorpay ones, and can't update payments", async () => {
    const c = await one<{ id: string; tenant_id: string }>(
      db,
      "select c.id, c.tenant_id from rent_cycles c where c.status = 'pending' limit 1",
    );

    await asRole(db, "authenticated", LANDLORD, () =>
      db.query(
        `insert into payments (rent_cycle_id, tenant_id, amount_paise, source, note, recorded_by)
         values ($1, $2, 100, 'manual', 'Cash', $3)`,
        [c.id, c.tenant_id, LANDLORD],
      ),
    );
    expect((await cycle(db, c.id)).amount_paid_paise).toBe("100");

    await expect(
      asRole(db, "authenticated", LANDLORD, () =>
        db.query(
          `insert into payments (rent_cycle_id, tenant_id, amount_paise, source, razorpay_payment_id)
           values ($1, $2, 100, 'razorpay', 'pay_fake')`,
          [c.id, c.tenant_id],
        ),
      ),
    ).rejects.toThrow(/row-level security/);

    const updated = await asRole(db, "authenticated", LANDLORD, () =>
      db.query("update payments set amount_paise = 1 where rent_cycle_id = $1", [c.id]),
    );
    expect(updated.affectedRows).toBe(0);
  });
});

