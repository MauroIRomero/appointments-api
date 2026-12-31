import express from "express";
import type { NextFunction } from "express";
import type { Request, Response } from "express";
import { DatabaseError } from "pg";
import { z } from "zod";
import { pool } from "./db.js";
import { authenticate, login, requireRole } from "./auth.js";

export const app = express();
app.use(express.json());

app.get("/health", async (_req: Request, res: Response) => {
  await pool.query("SELECT 1");
  res.json({ ok: true });
});

app.post("/login", login);
app.use(authenticate);

const bookingSchema = z.object({
  advisorId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }),
  email: z.email(),
});

app.get("/appointments", async (req: Request, res: Response) => {
  const tenantId: string = res.locals.tenantId;
  const daySchema = z.object({ date: z.iso.date() });
  const parsed = daySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "Invalid date" });
  const { date } = parsed.data;
  const from = new Date(`${date}T00:00:00Z`);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  const row = await pool.query(
    `SELECT * FROM appointments
    WHERE tenant_id = $1 AND starts_at >= $2 AND starts_at < $3
    ORDER BY starts_at`,
    [tenantId, from, to],
  );
  return res.status(200).json({ appointments: row.rows });
});

app.post("/appointments", async (req: Request, res: Response) => {
  const tenantId: string = res.locals.tenantId;
  const parsed = bookingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid data" });
  const { advisorId, startsAt, email } = parsed.data;
  const advisor = await pool.query(
    `SELECT * FROM advisors
    WHERE id = $1 AND tenant_id = $2`,
    [advisorId, tenantId],
  );
  if (advisor.rowCount === 0)
    return res.status(404).json({ error: "No such advisor" });
  const endsAt: Date = new Date(new Date(startsAt).getTime() + 30 * 60 * 1000);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = await client.query(
      `INSERT INTO appointments (tenant_id, advisor_id, starts_at, ends_at, email)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *`,
      [tenantId, advisorId, startsAt, endsAt, email],
    );
    await client.query(`INSERT INTO jobs (type, payload) VALUES ($1, $2)`, [
      "confirmation_email",
      { to: email, startsAt },
    ]);
    await client.query("COMMIT");
    return res.status(201).json({ appointment: row.rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    if (err instanceof DatabaseError && err.code === "23P01")
      return res.status(409).json({ error: "Slot already booked" });
    throw err;
  } finally {
    client.release();
  }
});

app.post(
  "/appointments/:id/cancel",
  requireRole("admin"),
  async (req: Request, res: Response) => {
    const tenantId: string = res.locals.tenantId;
    const idSchema = z.object({ id: z.uuid() });
    const parsed = idSchema.safeParse(req.params);
    if (!parsed.success) return res.status(400).json({ error: "Invalid id" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `UPDATE appointments SET status = 'cancelled'
        WHERE id = $1 AND tenant_id = $2 AND status = $3
        RETURNING *`,
        [parsed.data.id, tenantId, "booked"],
      );
      if (result.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Appointment not found" });
      }
      await client.query(
        `INSERT INTO appointments_events (appointment_id, user_id, type)
      VALUES ($1, $2, $3)`,
        [result.rows[0].id, res.locals.userId, "cancelled"],
      );

      await client.query("COMMIT");
      return res.json({ appointment: result.rows[0] });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  },
);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});
