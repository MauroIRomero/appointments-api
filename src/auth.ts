import { scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { NextFunction, Request, Response } from "express";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { pool } from "./db.js";

if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is missing");
const secret = new TextEncoder().encode(process.env.JWT_SECRET);
const ISSUER = "appointments-api";

const scryptAsync = promisify(scrypt);

async function passwordMatches(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const actual = (await scryptAsync(password, salt, 64)) as Buffer;
  return timingSafeEqual(actual, Buffer.from(hash, "hex"));
}

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export async function login(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid data" });
  const { email, password } = parsed.data;

  const result = await pool.query(`SELECT * FROM users WHERE email = $1`, [
    email,
  ]);
  const user = result.rows[0];
  if (!user || !(await passwordMatches(password, user.password_hash)))
    return res.status(401).json({ error: "Wrong email or password" });

  const token = await new SignJWT({
    tenantId: user.tenant_id,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(secret);

  return res.json({ token });
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer "))
    return res.status(401).json({ error: "Not authenticated" });
  try {
    const { payload } = await jwtVerify(header.slice(7), secret, {
      issuer: ISSUER,
      algorithms: ["HS256"],
    });

    const { sub, tenantId, role } = payload;
    res.locals.userId = sub;
    res.locals.tenantId = tenantId;
    res.locals.role = role;
  } catch {
    return res.status(401).json({ error: "Not authenticated" });
  }
  next();
}

export function requireRole(role: string) {
  return (_req: Request, res: Response, next: NextFunction) => {
    if (res.locals.role !== role)
      return res.status(403).json({ error: "Forbidden" });
    next();
  };
}
