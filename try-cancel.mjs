const api = "http://localhost:3000/appointments";
const day = new Date(Date.UTC(2028, 0, 1 + Math.floor(Math.random() * 3000)))
  .toISOString()
  .slice(0, 10);

const created = await fetch(api, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    advisorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    startsAt: `${day}T10:00:00Z`,
    email: "cancel@example.com",
  }),
});
const { appointment } = await created.json();

const cancel = async (id) =>
  (await fetch(`${api}/${id}/cancel`, { method: "POST" })).status;

const status = async () => {
  const res = await fetch(`${api}?date=${day}`);
  const { appointments } = await res.json();
  return appointments.find((a) => a.id === appointment.id).status;
};

console.log("cancel, expect 200:", await cancel(appointment.id));
console.log("status after:", await status());
console.log("cancel again, expect 404:", await cancel(appointment.id));
console.log("bad id, expect 400:", await cancel("hello"));
