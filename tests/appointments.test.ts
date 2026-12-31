import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { app } from "../src/app.js";
import { pool } from "../src/db.js";
import { processNextJob } from "../src/jobs.js";

const ANA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let agentA: string;
let adminA: string;
let adminB: string;

const login = async (email: string) => {
  const res = await request(app)
    .post("/login")
    .send({ email, password: "demo1234" });
  return res.body.token as string;
};

const book = (token: string, startsAt = "2027-01-07T10:00:00Z") =>
  request(app)
    .post("/appointments")
    .auth(token, { type: "bearer" })
    .send({ advisorId: ANA, startsAt, email: "client@example.com" });

const cancel = (token: string, id: string) =>
  request(app)
    .post(`/appointments/${id}/cancel`)
    .auth(token, { type: "bearer" });

beforeAll(async () => {
  agentA = await login("agent@bank-a.test");
  adminA = await login("admin@bank-a.test");
  adminB = await login("admin@bank-b.test");
});

// Every test starts with no appointments
beforeEach(async () => {
  await pool.query("TRUNCATE appointments, appointments_events, jobs");
});

afterAll(async () => {
  await pool.end();
});

describe("booking", () => {
  it("creates an appointment", async () => {
    const res = await book(agentA);

    expect(res.status).toBe(201);
    expect(res.body.appointment.status).toBe("booked");
  });

  it("allows only one of two simultaneous bookings", async () => {
    const results = await Promise.all([book(agentA), book(agentA)]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});

describe("cancelling", () => {
  it("blocks attempt from an agent", async () => {
    const booked = await book(agentA);
    const { id } = booked.body.appointment;

    const res = await cancel(agentA, id);
    expect(res.status).toBe(403);
    const { rows } = await pool.query(
      `SELECT status FROM appointments WHERE id = $1`,
      [id],
    );
    expect(rows[0].status).toBe("booked");
  });

  it("blocks attempt from another bank's admin", async () => {
    const booked = await book(agentA);
    const { id } = booked.body.appointment;

    const res = await cancel(adminB, id);
    expect(res.status).toBe(404);
    const { rows } = await pool.query(
      `SELECT status FROM appointments WHERE id = $1`,
      [id],
    );
    expect(rows[0].status).toBe("booked");
  });

  it("lets an admin cancel and saves one event", async () => {
    const booked = await book(agentA);
    const { id } = booked.body.appointment;

    const res = await cancel(adminA, id);
    expect(res.status).toBe(200);
    const { rows } = await pool.query(
      `SELECT appointment_id FROM appointments_events WHERE appointment_id = $1`,
      [id],
    );
    expect(rows).toHaveLength(1);
  });

  it("allows to reschedule on cancelled slot", async () => {
    const booked = await book(agentA);
    const { id } = booked.body.appointment;

    await cancel(adminA, id);
    const booked2 = await book(agentA);

    expect(booked2.status).toBe(201);
    expect(booked2.body.appointment.status).toBe("booked");
  });
});

describe("email jobs", () => {
  it("sends each email once, even with two workers", async () => {
    await book(agentA);
    const sendEmail = vi.fn().mockResolvedValue(undefined);

    await Promise.all([processNextJob(sendEmail), processNextJob(sendEmail)]);

    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("doesn't create 2 jobs after a 409", async () => {
    await book(agentA);
    const second = await book(agentA);

    expect(second.status).toBe(409);
    const { rows } = await pool.query(`SELECT id FROM jobs`);
    expect(rows).toHaveLength(1);
  });

  it("has correct data after failing", async () => {
    await book(agentA);
    const sendEmail = vi.fn().mockRejectedValue(new Error("down"));

    await processNextJob(sendEmail);

    const { rows } = await pool.query(`SELECT * FROM jobs`);
    expect(rows[0].status).toBe("pending");
    expect(rows[0].attempts).toBe(1);
    expect(rows[0].last_error).toBe("down");
  });
});
