const ANA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BRUNO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const book = async (advisorId, startsAt, email = "test@example.com") => {
  const res = await fetch("http://localhost:3000/appointments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ advisorId, startsAt, email }),
  });
  return res.status;
};

// A random future day, so you can run this many times
const day = new Date(Date.UTC(2028, 0, 1 + Math.floor(Math.random() * 3000)))
  .toISOString()
  .slice(0, 10);

console.log("created, expect 201:", await book(ANA, `${day}T10:00:00Z`));
console.log("overlap, expect 409:", await book(ANA, `${day}T10:15:00Z`));
console.log("next slot, expect 201:", await book(ANA, `${day}T10:30:00Z`));
console.log(
  "bad email, expect 400:",
  await book(ANA, `${day}T12:00:00Z`, "nope"),
);
console.log("other tenant, expect 404:", await book(BRUNO, `${day}T10:00:00Z`));
console.log(
  "two at once, expect one 201 and one 409:",
  await Promise.all([
    book(ANA, `${day}T15:00:00Z`),
    book(ANA, `${day}T15:00:00Z`),
  ]),
);
