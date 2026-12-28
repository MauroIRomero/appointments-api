const api = "http://localhost:3000";
const day = new Date(Date.UTC(2028, 0, 1 + Math.floor(Math.random() * 3000)))
  .toISOString()
  .slice(0, 10);

const post = (path, token, body) =>
  fetch(api + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body ?? {}),
  });

const login = async (email) =>
  (await (await post("/login", null, { email, password: "demo1234" })).json())
    .token;

const adminA = await login("admin@bank-a.test");
const agentA = await login("agent@bank-a.test");
const adminB = await login("admin@bank-b.test");

const booking = {
  advisorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  startsAt: `${day}T10:00:00Z`,
  email: "client@example.com",
};
const wrong = await post("/login", null, {
  email: "admin@bank-a.test",
  password: "nope",
});
console.log("wrong password, expect 401:", wrong.status);
console.log(
  "no token, expect 401:",
  (await post("/appointments", null, booking)).status,
);
console.log(
  "fake token, expect 401:",
  (await post("/appointments", "abc", booking)).status,
);

const created = await post("/appointments", agentA, booking);
console.log("agent books, expect 201:", created.status);
const { appointment } = await created.json();
const cancel = async (token) =>
  (await post(`/appointments/${appointment.id}/cancel`, token)).status;

console.log("agent cancels, expect 403:", await cancel(agentA));
console.log("other bank cancels, expect 404:", await cancel(adminB));
console.log("admin cancels, expect 200:", await cancel(adminA));
