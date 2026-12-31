import { setTimeout as sleep } from "node:timers/promises";
import { processNextJob, type SendEmail } from "./jobs.js";

const sendEmail: SendEmail = async (job) => {
  await sleep(300);
  if (Math.random() < 0.5) throw new Error("Email provider is down");
  console.log(`Email sent to ${job.payload.to} (attempt ${job.attempts})`);
};

console.log("Worker started");
while (true) {
  try {
    const worked = await processNextJob(sendEmail);
    if (!worked) await sleep(1000);
  } catch (err) {
    console.error("Worker error", err);
    await sleep(5000);
  }
}
