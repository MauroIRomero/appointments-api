import { pool } from "./db.js";

const MAX_ATTEMPTS = 5;

type Job = {
  id: string;
  type: string;
  payload: { to: string; startsAt: string };
  attempts: number;
};

export type SendEmail = (job: Job) => Promise<void>;

// Takes one job and hides it from other workers for 1 minute.
// If this worker crashes, the job becomes available again after that.
async function claimJob(): Promise<Job | undefined> {
  const { rows } = await pool.query(
    `UPDATE jobs
        SET attempts = attempts + 1, run_at = now() + interval '1 minute'
        WHERE id = (
            SELECT id FROM jobs
            WHERE status = 'pending' and run_at <= now()
            ORDER BY run_at
            LIMIT 1
            FOR UPDATE SKIP LOCKED
        )
        RETURNING *`,
  );
  return rows[0];
}

// Returns false when there was nothing to do
export async function processNextJob(sendEmail: SendEmail): Promise<boolean> {
  const job = await claimJob();
  if (!job) return false;

  try {
    await sendEmail(job);
    await pool.query("UPDATE jobs SET status = 'done' WHERE id = $1", [job.id]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (job.attempts >= MAX_ATTEMPTS) {
      await pool.query(
        "UPDATE jobs SET status = 'failed', last_error = $1 WHERE id = $2",
        [message, job.id],
      );
    } else {
      await pool.query(
        "UPDATE jobs SET last_error = $1, run_at = now() + make_interval(secs => $2) WHERE id = $3",
        [message, 2 ** job.attempts, job.id],
      );
    }
  }
  return true;
}
