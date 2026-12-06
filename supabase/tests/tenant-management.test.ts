import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asRole, createTestDb, setToday, type TestDb } from "./db.ts";

const USER = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

async function one<T>(db: TestDb, sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  if (rows.length !== 1) throw new Error(`expected 1 row, got ${rows.length}`);
  return rows[0] as T;
}

describe("claim_landlord", () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createTestDb({ today: "2026-03-15" });
    await db.query("insert into auth.users (id) values ($1)", [USER]);
  });
  afterEach(async () => {
    await db.close();
  });

  const claim = (uid: string | null, name = "Asha Rao") =>
    asRole(db, "authenticated", uid, () => db.query("select * from claim_landlord($1, '+919812345678')", [name]));

  it("links the only user as landlord, once", async () => {
    const { rows } = await claim(USER);
    expect(rows[0]).toMatchObject({ id: USER, name: "Asha Rao", phone: "+919812345678" });
    await expect(claim(USER, "Again")).rejects.toThrow(/already set up/);
  });

  it("refuses when signed out", async () => {
    await expect(claim(null)).rejects.toThrow(/Not signed in/);
  });

  it("refuses when more than one user exists", async () => {
    await db.query("insert into auth.users (id) values ($1)", [OTHER]);
    await expect(claim(USER)).rejects.toThrow(/More than one user/);
    expect((await one<{ n: number }>(db, "select count(*)::int as n from landlord")).n).toBe(0);
  });

  it("can't be called by anon", async () => {
    await expect(
      asRole(db, "anon", null, () => db.query("select claim_landlord('x')")),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("as the landlord", () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await createTestDb({ today: "2026-03-05" });
    await db.query("insert into auth.users (id) values ($1)", [USER]);
    await db.query("insert into landlord (id, name) values ($1, 'Asha Rao')", [USER]);
  });
  afterEach(async () => {
    await db.close();
  });

  const asLandlord = <T>(fn: () => Promise<T>) => asRole(db, "authenticated", USER, fn);

  async function addTenant(rentPaise = 1_000_000, dueDay = 10) {
    return asLandlord(async () => {
      const t = await one<{ id: string }>(
        db,
        `insert into tenants (name, phone, unit, monthly_rent_paise, due_day)
         values ('Ravi', '+919800000001', 'Flat 1', $1, $2) returning id`,
        [rentPaise, dueDay],
      );
      await db.query("select create_rent_cycles(kiraya_today())");
      return t.id;
    });
  }

  const currentCycle = (tenantId: string) =>
    one<{ id: string; amount_due_paise: string; due_date: string; status: string }>(
      db,
      `select id, amount_due_paise::text, due_date::text, status from rent_cycles
        where tenant_id = $1 and period = '2026-03-01'`,
      [tenantId],
    );

  it("creates a tenant and this month's cycle through RLS", async () => {
    const id = await addTenant();
    expect(await currentCycle(id)).toMatchObject({ amount_due_paise: "1000000", due_date: "2026-03-10", status: "pending" });
  });

  it("rent and due-day changes update this month's unpaid cycle", async () => {
    const id = await addTenant();
    await asLandlord(() =>
      db.query("update tenants set monthly_rent_paise = 1200000, due_day = 31 where id = $1", [id]),
    );
    expect(await currentCycle(id)).toMatchObject({ amount_due_paise: "1200000", due_date: "2026-03-31" });
  });

  it("leaves this month alone once something has been paid", async () => {
    const id = await addTenant();
    const c = await currentCycle(id);
    await db.query(
      `insert into payments (rent_cycle_id, tenant_id, amount_paise, source, razorpay_payment_id)
       values ($1, $2, 100000, 'razorpay', 'pay_t1')`,
      [c.id, id],
    );
    await asLandlord(() => db.query("update tenants set monthly_rent_paise = 1200000 where id = $1", [id]));
    expect(await currentCycle(id)).toMatchObject({ amount_due_paise: "1000000", status: "partly_paid" });

    // Next month picks up the new rent.
    await setToday(db, "2026-04-02");
    await db.query("select create_rent_cycles(kiraya_today())");
    const april = await one<{ amount_due_paise: string }>(
      db,
      "select amount_due_paise::text from rent_cycles where tenant_id = $1 and period = '2026-04-01'",
      [id],
    );
    expect(april.amount_due_paise).toBe("1200000");
  });

  it("other edits don't touch the cycle", async () => {
    const id = await addTenant();
    const before = await currentCycle(id);
    await asLandlord(() => db.query("update tenants set notes = 'Pays late' where id = $1", [id]));
    expect(await currentCycle(id)).toEqual(before);
  });

  it("rejects a duplicate phone among active tenants, but allows it once archived", async () => {
    const id = await addTenant();
    const insertDuplicate = () =>
      asLandlord(() =>
        db.query(
          `insert into tenants (name, phone, unit, monthly_rent_paise, due_day)
           values ('Dup', '+919800000001', 'Flat 2', 100, 1)`,
        ),
      );
    await expect(insertDuplicate()).rejects.toThrow(/tenants_phone_active/);
    await asLandlord(() => db.query("update tenants set archived_at = now() where id = $1", [id]));
    await expect(insertDuplicate()).resolves.toBeDefined();
  });

  it("manual payments move an overdue cycle to paid, and deleting one moves it back", async () => {
    const id = await addTenant();
    const c = await currentCycle(id);
    await setToday(db, "2026-03-20");
    await db.query("select refresh_all_rent_cycles()");
    expect((await currentCycle(id)).status).toBe("overdue");

    const record = (paise: number) =>
      asLandlord(() =>
        one<{ id: string }>(
          db,
          `insert into payments (rent_cycle_id, tenant_id, amount_paise, source, note, recorded_by, paid_at)
           values ($1, $2, $3, 'manual', 'Cash', $4, '2026-03-20T12:00:00+05:30') returning id`,
          [c.id, id, paise, USER],
        ),
      );
    await record(400_000);
    expect((await currentCycle(id)).status).toBe("overdue");
    const second = await record(600_000);
    expect((await currentCycle(id)).status).toBe("paid");

    await asLandlord(() => db.query("delete from payments where id = $1", [second.id]));
    expect((await currentCycle(id)).status).toBe("overdue");
  });

  it("deleting a tenant removes all their data", async () => {
    const id = await addTenant();
    await asLandlord(() => db.query("delete from tenants where id = $1", [id]));
    expect((await one<{ n: number }>(db, "select count(*)::int as n from rent_cycles")).n).toBe(0);
  });
});
