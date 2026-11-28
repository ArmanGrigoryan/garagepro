import "dotenv/config";
import pg from "pg";

/** Removes everything the e2e run created for one test customer email, and restores part stock. */
export async function cleanupCustomer(email: string, stock: Record<string, number>) {
  const c = new pg.Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await c.connect();
  try {
    const ids = (await c.query(`select id from "Customer" where email = $1`, [email])).rows.map((r) => r.id);
    if (ids.length) {
      const orders = (await c.query(`select id from "WorkOrder" where "customerId" = any($1)`, [ids])).rows.map((r) => r.id);
      await c.query(`delete from "Invoice" where "orderId" = any($1)`, [orders]);
      await c.query(`delete from "WorkOrder" where id = any($1)`, [orders]);
      await c.query(`delete from "Request" where "customerId" = any($1)`, [ids]);
      await c.query(`delete from "Vehicle" where "customerId" = any($1)`, [ids]);
      await c.query(`delete from "Customer" where id = any($1)`, [ids]);
    }
    for (const [sku, n] of Object.entries(stock)) await c.query(`update "Part" set stock = $2 where sku = $1`, [sku, n]);
  } finally {
    await c.end();
  }
}

export async function partStock(sku: string): Promise<number> {
  const c = new pg.Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await c.connect();
  try {
    return (await c.query(`select stock from "Part" where sku = $1`, [sku])).rows[0].stock;
  } finally {
    await c.end();
  }
}
